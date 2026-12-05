# Additional research scan: high-value discoveries

**Research date:** 2026-12-05. **Purpose:** identify practical improvements for **one RTX 5060 Ti 16 GB + Xeon E-2378 + 96 GB DDR4** with Qwen3.8-Flash-Next and one/two coding agents.

**Evidence caveat:** all numerical results below come from the linked *external* authors/operators, not this server. Public tests often use RTX 5090/5080, DDR5, two GPUs or a different quantized model. They identify hypotheses; they do **not** predict gains here. Record exact upstream release and model SHA before acting.

## Executive ranking

| Priority | New finding | Action for our machine | Type |
|---|---|---|---|
| **P0** | Strata speed changes can degrade tool calling | Add task/JSON gates to every “fast” setting; never accept tok/s alone | Quality safeguard |
| **P0** | MTP sidecar/vocabulary can waste scarce VRAM | Measure drafter VRAM, accept rate and coding-specific draft vocabulary | Configuration/pack |
| **P0** | MoE host→GPU traffic may be critical path | Profile PCIe and RAM together; separate CPU-compute vs copy regimes | Instrumentation |
| **P1** | FreeToken now has cache/quantization probes | Add an exploratory engine trial if baseline results remain close | Optional comparator |
| **P1** | llama.cpp-moecache adds hot GPU experts and native MTP | Use as GGUF reference and potential code-source; don't assume faster | Optional comparator |
| **P1** | Expert lookahead prefetch can help *or hurt* | Only attempt if trace proves copies dominate decode | Conditional patch |
| **P1** | Multi-client drafting and expert duplication can be nonlinear | Test spec ON/OFF for 1/2 clients with both code and prose | Tuning |
| **P2** | 16 GB VRAM thresholds change the best cache/KV setup | Test 4K/32K/128K+ separately; reserve real headroom | Memory policy |
| **P2** | Alternative quantizations may give better quality/bit | Separate pack-quality experiments; avoid equating NVFP4 and IQ3 | Model |
| **P3** | SM120 custom FP4/2-bit kernels exist | Research only until memory/quality/critical path justify a port | High complexity |

## F1. Strata route-prior / tail-skip: speed is not free

**Important safety/correctness finding.** On a **single RTX 5060 Ti 16 GB with 96 GB RAM**, Strata issue #6846 (Nov 23–24, 2026) reports IQ2_XS decode dropping after changes in auto expert-cache/adaptive settings. One operator measured about 69–73 tok/s under defaults, but **135–140 tok/s** with `STRATA_ROUTE_PRIOR=1.5`, which pushed expert-cache hits to ~98%.

A follow-up explicitly warned that **route prior and route tail skip can degrade output quality and break tool calls**; the reporter's translation-only trial is not a sufficient quality gate for a coding agent. Strata's documentation also calls route prior a quality-changing experimental setting.

**Action:**
- Capture current `STRATA_ROUTE_PRIOR`, `route-tail-skip`, adaptive settings and expert-cache sizing; test on the **exact same weights and engine build**.
- Keep **accurate routing** as the quality baseline. If a lossy routing switch is ever evaluated, label it as a *different approximate model*, measure JSON/tool-call failure and coding task success, and never silently enable it.
- Check whether the observed regression still exists in the installed current Strata version; do not assume Nov 0.2.20 behavior persists in later releases.
- Cache hit rate alone is an insufficient optimization target.

Source: https://github.com/Niko1221/Strata/issues/6846

## F2. MTP footprint and draft vocabulary may be a more valuable lever than kernel work

The [tandem.cpp](https://github.com/ewhacc/tandem.cpp) authors document a Qwen3.8 Flash-Next MTP sidecar reduced **from about 3.6 GiB to 1.8 GiB** by using Q4_K for parts of the MTP head, reportedly keeping acceptance on their tests. Their recipe recommends draft length 3 on 16–24 GB GPUs and 6–10-core CPUs. This is **llama.cpp-specific**: it is not a drop-in Basalt or Strata artifact.

Separate studies on [MiaAI's DGX Spark](https://github.com/MiaAI-Lab/Qwen3.8-Flash-Next-Single-DGX-Spark/blob/main/CHANGELOG.md) restrict the MTP vocabulary (e.g. 47K/65K common tokens) to reduce draft-head work. This is **corpus dependent**: an id prefix can impair non-English or rare-code tokens. Strata already exposes `--mtp-draft-vocab FILE`; it is not a missing engine feature.

**Experiments:**
1. Measure current MTP resident bytes, emitted tokens/pass and acceptance separately for code, tool JSON, Norwegian/English prose and copied-context tasks.
2. Compare `MTP off` versus the current default, and the engine's existing draft-vocabulary feature if supported by the pinned release.
3. Build a frequency-ranked vocabulary from *held-out* real coding traces. Measure held-out token coverage; test 47K, 65K, 100K and full vocabulary, if build tooling accepts them.
4. Change drafter quantization **only if** the chosen pack/runtime supports it; run a quality/acceptance check and record extra expert-cache capacity.
5. Re-measure with two concurrent requests: extra KV and draft buffers compete for the same 16 GB VRAM.

Sources:
- https://github.com/ewhacc/tandem.cpp
- https://github.com/MiaAI-Lab/Qwen3.8-Flash-Next-Single-DGX-Spark
- https://github.com/Niko1221/Strata/blob/main/docs/DETAILS.md

## F3. A new GGUF-based hot-cache comparator

[wklaaks/llama.cpp-moecache](https://github.com/wklaaks/llama.cpp-moecache) maintains a Flash-Next/Qwen4Exp-focused llama.cpp fork with:
- a bounded read-through **GPU expert hot cache** above CPU-resident experts;
- a native MTP/NextN GGUF sidecar path;
- graph reuse and sparse-attention/QSA-related fixes.

This is a useful architecture reference for anyone evaluating a specialized fork. It preserves much of GGUF tooling, but it does not automatically supersede Strata or Basalt: benchmark on the **same quantized tensors** and disclose the fork commit.

**Suggested use:** optional baseline if main three engines still have unresolved CPU/PCIe bottlenecks, or for inspecting model-agnostic cache mechanisms. Do not begin a fourth integration just to populate a ranking chart.

Source: https://github.com/wklaaks/llama.cpp-moecache/blob/main/README.md

## F4. FreeToken: another concrete engine and implementation source

[FlashML-org/FreeToken](https://github.com/FlashML-org/FreeToken) supports Flash-Next-family paths including GPU expert offload and PLE handling. Its release notes include:
- per-layer or unified expert-cache slot pools and profile-based split;
- a per-layer MoE bandwidth probe (`ft bench bw --model ...`);
- host-locked/pinned expert bank handling when pinned-memory capacity is constrained;
- SM120 NVFP4 W4A4 prefill kernels and W4A16 decode paths.

The spectacular W4A4 kernel speedups in release notes are for particular prefill shapes on RTX 5090/PRO 6000 and **are not expected per-request gains on our DDR4+16 GB machine**. Still, the per-layer bandwidth probe and cache-placement controls are actionable.

**Action:** assess whether FreeToken's currently supported Flash-Next pack fits and is quality-equivalent enough for a *best-system* trial (class B). If not, study its profiling logic rather than porting runtime code.

Sources:
- https://github.com/FlashML-org/FreeToken/releases
- https://github.com/FlashML-org/FreeToken

## F5. Router-lookahead expert prefetch: measured positive and negative results

In FreeToken issue #677, an RTX 5080 16 GB setup (NVFP4, GPU-copy-on-miss path) reported **43.4 → 53.0 tok/s (+22%)** at 32K context after predicting the next layer's experts and staging them on a side stream. The author reported **420/420** cold greedy prompts token-identical after fixing a race in GPU slot-map updates.

A second team on RTX 5070 Ti found **about 4% slower** decode with a similar prefetch technique on another model, despite halving misses left on the critical path. It attributed the difference partly to the fraction of time actually spent copying and CUDA stream priority.

**Implications:**
- First distinguish **native CPU computation of cache misses** from **RAM→GPU copy of cache misses**. Predictive staging only helps when it overlaps expensive transfers.
- Lock down slot-map writer ordering. A side-stream that updates shared cache metadata can corrupt model execution.
- Measure total latency and copy overlap, not just prediction precision or cache hit count.
- Check the currently selected base's existing router lookahead and adapt hooks before writing new code.

**Experiment gate:** do not implement until Nsight/engine telemetry shows enough PCIe copy on the **critical path** to support a useful gain. Start with offline replay and a dry-run predictor, then a single-writer staged-copy prototype.

Source: https://github.com/FlashML-org/FreeToken/issues/677 (opened 2026-10-13).

## F6. Cache and context tuning matter more than headline capacity

A llama.cpp working-set experiment on a 16 GB GPU found that fixed GPU expert cache improved throughput substantially at 16K context, but the measured advantage diminished at 262K as attention/KV work grew. It also found that aggressive expert promotion increased cache hit rate yet **reduced** end-to-end performance due to transfer cost.

For our server:
- Test cache/KV budgets at **4K/32K/128K/262K** with exact current configurations.
- Leave VRAM headroom sufficient to avoid CUDA allocation failure or shared-memory migration. The report's ~1 GiB safety target is **specific to its Windows setup**, not a required Linux constant.
- Batching increases resident KV/state and can reduce expert-cache slots; don't infer that 2 clients should get twice the aggregate tok/s.
- Bench full prefill separately: expert staging can amortize weights over larger chunks, but long-context KV can prevent wide staging on 16 GB.

Source: https://github.com/ggml-org/llama.cpp/discussions/28363

## F7. A source-code example of end-to-end inference on a smaller card

[helgard-orlm/qwen-flash-next-8gb](https://github.com/helgard-orlm/qwen-flash-next-8gb) is a documented experimental *from-scratch* path on RTX 5060 8 GB. It uses:
- dense operations resident on GPU, on-demand NVMe expert blocks, pinned RAM LRU;
- separate GPU staging banks; next-layer router lookahead;
- custom Triton NVFP4 MoE and FP8 dense kernels;
- shared CUDA graph allocations for recurrent DeltaNet stages.

Author-reported ~9–12 tok/s is not competitive with our intended Basalt/Strata use, but the project provides a readable demonstration of **how much infrastructure even a minimal forward path needs** and good correctness-test patterns. It supports the decision to fork rather than start from scratch.

Source: https://github.com/helgard-orlm/qwen-flash-next-8gb

## F8. Quantization / model-pack alternatives and quality cost

- A Basalt Flash-Next NVFP4 derivative reports better KLD/top-1 fidelity versus an IQ3_S pack, but uses around **122 GiB** of model storage and was evaluated on an RTX PRO 5000 72 GB / high-bandwidth EPYC host, **not** a 96 GB system RAM machine. Do not download it expecting it to fit our profile.
  - https://huggingface.co/kaushikvira/Qwen3.8-Flash-Next-swift15-nvfp4-basalt
- The same model may be served with more aggressive **expert** quantization and a higher-precision dense/route head. Treat this as a separate calibrated pack experiment, not a drop-in speed patch.
- Experimental SM120 low-bit work (vLLM-Moet and Infernix) is useful for studying precision / custom CUDA but generally targets substantially more GPU memory and additional GPUs. Do **not** prioritize porting SASS kernels yet.
  - https://github.com/kacper-daftcode/vllm-Moet
  - https://github.com/Wallawalla47/Infernix

## F9. Broader benchmark evidence with RTX 5060 Ti

- [Strata issue #6846](https://github.com/Niko1221/Strata/issues/6846) directly covers a **single 5060 Ti 16 GB + 96 GB RAM** (Windows, IQ2_XS). Useful for configuration hazards, not expected speeds for our different quant and Linux runtime.
- [ISTA-DASLab discussion #82](https://huggingface.co/ISTA-DASLab/Qwen3.8-Flash-Next-GSQ-RCO-GGUF/discussions/82) covers **two 5060 Ti cards**, comparing IQ2_XS to IQ3_XXS under three-client load. The report found different solo and concurrent tradeoffs, but uses two GPUs, a file-tier RAM budget, and different formats.
- [xenodeve/Qwen3.8-Flash-Next-Tuning](https://github.com/xenodeve/Qwen3.8-Flash-Next-Tuning) is an organized experiment project with a 5060 Ti plus a second GPU and fast DDR5. Its process/ADR discipline is relevant; hardware performance isn't transferable.
- [lukaLLM's benchmark pack](https://github.com/lukaLLM/Qwen3.8-Flash-Next-VRAM-Benchmark) compares llama.cpp, SGLang and FreeToken on an **RTX PRO 6000**, including a negative result for MTP with CPU expert offload under that path. Useful for test design and fallback ideas, **not** our hardware numbers.
- [raytone-lab hardware index](https://raytone-lab.github.io/awesome-local-inference-recipes/model/qwen.html) aggregates community results. Follow primary source links and verify clocks, CPU and RAM.

## Next action recommendations

**Do now, without new fork code:**
1. Add a quality gate that includes JSON/tool calling and multi-turn coding tasks; prohibit accepting speed-only route-prior/tail-skip changes.
2. Capture MTP and KV VRAM consumption, accepted drafts/pass and expert-cache slots under 1 and 2 clients.
3. Compare MTP ON/OFF and available draft-vocabulary settings using coding-agent traces.
4. Profile CPU expert compute vs host→device transfer separately; establish whether read-ahead is relevant.
5. Consider FreeToken and llama.cpp-moecache *only after* the current Basalt/Strata/capy results are complete.

**Defer:** custom router-lookahead, custom SASS kernels, broad new engine from scratch, larger NVFP4 packs that exceed RAM.

## Evidence rules

Every proposal remains a *hypothesis* until measured in our server environment. Preserve failed experiments, exact model pack/commit, cache state, acceptance and quality checks. Public benchmark values belong in a separate “external reports” column, never mixed into local measurements.
