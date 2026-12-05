# Roadmap and local-agent handoff

**Operating rule:** each phase ends in verifiable evidence and a working executable. Keep Strata/Basalt/capy-flash upstream runs available as rollback.

## Phase 0 — Reproduce current tests

Deliver:
- hardware and installed software manifest;
- a source/release + model SHA256 manifest for each engine;
- raw baseline runs (one and two concurrent agents) and a summary with exact definitions;
- quality and protocol checks and a list of unsupported feature differences;
- an honest limitations register.

**Gate:** another runner can reproduce the winner on the same server using the captured command and pack.

## Phase 1 — Pick upstream base (decision pending)

Compare Basalt, Strata and capy-flash on the target 1/2-agent workloads. Treat NInfer-all and llama.cpp as controls when useful.

Look at:
- latency to first useful output, end-to-end coding-task time,
- accepted tokens/s and throughput per client,
- prompt-cache retention and long-context costs,
- ease of instrumenting CPU/GPU boundaries,
- correctness and stability,
- ease of preserving upstream updates.

**Gate:** write ADR amendment naming the selected upstream commit and tested pack, with evidence. Do not take the decision based on a preview result.

## Phase 2 — Low-cost tuning, no forked kernels

- Tune worker counts, affinity, expert tier, adaptation cadence, KV memory budget, prompt chunk size, draft mode and two-client scheduling.
- Store settings as a *profile*, separate from engine source.
- Use [experiment backlog](06-experiment-backlog.md) E01–E03 and E07.
- Prefer a system configuration that is 95% of the best result and simpler/more robust.

**Gate:** reproducible end-to-end gain or documented proof that defaults are already optimal.

## Phase 3 — Minimal fork

- Fork exact upstream commit; preserve upstream remote and license notices.
- Add one hardware-target build/preset with Linux, SM120 and correct Xeon ISA.
- Keep tokenizer, forward operators, caches, protocol server, tests and diagnostics.
- Add a neutral benchmark harness outside the engine and pre-merge parity/quality tests.
- Add *one* experimental flag for the highest-priority measured bottleneck.

**Gate:** original baseline still passes when the experimental flag is off.

## Phase 4 — Narrow optimization patches

Suggested first order:
1. A/B toggle around Basalt gate/down prefetch if Basalt chosen.
2. Tune CPU expert task granularity if worker-tail cost is real.
3. Cost-weighted expert placement if route/transfer evidence justifies it.
4. Per-layer CPU expert kernel only if DRAM/compute roofline says there is headroom.
5. Two-request batching changes if upstream leaves significant performance on table.

Every item must include **negative results**. Use code comments to state numerical invariants and memory-lifetime assumptions.

**Gate:** meet project adoption thresholds (see below) with normal coding-agent traces.

## Phase 5 — Only now reduce codebase

- Disable unused models and backends in the build configuration first.
- Delete dead components only after parity, serving, cancellation and CI tests pass on the specialized binary.
- Keep upstream license files, third-party notices, reference oracles and conversion scripts.
- Run an upstream release against the same workload after every significant upgrade before adding more local code.

## Proposed project acceptance gates

These are **decision thresholds**, not promised gains:

- >=10% sustained accepted-token single-user improvement **or**
- >=15% aggregate useful tokens with two clients and no material p95 latency/fairness penalty,
- no significant quality/tool-call regressions,
- reliable cold start and long sessions,
- no extra memory requirement that breaks the 96 GB / 16 GB configuration,
- manageable patch size and a clear upstream merge strategy.

If upstream updates match or beat the fork, prefer upstream.

## Agent instructions: a repeatable experiment

1. State hypothesis and touched files/flags.
2. Locate the existing corresponding implementation; avoid rewriting what exists.
3. Save baseline logs, exact environment and model hashes.
4. Implement one reversible modification.
5. Run unit/parity/quality tests; stop and revert if a required gate fails.
6. Run ABBA comparisons across one and two concurrent agent workloads.
7. Record medians/spread and explain the likely critical path.
8. Mark **keep / discard / retest**.
9. Commit or open a PR only for retained changes; record the upstream base SHA.
10. Update the experiment backlog, decision record and sources.

No conclusion may rely on a speed measurement copied from a different GPU or model quantization.

## Suggested issue and PR boundaries

- Hardware inventory and fixed-baseline manifests.
- Cross-engine one/two-client benchmark runner.
- Basalt probe/tuning sweep and raw results.
- capy-flash two-client scheduling analysis.
- Select fork base ADR with source commit.
- Prefetch toggle and CPU overlap experiment.
- Worker tail-task and affinity tuning.
- Model pack calibration/quality harness.
- Benchmark CI, long-context and tool-call regression suite.

Issue titles should describe one observable outcome, not a vague “make it faster” task.

## Repository layout once implementation starts

```text
docs/                  research, plans, ADRs and results summaries
bench/                 independent runner and fixed workload fixtures
experiments/           throwaway prototypes and microbenchmark tools
profiles/              versioned hardware/model settings (no secrets)
packs/                 manifests and conversion scripts (NOT multi-GB weights)
engine/                upstream-derived source only after selecting base
third_party/           licensed adapted code, as needed
```

Large model files and raw private logs stay outside Git; reference them by checksum and storage URI.

## Current handoff state

The operator created this repository while a separate local agent is testing Basalt and other engines. Preliminary observations:
- Basalt *appears* somewhat faster than Strata.
- capy-flash *appears* to handle two concurrent requests well.

No completed local benchmark report has yet been supplied in this research snapshot. The local agent should add measured results to `docs/results/` with the template, not replace these observations without source data.
