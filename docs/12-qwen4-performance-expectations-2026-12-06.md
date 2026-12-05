# Qwen4-35B-A3B on Basalt: RTX 5060 Ti performance expectations

**Date:** 2026-12-06. **Hardware target:** Dell PowerEdge T350, Xeon E-2378 (8C/16T), 96 GB DDR4, one RTX 5060 Ti 16 GB. **Status:** estimate pending the local agent's benchmark.

## Working estimates, not local measurements

| Metric | Planning range | Confidence and conditions |
|---|---:|---|
| Single-request accepted decode, regular coding/chat | **100–125 tok/s** | Medium; confirmed nearby RTX 5060 Ti results. Depends on drafter and pack |
| Tuned single-request goal | **130–145 tok/s** | Optimistic, demonstrated in independent community DDR4/DDR5 reports but not guaranteed on Xeon |
| New-token prefill | **1,500–3,500 tok/s** | Low-medium; prompt size, CPU RAM, PLE placement and tier sizing matter |
| Two-request *aggregate* decode | **120–160 tok/s** | Low; interpolation between c=1, c=4 and c=8 tests; needs direct c=2 measurement |
| GPU VRAM during serving | **roughly 13–15 GiB** | Configuration- and context-dependent; leave memory for drafter and KV |
| 64K context | Supported in measured packs | Verify KV growth and expert evictions with two active agents |

**Do not** divide published c=4/c=8 aggregate throughput by N and assume per-user performance at c=2; derive a paired-request result on the target system.

## Grounded published single-5060-Ti measurements

1. **Basalt Qwen4 #1256, tested 2026-12-04:** short chat 111–117 tok/s; 8K prompt 3,300 prefill / 105 decode; 64K prompt 3,700 prefill / 109 decode. Pack 42.24 GiB; external machine 189 GiB RAM, Windows/CUDA, not this server. The same report warns 16 GB expert caches can displace the ~634 MiB MTP drafter; `draft_n = 0` is possible if cache is too large. At 262K context, each extra active slot can evict ~600 GPU experts (on the test setup), reducing hit ratio and speed.
   - https://github.com/jesdga95/basalt/issues/1256

2. **Aktor-lab pinned 16 GB Blackwell recipe (engine 6278d542, NVFP4 pack 85d2c8607e), 8K prompts, 256 greedy output tokens, 180 W:**
   - c=1 prose / code / conversation / structured: **104.8 / 105.9 / 103.8 / 123.6 tok/s**.
   - c=4 aggregate: **154.4 / 152.7 / 152.5 / 165.7 tok/s**.
   - c=8 aggregate: **195.1 / 183.4 / 190.3 / 203.1 tok/s**.
   - Not a measured c=2 result; pinned variant uses a separately supplied DFlash2 drafter.
   - https://github.com/aktor-lab/Qwen4-Basalt-NVFP4

3. **Community DDR4 test, 5060 Ti + Ryzen 5700G + 64 GB:** user reported DFlash2 raised decode from ~87 to ~143 tok/s. Preliminary and not run under our protocol.
   - https://www.reddit.com/r/LocalLLM/comments/1yczv9l/qwen435ba3bnvfp4_basalt_ryzen_5700g_64gb_ddr4/

4. **Community DDR5 test, RTX 5060 Ti + 64 GB:** ~139.9 avg, 146 peak decode; ~1,360 avg / 3,057 peak prefill. Different CPU, RAM and Windows environment.
   - https://www.reddit.com/r/LocalLLM/comments/1ycwr28/qwen435ba3b_nvfp4_1399_toks_avg_decode_on_rtx/

5. **llm-bench.io community runs, same GPU/pack family:** seven runs ranged ~105–125.5 decode, median ~117.5, one pp ~1,150; workloads and model versions differ.
   - https://llm-bench.io/benchmarks/cmx8fqj2n05db01lme080oogn

## Pack/release warning (important)

The live official Basalt model card at https://huggingface.co/jesdga/Qwen4-35B-A3B-Basalt now describes a **newer Basalt 0.7.0+ self-contained 34.4 GB / 32.0 GiB pack**, with calibrated NVFP4 experts, int8 dense/head, IQ4_NL PLE, MTP + DFlash2. The prior day-one repository and independent benchmarks often used a **42–46 GB** pack on Basalt 0.6.x with different dense/PLE formats and quantization.

**Do not transfer measurements as if the pack changed only in size.** The current model card reports BF16-relative quality on 205,459 tokens: overall mean KLD 0.0721; top-1 93.71%; code KLD 0.0144 / top-1 97.63%; tools KLD 0.0525 / top-1 96.60%. These are *precision fidelity* tests, not independent coding-agent task success. New pack release 0.7.0 may change actual performance significantly.

The newer model card reports Qwen4 on one RTX 5090 (not this GPU); do **not** scale 5090 decode linearly to 5060 Ti. Record exact downloadable pack SHA256, Basalt release/commit and runtime settings before baselining.

## Practical initial run matrix

1. Basalt newest compatible pack, `--kv int8`, conservative expert cache, context 8K/32K/64K.
2. Run `--spec 0`, MTP and DFlash2 individually (supported choices depend on pack and version). Log whether selected drafter actually loaded.
3. Try 1 and **2** active sessions; don't begin with 8 and assume more is better.
4. Report accepted decode, new-token prefill, TTFT, p95, total task time and per-client fairness; record KV occupancy, expert cache hit rate and CPU/PCIe use.
5. Include long tool-call conversations and Norwegian/English prompts; test whether output is syntactically valid and solves tasks.
6. Compare against current Flash-Next IQ3 Basalt/Strata for *task completion speed* and quality, not only tokens/s.

## Decision implication

If 100–125 accepted tok/s and solid coding-agent quality hold on the server, a new dedicated CPU-offload engine may have limited headroom. If the smaller/newer 0.7.0 pack is better, re-evaluate from scratch with that exact artifact. Still compare for two agents and long contexts, because VRAM competition can move GPU expert hits onto CPU and change the bottleneck.

> These are engineering planning ranges, **not performance guarantees**.
