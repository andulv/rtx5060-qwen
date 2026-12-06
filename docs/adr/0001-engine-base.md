# ADR 0001 — Select the base of a specialized engine fork

- **Status:** PROPOSED — **model AND engine selection deferred pending local benchmarks**
- **Date:** 2026-12-05
- **Scope:** one RTX 5060 Ti 16 GB, Xeon E-2378, 96 GB RAM, Linux/CUDA, initially Qwen3.8-Flash-Next

## Context

The goal is to improve performance and reliability of one or two concurrent coding agents on fixed hardware. Strata is the current deployed engine. The operator reports **preliminary** indications that Basalt may be faster in some cases and capy-flash may handle two concurrent requests well. A local agent is still collecting results.

Possible implementation routes:
1. Fork Basalt, specialize and port only evidenced improvements.
2. Fork Strata directly.
3. Fork capy-flash for concurrency-focused work.
4. Build a new engine from scratch, copying kernels/techniques from other projects.

## Preliminary recommendation

**Fork a proven existing engine; do not write the forward path from scratch.** Basalt is the provisional favorite because it already specializes in Blackwell and supplies strong diagnostics and explicit batching/KV interfaces. capy-flash becomes the better candidate if validated two-request performance and patchability outweigh Basalt's advantages.

**This is not the final engine selection.** Verify with the local tests first.

## Required decision evidence

- Frozen engine versions and model packs with checksums.
- Apples-to-apples result (where possible) and separately best-pack result.
- Single request: TTFT, accepted decode tok/s, prompt prefill, end-to-end latency.
- Two requests: aggregate throughput, each client's speed, p95, fairness and OOM.
- CPU/GPU/PCIe bottleneck report and patch opportunities.
- Quality and tool-call acceptance tests.
- Upstream maintenance and licensing assessment.

## Key principles

- Do not remove whole subsystems before profiling them.
- Preserve unchanged upstream behavior under a baseline build.
- Make all optimization experiments reversible and separately benchmarkable.
- Keep model/quantization changes separate from engine A/B comparisons.
- Keep an explicit path to upstream merges and to rollback.
- If custom changes do not outperform updated upstream, stay upstream.

## Follow-up record (fill after tests)

- **Decision date:** PENDING (fork decision; production-engine decision made 2026-12-05, see below)
- **Selected repository and SHA:** provisional: jesdga95/basalt v0.6.2 (prebuilt release) — pending the Qwen4 cross-model check
- **Selected model pack and SHA256:** Qwen3.8-FN-ISTA-IQ3_S.basalt, 87,643,882,685 B, SHA256 35c70816114e87d8796ee1c42f0b06705de9f430d9ab1badcc37198d6b106ec0
- **Rationale with links to raw benchmark reports:** [RESULTS: engine comparison (2026-12-05/06)](../results/2026-12-05-engine-comparison.md) — same-weights Class A: Basalt beat tuned Strata on every prompt shape (4K TTFT −33 %, 120K cold −13 %), equal decode, all gates pass, 0-error soaks; conversation-resume failure on Strata did not reproduce on Basalt. Raw journal: /srv/strata/deploy/ENGINE-ALTERNATIVES-20261203.md
- **Rejected alternatives and reasons:** Strata (slower at same weights; resume bug; `--parallel 2` −35–40 % per request) — kept as fallback install; capy-flash (single-stream 20–30 % slower; refuses `tool_choice: required`; KV-first concurrency erodes decode as contexts age) — kept as concurrency reference; from-scratch (rejected by principle, now also by evidence: both forks of the same lineage already clear the bar)
- **Expected maintenance cost:** PENDING (Basalt is a single-maintainer project with weekly releases; pin versions and re-run the gate suite on upgrades)
- **First optimization candidate and its baseline profile:** PENDING — with the system round applied (driver 620 + iommu=pt), the measured bottlenecks include PCIe gen4 ×8 (7.7 GB/s effective), while the reported ~74 GB/s aggregate reader throughput is **not validated as physical DDR4 bandwidth** (51.2 GB/s dual-channel DDR4-3200 theoretical ceiling); see [13-system-and-driver-tuning.md](../13-system-and-driver-tuning.md) — the remaining levers are engine-internal (expert scheduling, worker tuning), not system-level

**Production decision (distinct from the fork decision), 2026-12-05:** Basalt v0.6.2 + ISTA-IQ3_S pack is serving on port 9931 as a drop-in replacement for Strata (same model id, same Caddy route). Strata v0.2.24 remains installed as the one-command fallback. See the [deployment runbook](../14-deployment-runbook.md).

## Addendum, 2026-12-05: model choice precedes engine choice

Qwen4-35B-A3B was announced on December 4 and already has reported one-RTX-5060-Ti configurations in Strata and Basalt. It may offer much higher practical throughput with fewer CPU-offloaded experts. Before freezing a Flash-Next-only fork, perform a separate cross-model coding-agent quality and end-to-end latency test. A smaller GPU-resident model may eliminate the bottleneck this ADR originally intended to optimize. See [Qwen4 day-one assessment](../11-qwen4-day-one-assessment.md). The engine-fork decision remains pending.

## Addendum, 2026-12-06: next evidence required

This ADR remains **open**. The detailed work order is [agent execution brief](../21-agent-execution-brief.md). Review the [Qwen4 cross-model tests](../18-qwen4-evaluation-plan.md), [Basalt IQ3_S config sweeps](../19-basalt-flash-next-tuning-plan.md), and [driver/IOMMU attribution](../20-driver-iommu-and-memory-validation.md). The development/staging server may be rebooted for controlled hardware A/B tests. Choose the source-model and quantization **before** freezing the fork base. Do not treat model-pack changes or driver changes as an engine-kernel speedup.
