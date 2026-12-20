# Backlog

Ordered by expected value, not by cost. Each item names the cheapest useful test. Items are hypotheses until measured; none is a mandatory queue. Pursue a new idea if it offers more.

## 1. Run production under systemd — restores are not page-locked

The live engine was started by hand on Dec 20 and has the 8 MiB memlock limit, so parked conversations restore from pageable RAM (we measured 35–99 s TTFT from this on Dec 15). At an idle period, stop the manual process and `sudo systemctl start basalt-qwen38`; confirm `Max locked memory: unlimited` in `/proc/<engine pid>/limits`. Zero research cost, likely the largest latency win available today.

## 2. Mistral-5-Nano prompt-read latency

Median TTFT is 3+ s because fresh prefill runs at 440–2900 tok/s. Hypothesis: v0.10.0 misses the prompt-staging changes that landed right after it (`fix/mistral5-prompt-workspace`, #3273) and Mistral prompt staging is the exposed cost. Test: one matched 8K and 32K fresh document read on Mistral vs Qwen4 vs Inkling on v0.10.0, repeat on upstream `main`. Record prefill tok/s, TTFT, VRAM and residency.

## 3. Flash-Next critical path (one warm turn)

Cache traffic is not the bottleneck, so find what is. Capture one long-history agent continuation with `--decode-timing`, `--wait-stats` and `--draft-log`; split CPU expert compute, worker imbalance, GPU stage time, PCIe copies and synchronization. Include the SMT question: eight physical cores vs 16 threads for the CPU expert pool (an external llama.cpp log lost 40% with 16 threads; a hypothesis only). Decide from the breakdown whether CPU kernels, affinity or scheduling deserve engineering; a review can reject an idea without a GPU run.

## 4. Route work to the right model

Six models now cover different niches: Inkling (fast load, short/tool/vision turns), Qwen4 stock or Swift (coding, tools, concurrency), Flash-Next (long context, refusal-free, best observed visual score), Mistral (vision at 262K). Hypothesis: task-aware defaults beat one model for everything. Test: a small set of real tasks with executable checks (code, tool call, screenshot question, long resume), scored for correctness and time-to-correct on each model. Then set client defaults and consider retiring a pack.

## 5. Qwen4 variant quality

Stock vs Swift vs abliterated differ in acceptance (71–80 / 83 / 66–69%) and speed, but quality is unmeasured. Test: the same task set as item 4 on the three packs; abliterated is the only refusal-free Qwen4 option if stock refuses.

## 6. Flash-Next KV format

`k8v5` was adopted on Dec 10 without a controlled comparison, and NVFP4 K/V runs on tensor cores since 0.7.3. Test: int8 vs k8v5 vs nvfp4 on one matched warm 100K+ turn (TTFT, decode, hit rate, VRAM, expert slots, output sanity).

## 7. Pruned Flash-Next "Coder" pack (GSQ-RCO)

Routed weights 46.8 → 23.4 GiB with ten experts per token unchanged: more residency, less RAM traffic, unknown quality. Disk is available now. Test: stage, run a coding task with an executable check, compare latency, RSS and hit rate with IQ3_S; keep IQ3_S for general use.

## 8. Model load and switching

Flash-Next loads in 83–90 s at ~1.1 GB/s disk read, the slowest swap. Hypotheses: read throughput is the limit (pack layout), or RAM parking (`model-cache-mib`) of a small model such as Inkling (16 GiB) could remove swaps. Test: one profiled load (I/O vs preparation vs upload vs graph capture), then a parking trial with real free-RAM measurements.

## 9. Long cold prefill on Qwen4 (only if it matters)

An external matched test found FP16 KV +23% prefill vs Q4_0 at ~182K; ours is int8 and untested. One 120–180K cold read with a short generation, int8 vs `--kv fp16`, checking expert residency and VRAM.

## 10. Upstream cadence

Upstream landed ~1400 commits in the nine days to v0.10.0 and keeps changing Mistral, Qwen4 serving and spec cost. Weekly: build `main` into a separate dir, `config check`, one smoke per model, one real resumed turn; promote on evidence and operator approval.

## When to move on

If a cheap test shows no meaningful signal, park it and explore something else. Revisit a negative result only when a new mechanism, model or workload changes the premise. Do not spend hours proving a negligible difference.
