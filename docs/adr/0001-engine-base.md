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

- **Decision date:** PENDING
- **Selected repository and SHA:** PENDING
- **Selected model pack and SHA256:** PENDING
- **Rationale with links to raw benchmark reports:** PENDING
- **Rejected alternatives and reasons:** PENDING
- **Expected maintenance cost:** PENDING
- **First optimization candidate and its baseline profile:** PENDING

## Addendum, 2026-12-05: model choice precedes engine choice

Qwen4-35B-A3B was announced on December 4 and already has reported one-RTX-5060-Ti configurations in Strata and Basalt. It may offer much higher practical throughput with fewer CPU-offloaded experts. Before freezing a Flash-Next-only fork, perform a separate cross-model coding-agent quality and end-to-end latency test. A smaller GPU-resident model may eliminate the bottleneck this ADR originally intended to optimize. See [Qwen4 day-one assessment](../11-qwen4-day-one-assessment.md). The engine-fork decision remains pending.
