# Qe source review: actionable lessons for Strata and Basalt

**Review basis:** `haschka/qe` plus Strata and Basalt source trees, inspected 2026-12-05. This is a *targeted code-path comparison*, not a complete symbol-by-symbol audit.

Sources:
- [Qe README](https://github.com/haschka/qe/blob/main/README.md), [MANUAL](https://github.com/haschka/qe/blob/main/MANUAL.md), [DESIGN](https://github.com/haschka/qe/blob/main/docs/DESIGN.md)
- [Qe pool](https://github.com/haschka/qe/blob/main/src/mem.c), [MoE](https://github.com/haschka/qe/blob/main/src/moe.c), [forward](https://github.com/haschka/qe/blob/main/src/forward.c)
- [Strata CPU pool](https://github.com/Niko1221/Strata/blob/main/engine/src/kernels/cpu/pool.cpp), [Strata expert kernel](https://github.com/Niko1221/Strata/blob/main/engine/src/kernels/cpu/expert.cpp)
- [Basalt CPU pool](https://github.com/jesdga95/basalt/blob/main/src/kernels/cpu/pool.cpp), [Basalt expert tier](https://github.com/jesdga95/basalt/blob/main/src/core/expert_tier.cpp)

## 1. General-purpose, dependency-aware CPU dispatch

**Qe:** `qe_drain_items()` in `src/mem.c` scans ready items, checks dependency bits and claims units with compare/exchange. Independent projections can share one dispatch rather than requiring successive barriers. The project reports 953 -> 461 dispatches per decode step and a large reduction in straggler waiting on its mixed P/E-core Arrow Lake CPU.

**Strata:** `ExpertPool::claim()`, `claim_slice()`, and `dep_task()` already distribute work atomically. Gate/up and down stages have explicit readiness/dependency handling, including mode-7 tasks.

**Basalt:** `ExpertPool::claim_from()`, `drain()`, `run_group_task()` and fused native expert work already support many small jobs and gate/up/down dependencies.

**Difference worth testing:** Qe uses a *more generic dependency graph spanning heterogeneous CPU operations*; Strata and Basalt favor specialized fused expert flows. A graph port is not a small change, and the original Qe benefit was largely on heterogeneous P/E cores. The Xeon E-2378 has homogeneous physical cores.

**Action:** measure barrier/dispatch overhead in the chosen engine first. Only prototype a new mini-stage graph if host scheduling is a significant fraction of decode wall time. Preserve reduction order.

## 2. CPU worker width and pinning

**Qe:** chooses one fewer worker than sched-affinity CPUs. It reports a sharp barrier regression when a spinning worker competes with the host on its test machine.

**Strata/Basalt:** both already inspect topology and CPU quota; Basalt defaults to physical cores minus the host thread. Both workers have spin/park behavior. Therefore this is **not an absent feature**.

**Action:** benchmark worker counts 4, 6, 7, 8, 10, 12 and the default, plus SMT/affinity variants. Test with live PCIe traffic and 1–2 requests. The winner can differ from highest CPU-only microbenchmark throughput. Do not hard-code “16 workers” because the CPU exposes 16 logical threads.

## 3. Group tokens by expert

**Qe:** `src/moe.c` groups a window's token/expert pairs via counting sort and reuses the same expert weight bytes when multiple rows select one expert. Its documentation shows large savings in selected memory reads during chunked ingestion.

**Strata/Basalt:** already expose multi-row expert kernels and combine work per expert:
- Strata: `s2_expert_gu_rows_multi()`, native multi-row functions and worker job descriptions.
- Basalt: `start_cpu_rows()`, `start_split_multi_native()`, row-aware placement and batching.

**Action:** no broad port. Measure per-layer distinct-expert counts and multi-row reuse under 1 and 2 concurrent sequences. Test job granularity only if host memory bandwidth is saturated or CPU slices are imbalanced.

## 4. Integer activations and load-time weight copies

**Qe:** quantizes activations once for integer dot products, creates IQ4_NL / row-scaled INT8 copies of *selected dense matrices* at load, and changes the format used for a single-token pass. It reports speedups for particular kernels; these do **not** apply to an entire GPU-assisted engine.

**Strata/Basalt:** already have AVX2/AVX-512/VNNI-aware quantized CPU kernels and activation-quantization routines for experts. Dense matrices normally execute on GPU in our setup.

**Action:** a **microbenchmark** for a selected hot CPU expert is plausible; full-copying the model is not. Compare native IQ3 expert computation against one converted format, including conversion time, resident bytes, routing weights, and quality/KLD. If conversion increases memory pressure or PCIe traffic, reject.

## 5. Prefetch is not automatically beneficial

**Qe:** the author reports software prefetch as slower by 6–67% for *specific Qe kernels* and removed it.

**Basalt:** `prefetch_until_ready()` in `src/kernels/cpu/pool.cpp` reads down-projection data while gate/up workers are completing. It is **a different technique** (consume a blocked interval), so Qe's negative numbers do not prove a Basalt regression.

**Action:** make a compile-time/diagnostic toggle around Basalt's read-ahead, compare ABBA test runs on our Xeon at equal expert placement and request pattern. Collect CPU busy, memory bandwidth, GPU idle, and total wall time. This is a relatively cheap, isolated code experiment. The null hypothesis is **no improvement**.

## 6. KV, attention and turn-cache

**Qe:** q8_0 KV, group-based attention scans, bounded rewind snapshots of recurrent state and attention cache; optimized for a CPU-only forward pass.

**Strata:** 8-bit and 4-bit/hybrid KV modes, GPU attention, KV growth/streaming, prompt and conversation checkpoints.

**Basalt:** multiple KV formats, elastic pool, per-session state, batched windows, continuous batching and preemption.

**Action:** do not port Qe's CPU attention or rewind machinery. Audit actual cache-miss/replay behavior in coding-agent tool loops. Focus on cache retention and VRAM allocation; only change code if a reproducible failure appears.

## 7. Prompt chunking and small projections

**Qe:** has chunked prefill, per-token loops distributed over workers, and a “one dispatch per chunk” path for small projections (`QE_SMALL_PROJ_BATCH`), plus attention-batch scheduling.

**Strata/Basalt:** have high-throughput prompt paths and model-specific GPU kernels, but their exact task-cut boundaries are different. There is no evidence that Qe's CPU-only loop structure can improve GPU prefill directly.

**Action:** classify prompt latency as CPU routing, host expert computation, GPU prefill, transfers and synchronization. Inspect the chosen runtime's actual small host tasks only if they dominate. Avoid speculative rewrites.

## 8. Qe methodology is the most transferable part

Qe's `bench/bench_alu.c`, `bench/bench_moe.c`, `bench/bench_pool.c`, `bench/bench_prefill.c`, `bench/bench_batch.c` and `bench/bench_prefix.c` separately measure memory bandwidth, scheduling, expert work, prompt processing, concurrency and context reuse. It also documents **failed optimizations**, including prefetch and several thread-width choices.

**Action:** borrow the experimental style, not the whole engine. Build cheap independent microbenchmarks for the chosen fork and connect them to full-request A/B results.

## Ranking for this host

| Priority | Idea | Basis | Complexity | What would falsify it? |
|---|---|---|---|---|
| P0 | Quantify actual CPU/GPU critical path and cache misses | Missing local evidence | Low | CPU never sets critical path |
| P0 | Worker-count / affinity sweep | Already configurable | Very low | Best setting equals default within noise |
| P1 | Prefetch toggle and dependency wait breakdown | Narrow code change | Low | No positive ABBA result |
| P1 | Expert placement using measured CPU vs PCIe costs | Existing adaptive machinery | Low-medium | GPU benefit lost to KV/transfer costs |
| P2 | Specialized Rocket Lake expert quant/ISA path | Kernels exist, uncertain headroom | Medium | Memory-bandwidth roofline already reached |
| P3 | Generalized Qe-style dispatch graph | No clear proof of need | High | Scheduler overhead too small |
| Reject for now | CPU-only KV, full dense weight copies, scratch rewrite | Wrong bottleneck / duplicate capability | High | Only reconsider with contrary profile |

### Important caveats

Qe's published CPU used **128 GB DDR5** and AVX-VNNI, not this 96 GB DDR4 Xeon. Qe's 87+ GiB resident model and extra copies can exceed practical free RAM here. Its 2x llama.cpp CPU results are neither an expected speedup nor an apples-to-apples comparison for GPU-assisted Strata/Basalt.
