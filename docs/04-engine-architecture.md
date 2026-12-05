# Proposed narrow inference-engine fork

**Status:** design proposal; upstream base not selected until controlled local results.

## Decision in one sentence

Start from the most promising **working, tested** upstream engine (Basalt is the provisional favorite, capy-flash is the strongest alternate if concurrency wins), **freeze one commit**, then specialize by measured, reversible changes. **Do not start by deleting code or reimplementing the model forward pass.**

See [ADR 0001](adr/0001-engine-base.md).

## Optimization target

One exact machine; Linux + CUDA + SM120 + Xeon E-2378; initially Qwen3.8-Flash-Next in a specified pack. Workloads: one coding agent, two active agents, long conversation continuations.

We can remove needs for AMD, Metal, multi-GPU, unrelated models and broad ISA dispatch *eventually*. These reductions simplify maintenance, but by themselves seldom increase token speed: dead code is not necessarily on the execution path.

## Logical architecture

```text
Local agents / OpenAI-compatible client
                 |
         API / protocol adapter
         (keep upstream first)
                 |
       Request coordinator / slots
      1 and 2 active requests; max 4
       |                 |
  Conversation A     Conversation B
  token history      token history
  KV + delta state   KV + delta state
       \                 /
       Batch / MTP window planner
             |
   Fixed Qwen model implementation
             |
    Routing / placement decision
      /                \
 RTX 5060 Ti         Xeon E-2378
 dense / attention   cold MoE experts
 hot experts / KV    INT8 / AVX-512
      \                /
      GPU/CPU overlap, PCIe transfers
                 |
          token verification
```

The placement controller should choose between CPU computation and GPU staging based on *measured* time, hit likelihood, transfer time, and KV reserve; do not optimize only expert-hit count. Batch policy must not sacrifice individual response latency purely for aggregate tok/s.

## Keep upstream intact during phase 1

Keep:
- Tensor/model reading, tokenization, chat templates and streaming tool-call representation.
- Forward path for attention, DeltaNet, router, shared and routed experts.
- CUDA kernels, GPU graph capture, MTP verifier and sampler.
- RAM/VRAM allocator, KV/cache, admission handling and error paths.
- Existing quality/parity tests, reproducibility controls and diagnostics.
- HTTP serving until there is a measured need for an alternate adapter.

Avoid implementing a new C# compute core. A .NET orchestration client can use HTTP or a thin C ABI later, but inference remains native.

## Proposed first specialization layer

Do not fork implementation behavior wholesale; add a small **hardware profile** with explicit, logged settings:

```text
target_arch: sm_120
cpu_arch: rocket_lake_avx512
physical_cores: 8 (verify topology)
slots: 1 / 2 experiments
model_family: qwen3.8-flash-next
quant_pack: exact digest pinned
draft_policy: benchmarked MTP/none
cpu_workers: measured value
expert_profile: versioned routing profile
kv_budget: measured reserve, not guessed
```

Treat the above as a **proposed configuration manifest**, not a CLI syntax accepted by upstream.

Keep the profile separate from code. This makes an A/B rollback trivial and avoids changing source code for values already tunable upstream.

## Candidate extension points

### 1. Expert cost model and placement

Inputs: per-layer routed expert frequencies, CPU time/row, GPU execution time, PCIe per-expert copy time, cache residency, RAM pressure, KV growth, number of active sequences.

Strategy:
1. Reuse upstream adaptive placement and diagnostics.
2. Store a profile from real coding-agent traces.
3. Evaluate frequency-only versus cost-weighted placement.
4. Compare cold starts, warm runs and workload changes (code to prose, long to short context).
5. Commit only if p95 and total throughput improve under the same KV budget.

Do not freeze a static expert list without validating domain drift; different prompts route differently.

### 2. CPU expert execution

Maintain the existing fused expert API. Use an alternate kernel behind a flag, with exact buffer lifetime and work ownership. Explore thread width, task sizing, AVX-512 VNNI, host-prefetch toggles, and reduction-order guarantees before complex custom quantization.

### 3. Two-request scheduler

Use upstream row-tagged batching where available; keep per-request sampler and KV state distinct. Compare: serialized, two concurrent without MTP, two concurrent with MTP, and dynamic scheduling with differing prompt lengths. Optimize **fairness and p95**, not just sum of tokens.

### 4. Model-specific pack

Use one pinned input model. Separate optimized storage (which can affect numerical output) from engine scheduling (which ideally does not). Keep source tensor provenance, calibration corpus and reproducible conversion script. Quality gates apply before performance acceptance.

## Operating modes

- **baseline**: untouched upstream binary and validated pack.
- **safe-specialized**: custom flags/profile, identical weights.
- **experimental-kernel**: one alternate CPU/CUDA path.
- **experimental-pack**: altered quantization/storage; always label as a different quality point.

Never combine more than one new algorithmic change in the initial A/B test.

## Reversible development flow

1. Fork at a tag/commit and record upstream URL + SHA.
2. Add upstream and local benchmark fixtures as automated checks.
3. Preserve an untouched baseline build from the same commit.
4. Make one feature branch per hypothesis, guarded by a flag or selectable module.
5. Prove parity or quantify KLD/accuracy change; run controlled benchmarks.
6. Merge only a repeatable improvement. Rebase/cherry-pick upstream security/correctness fixes separately.
7. Remove unused model targets/backends **only after** the target-specific engine is stable and benchmarked.

Source-size context (approximate, generated from current GitHub trees on 2026-12-05; count changes across commits):
- Strata: about 28 MiB of C/C++/CUDA source+headers under primary engine directories.
- Basalt: about 14 MiB.
- capy-flash: about 10 MiB.
These are *not* objective measures of complexity or performance. Tests, generated code, wrappers and artifacts differ.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| An upstream release overtakes the fork | Benchmark upstream monthly; retain upgrade-friendly small patches |
| Faster tokens but worse tool calls | Run tool-call, syntax, continuation and KLD gates |
| One-request optimization harms two-request behavior | Always test both and p95 fairness |
| CPU expert tuning saturates DRAM needed for PCIe | Measure concurrent RAM bandwidth and GPU idle |
| Quantization changes silently alter outputs | Pin pack digest; quality suite; distinguish identical-weight and system comparisons |
| Excessive source removal makes upstream merges painful | Exclude from build first, delete later |
| Model or engine licensing mismatch | Preserve licenses and NOTICE/third-party headers; review pack distribution terms |

## Licensing

Strata and Basalt use MIT. capy-flash is Apache-2.0 with a detailed NOTICE of NInfer-derived code. Individual files and model weights may have additional terms; inspect them before copying kernels or redistributing an integrated binary. Attribution and the correct copyright notices remain required.

## Milestone success criterion (proposed, not predicted)

Adopt a custom fork only when it beats the strongest updated upstream baseline by a **repeatable** margin, with no unacceptable regressions in quality, time-to-first-token, cold starts, 2-request fairness or reliability. Initial engineering thresholds: +10% single-stream accepted-token throughput, or +15% two-request useful throughput without a p95 regression. Smaller improvements may still be worthwhile if patches are extremely low maintenance.

The fork is a success even if it remains ~95% upstream code. The goal is a small amount of verified hardware-specific value.
