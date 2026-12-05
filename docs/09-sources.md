# Research sources and provenance

**Research date:** 2026-12-05. Sources here are reproducible links, not endorsements. Re-check upstream code and release notes before implementing an experiment. The repositories change quickly.

## Primary code and technical documentation

### Core candidate engines

- **Strata repository:** https://github.com/Niko1221/Strata
  - How it works: https://github.com/Niko1221/Strata/blob/main/docs/HOW_IT_WORKS.md
  - Detailed tuning and behavior: https://github.com/Niko1221/Strata/blob/main/docs/DETAILS.md
  - Benchmarks: https://github.com/Niko1221/Strata/blob/main/docs/COMMUNITY_BENCHMARKS.md
  - CPU scheduler: https://github.com/Niko1221/Strata/blob/main/engine/src/kernels/cpu/pool.cpp
  - CPU experts: https://github.com/Niko1221/Strata/blob/main/engine/src/kernels/cpu/expert.cpp
  - CPU expert cache: https://github.com/Niko1221/Strata/blob/main/engine/src/core/expert_cache.cpp
  - Model packs: https://github.com/Niko1221/Strata/blob/main/docs/MODELS.md
  - License: https://github.com/Niko1221/Strata/blob/main/LICENSE (MIT)

- **Basalt repository:** https://github.com/jesdga95/basalt
  - Contributor architecture constraints: https://github.com/jesdga95/basalt/blob/main/CONTRIBUTING.md
  - CPU pool: https://github.com/jesdga95/basalt/blob/main/src/kernels/cpu/pool.cpp
  - CPU experts: https://github.com/jesdga95/basalt/blob/main/src/kernels/cpu/expert.cpp
  - Expert tier: https://github.com/jesdga95/basalt/blob/main/src/core/expert_tier.cpp
  - Adaptive expert tier: https://github.com/jesdga95/basalt/blob/main/docs/configuration/adaptive.md
  - Batched decoding: https://github.com/jesdga95/basalt/blob/main/docs/architecture/batching.md
  - Continuous scheduling: https://github.com/jesdga95/basalt/blob/main/docs/architecture/continuous.md
  - Hardware probe: https://github.com/jesdga95/basalt/blob/main/docs/probe.md
  - Diagnostic flags: https://github.com/jesdga95/basalt/blob/main/docs/configuration/diagnostics.md
  - Quality suite: https://github.com/jesdga95/basalt/blob/main/docs/precision/quality-suite.md
  - Flash-Next precision: https://github.com/jesdga95/basalt/blob/main/docs/precision/qwen38-flash-next.md
  - License: https://github.com/jesdga95/basalt/blob/main/LICENSE (MIT)

- **capy-flash:** https://github.com/ValerioDolci/capy-flash
  - README (models, hardware, concurrency limits, tests): https://github.com/ValerioDolci/capy-flash/blob/main/README.md
  - NOTICE and third-party provenance: https://github.com/ValerioDolci/capy-flash/blob/main/NOTICE
  - License: https://github.com/ValerioDolci/capy-flash/blob/main/LICENSE (Apache-2.0)

### CPU-focused Qe

- Repository: https://github.com/haschka/qe
- Overview/results: https://github.com/haschka/qe/blob/main/README.md
- Detailed manual: https://github.com/haschka/qe/blob/main/MANUAL.md
- Experimental and architecture reasoning: https://github.com/haschka/qe/blob/main/docs/DESIGN.md
- Thread pool/dispatch: https://github.com/haschka/qe/blob/main/src/mem.c
- MoE grouping/execution: https://github.com/haschka/qe/blob/main/src/moe.c
- Forward/prefill: https://github.com/haschka/qe/blob/main/src/forward.c
- Independent microbenchmarks: https://github.com/haschka/qe/tree/main/bench

### Other engine candidates

- NInfer-all: https://github.com/iamwavecut/ninfer-all
- NInfer upstream: https://github.com/Neroued/ninfer
- llama.cpp: https://github.com/ggml-org/llama.cpp
- Infernix: https://github.com/Wallawalla47/Infernix
- ExLlamaV3: https://github.com/turboderp-org/exllamav3
- tandem.cpp: https://github.com/ewhacc/tandem.cpp

### Model and quantization

- Official Qwen model: https://huggingface.co/Qwen/Qwen3.8-Flash-Next
- Qwen project documentation: https://github.com/QwenLM/Qwen3.8-Flash-Next
- Basalt Flash-Next artifacts: https://huggingface.co/jesdga/Qwen3.8-Flash-Next-Basalt
- Huawei MACaQ: https://github.com/huawei-csl/MACaQ
- MACaQ GGUF notes, including MACaQ-R supported formats: https://github.com/huawei-csl/MACaQ/blob/main/llamacpp/README.md

### Hardware

- Official Intel Xeon E-2378 specification: https://www.intel.com/content/www/us/en/products/sku/212261/intel-xeon-e2378-processor-16m-cache-2-60-ghz/specifications.html
- Local measurements (RAM speed, PCIe width, effective bandwidth) **not yet attached**; see hardware inventory checklist.

## Community and comparative evidence

These sources are useful for candidate discovery **only**, not for ranking our server without an A/B test.

- Basalt community dashboard: https://basalt.jgulfo.com/community/
- Basalt comparison of seven engines on RTX 5090: https://basalt.jgulfo.com/showcase/engine-comparison/
- Strata community runs: https://github.com/Niko1221/Strata/blob/main/docs/COMMUNITY_BENCHMARKS.md
- An external engine comparison discussion: https://www.reddit.com/r/LocalLLaMA/comments/1xdlunp/i_ran_all_the_popular_qwen_38_fn_engines_on_a/
- One RTX 5060 Ti community update with long-context comparisons: https://www.reddit.com/r/LocalLLM/comments/1y96q14/rtx_5060_ti_16_gb_one_week_of_engine_updates/
- Research discussion on MACaQ: https://news.ycombinator.com/item?id=50458166
- Research discussion on Qe: https://news.ycombinator.com/item?id=50774037

The forum claims and developer results are unverified by this repository. Some reports use NVFP4, some GGUF IQ3, different draft policies and different CPUs. The model and runtime comparison class must be declared.

## Most important facts from direct source inspection

- Basalt explicitly says it targets **NVIDIA Blackwell SM120**: `CONTRIBUTING.md`.
- Basalt CPU pool has `claim_from()`, fused expert tasks and `prefetch_until_ready()`; Strata already has an atomic CPU pool and dependency-aware expert task path.
- Basalt has per-session batched decoding and a continuous serving scheduler; capy-flash documents an independent concurrent request implementation.
- Qe's `qe_drain_items()` supports a general ready-task graph; Qe's `src/moe.c` groups token/expert pairs; these are not wholesale missing from the other engines.
- Qe's reported speedups are on **its author’s CPU-only DDR5 setup** and should not be transferred to this RTX 5060 Ti.
- The operator's Basalt/Strata/capy preliminary observations are **pending replication**.

## Citation and update policy

Every future performance claim in this repository should identify:
1. whether it is **source-verified**, **upstream-reported**, **local-measured**, or **hypothesis**;
2. the source link, exact dated release/commit, model quantization/revision and hardware;
3. raw-data location and benchmark definition if local-measured.

If a source changes, pin its Git SHA or immutable release and update the citation. Preserve discarded and negative experiment results.

## Additional discovery sources (scanned 2026-12-05)

Read the [ranked findings and implementation notes](10-additional-research-2026-12-05.md) before treating these links as recommendations.

- Strata quality/performance tradeoff on 5060 Ti: https://github.com/Niko1221/Strata/issues/6846
- GGUF GPU-MoE hot-cache and MTP fork: https://github.com/wklaaks/llama.cpp-moecache
- FreeToken releases and model/quant engine improvements: https://github.com/FlashML-org/FreeToken/releases
- FreeToken one-layer expert prediction (both positive and negative measurements): https://github.com/FlashML-org/FreeToken/issues/677
- MTP quantized sidecar and test setup: https://github.com/ewhacc/tandem.cpp
- Reduced MTP vocabulary with held-out coverage measurements: https://github.com/MiaAI-Lab/Qwen3.8-Flash-Next-Single-DGX-Spark
- 16 GB GPU fixed expert working-set / KV study: https://github.com/ggml-org/llama.cpp/discussions/28363
- 8 GB Blackwell from-scratch engine implementation: https://github.com/helgard-orlm/qwen-flash-next-8gb
- Basalt NVFP4/Swift KLD vs IQ3 (too large for target memory): https://huggingface.co/kaushikvira/Qwen3.8-Flash-Next-swift15-nvfp4-basalt
- Comparative benchmark recipes on another host: https://github.com/lukaLLM/Qwen3.8-Flash-Next-VRAM-Benchmark
- Single 5060 Ti + secondary GPU optimization project: https://github.com/xenodeve/Qwen3.8-Flash-Next-Tuning
- Two 5060 Ti IQ2_XS vs IQ3_XXS under concurrency: https://huggingface.co/ISTA-DASLab/Qwen3.8-Flash-Next-GSQ-RCO-GGUF/discussions/82
- RTX 5060 Ti compiled benchmark index (verify each primary result): https://raytone-lab.github.io/awesome-local-inference-recipes/model/qwen.html

## Priority new model, official release 2026-12-04

- Qwen4 official Hugging Face launch: https://huggingface.co/blog/qwen4
- Official model and Apache-2.0 license: https://huggingface.co/Qwen/Qwen4-35B-A3B
- Strata Compact/Balanced/Ultra: https://github.com/Niko1221/Strata
- Basalt Qwen4 and single RTX 5060 Ti deployment: https://github.com/jesdga95/basalt/blob/main/docs/models/qwen4-35b-a3b.md
- Basalt optimized 16 GB community run caveats: https://github.com/aktor-lab/Qwen4-Basalt-NVFP4
- Full analysis / test plan: [Qwen4 day-one assessment](11-qwen4-day-one-assessment.md)
