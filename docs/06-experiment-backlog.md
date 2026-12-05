# Prioritized optimization experiment backlog

**Rule:** investigate bottlenecks first. Every change must have a control, measured delta, parity/quality result, and a rollback path. Effort is relative to an existing fork, not an estimate of calendar days.

## P0 — Before writing new engine code

### E00: Baseline and hardware manifest

- **Goal:** establish trustworthy single/two-client Strata, Basalt and capy-flash records.
- **Method:** [benchmark protocol](05-benchmark-plan.md), freeze releases and pack SHA256, collect hardware manifest.
- **Evidence:** raw traces, fairness, TTFT, accepted tok/s, memory, per-layer stats.
- **Accept:** reproducible median differences exceed observed noise.
- **Cost:** low; no code change.

### E01: CPU worker count, affinity and SMT

- **Hypothesis:** default CPU pool worker count is not optimal for the Xeon E-2378 during concurrent GPU work.
- **Sweep:** default, 4, 6, 7, 8, 10, 12 workers; select physical-core pinning and SMT variants **only if supported**.
- **Monitor:** CPU expert ms/layer, throughput, GPU idle, memory bandwidth, p95.
- **Accept:** consistent improvement with no degradation of second-client latency; prefer the smallest worker count within measurement noise of best.
- **Cost:** very low; configuration.
- **Avoid:** assuming logical-thread count equals available physical-core throughput.

### E02: Probe expert tier and prefill placement

- **Hypothesis:** startup expert profile, adaptive cadence or CPU share can improve useful tok/s while preserving KV memory.
- **Method:** Basalt probe, followed by fixed-profile A/B comparisons with cold and warm workloads; repeated topic shifts.
- **Accept:** full-request improvement; log changes in cache hits, CPU work and PCIe transfers.
- **Cost:** low; configuration, maybe profile generation.

### E03: One vs two concurrent requests

- **Hypothesis:** batching/MTP configuration can improve two-agent capacity without excessive TTFT.
- **Matrix:** max running 1/2/4, MTP on/off, equal/asymmetric prompt lengths, 4K/32K/64K contexts.
- **Accept:** higher aggregate useful throughput and acceptable per-client p95; errors = 0.
- **Cost:** low if flags exposed, medium if scheduler code required.
- **Note:** a higher aggregate tok/s with one request starving does **not** pass.

## P1 — Low-risk code patches

### E04: Gate/down prefetch toggle

- **Source:** Basalt `src/kernels/cpu/pool.cpp`, `prefetch_until_ready()`.
- **Hypothesis:** explicit read-ahead competes for scarce DDR4 bandwidth; the opposite hypothesis is that it usefully fills otherwise idle wait time.
- **Patch:** diagnostic compile-time switch or startup flag; do not remove original implementation.
- **Measure:** ABBA full requests and isolated CPU expert kernels; compare worker wait time, RAM bandwidth and GPU idle.
- **Accept:** stable improvement above noise in real end-to-end workload, no quality change.
- **Cost:** low.
- **Caveat:** Qe's negative software-prefetch measurements are for a **different** prefetch pattern.

### E05: CPU expert task granularity

- **Source:** Strata `engine/src/kernels/cpu/pool.cpp`; Basalt `src/kernels/cpu/pool.cpp`.
- **Hypothesis:** per-task chunk size and tail splitting cause avoidable barriers or memory stalls on an 8-core homogeneous CPU.
- **Patch:** change only task sizing policy behind a flag.
- **Measure:** p50/p95 task duration, straggler time, CPU expert ms/layer, 1/2 requests.
- **Accept:** stable real-request win; parity gate passes.
- **Cost:** low-medium.

### E06: Cost-weighted expert cache placement

- **Source:** Basalt `src/core/expert_tier.cpp` and `docs/configuration/adaptive.md`; Strata expert cache/profile implementation.
- **Hypothesis:** route frequency alone is suboptimal when cold experts have unequal CPU/PCIe costs or cause KV pressure.
- **Patch:** offline simulation first using captured routes and real costs; only then an optional runtime ranking policy.
- **Measure:** GPU expert hits, total CPU time, transfer bytes and p95 latency on changed workload topics.
- **Accept:** win under **equal KV/VRAM budgets** and no high cost under topic changes.
- **Cost:** medium.
- **Risk:** overfit to one coding trace.

### E07: Prompt-cache reuse and slot interactions

- **Hypothesis:** multi-turn tool calls lose cache checkpoints, or two requests evict useful state.
- **Method:** trace exact re-rendered token prefixes, cache hits, state swaps, TTFT after tool response; compare slot pinning, KV growth and cache budgets.
- **Accept:** lower redundant prefill with no incorrect reuse or fairness regression.
- **Cost:** low diagnostic; medium code change if needed.

## P2 — Only after profile proves a bottleneck

### E08: Specialized AVX-512 expert kernel

- **Hypothesis:** current IQ3 CPU expert kernels do not reach the practical DRAM/compute roofline on Rocket Lake.
- **Method:** measure current kernel against no-op-memory-read roofline; prototype one tensor format using target-specific ISA.
- **Quality:** compare against existing kernel at representative tensor dimensions, real routing and KLD where arithmetic changes.
- **Cost:** medium-high; high maintenance.
- **Reject if:** memory bandwidth is already saturated and no end-to-end gain appears.

### E09: Selective weight repacking

- **Idea:** convert a subset of frequently used CPU-side matrices to a more efficient dot-product representation at load time, inspired by Qe.
- **Measure:** CPU time saved **minus** RAM expansion, conversion cost, cache/PCIe interference and quality loss.
- **Cost:** medium-high.
- **Reject if:** current IQ3 footprint or 96 GB memory budget is compromised.

### E10: General dependency-driven host stage graph

- **Idea:** adapt Qe's heterogeneous-operation dispatch model.
- **Precondition:** host scheduling accounts for a material percentage of decode time after E05.
- **Cost:** high. High correctness and concurrency risk.
- **Default decision:** defer.

## Independent quality/model work

### Q01: Alternative packs of the same source model
Compare IQ3 variants, NVFP4, hybrid dense precision and any available formats. Require a calibrated quality-versus-memory/performance curve. Do not label a format change as a pure engine speedup.

### Q02: Alternative model architecture
Compare dense Qwen3.8-27B or smaller MoE options against Flash-Next on *actual coding agent success, tool-call validity, output tokens needed, and TTFT*. A faster but less capable model is a separate tradeoff.

### Q03: MACaQ research
Track https://github.com/huawei-csl/MACaQ. The documented MACaQ-R in-place enhancement is for Q4_K/Q5_K/Q6_K, **not directly the current IQ3 pack**. Model-specific Flash-Next recipes may require a new pack/runtime. Verify support and costs before beginning.

## Experiment record (mandatory)

Every experiment writes:
- hypothesis and relevant source path,
- frozen baseline and model hashes,
- exact change/commit/flag,
- quality result,
- single/two-client comparison with spread,
- CPU/GPU/PCIe effect,
- decision **keep / discard / retest**,
- follow-up issue if kept.

A failed experiment is useful when its result is preserved and prevents repeated work.
