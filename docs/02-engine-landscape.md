# Engine landscape and comparison

**Research snapshot:** 2026-12-05. This is a selection guide, not a benchmark ranking. Engine releases evolve quickly.

## Shortlist

| Engine | Upstream / implementation | Strength for this project | Main concern | Suggested role |
|---|---|---|---|---|
| **Strata** | https://github.com/Niko1221/Strata | Existing working baseline; deep Flash-Next support, adaptive experts, CPU/GPU overlap, prompt/session cache | Large codebase, broad hardware/backend surface | Baseline and potential base |
| **Basalt** | https://github.com/jesdga95/basalt | Blackwell-focused fork of Strata, rich profiling, adaptive expert tier, concurrent batching | Distinct model pack; must prove gains on *this* CPU/RAM | Leading fork candidate if local tests confirm |
| **capy-flash** | https://github.com/ValerioDolci/capy-flash | NVIDIA-centric NInfer-derived engine; 16 GB configurations and batched decoding, 1–2 client behavior | Different artifact/runtime, memory demands, different optimizations | Concurrency comparator / alternative base |
| **NInfer-all** | https://github.com/iamwavecut/ninfer-all | Another specialized Flash-Next engine to compare | Check exact model/quant feature parity before testing | Optional comparator |
| **FreeToken** | https://github.com/FlashML-org/FreeToken | Per-layer MoE bandwidth probe, expert offload/cache controls and SM120 quant kernels | Different pack/runtime; measure real quality and RAM fit | Optional comparator / source of optimizations |
| **llama.cpp-moecache** | https://github.com/wklaaks/llama.cpp-moecache | GGUF read-through GPU expert cache, MTP sidecar, graph/QSA work | Fork, not stock llama.cpp; behavior and efficiency unproven here | GGUF comparator / code research |
| **llama.cpp** | https://github.com/ggml-org/llama.cpp | Broad GGUF support, reference behavior and established tools | May be slower than specialized engines for host-offloaded Flash-Next | Compatibility/reference baseline |
| **Infernix** | https://github.com/Wallawalla47/Infernix | Specialized Blackwell and MoE kernel ideas | Reported wins on other GPUs do not transfer | Kernel research |
| **ExLlamaV3** | https://github.com/turboderp-org/exllamav3 | Alternate EXL3 quantization and placement | Not directly comparable to IQ3 GGUF | Model/format experiment |
| **tandem.cpp** | https://github.com/ewhacc/tandem.cpp | Host+GPU+storage hierarchy ideas | More useful when memory pressure exceeds this host's 96 GB | Research only |
| **Qe** | https://github.com/haschka/qe | Clean CPU-oriented measurements, dispatch and kernel experiments | CPU-only, tuned to another CPU and much larger resident weights | Techniques and methodology, **not** a replacement |

Also track https://github.com/Neroued/ninfer as an upstream influence on capy-flash.

## What has been verified in upstream code and docs

### Strata

- Keeps dense operations, attention, draft path, KV, and hot experts on GPU; the CPU computes absent experts from system RAM.
- Has adaptive expert placement, multi-row CPU expert kernels, atomically claimed worker tasks, prompt-cache/conversation features, and compressed KV options.
- Has published community benchmarks and a reproducible `strata bench` runner.
- Read: [How it works](https://github.com/Niko1221/Strata/blob/main/docs/HOW_IT_WORKS.md), [technical details](https://github.com/Niko1221/Strata/blob/main/docs/DETAILS.md), [community benchmarks](https://github.com/Niko1221/Strata/blob/main/docs/COMMUNITY_BENCHMARKS.md).

### Basalt

- Forks Strata, explicitly focuses on NVIDIA Blackwell SM120, and separates model adapters from shared serving logic.
- Implements batched windows (per-session state, shared scratch, row-tagging), continuous batching and an elastic KV pool.
- Uses a CPU worker pool with fine-grained expert tasks, a GPU/CPU expert tier, an adaptive ranking, and a probing tool that can recommend worker counts and placement settings.
- Code: `src/kernels/cpu/pool.cpp`, `src/core/expert_tier.cpp`, `src/program/serve/batch_round.cpp`, `include/basalt/model/adapter.hpp`.
- Docs: [batching](https://github.com/jesdga95/basalt/blob/main/docs/architecture/batching.md), [continuous scheduling](https://github.com/jesdga95/basalt/blob/main/docs/architecture/continuous.md), [adaptive tier](https://github.com/jesdga95/basalt/blob/main/docs/configuration/adaptive.md), [probe](https://github.com/jesdga95/basalt/blob/main/docs/probe.md), [contributing](https://github.com/jesdga95/basalt/blob/main/CONTRIBUTING.md).

### capy-flash

- Uses a separate NInfer-derived codebase and its own packed artifact format.
- Documents specific single/dual 16 GB GPU setups; the Flash-Next 64 GB edition is especially relevant to available host RAM.
- Explicitly supports multiple concurrent Flash-Next requests (with batching), but its README warns that throughput and memory behavior vary with drafting and concurrent context.
- Recent changes can change viability: pin a release and test every upgrade.
- Docs: [README, limits and test commands](https://github.com/ValerioDolci/capy-flash#known-limits) and [project NOTICE](https://github.com/ValerioDolci/capy-flash/blob/main/NOTICE).

## Performance evidence: do not misread public numbers

- A Basalt-hosted seven-engine comparison measured **one RTX 5090** with NVIDIA NVFP4; it is **not** evidence of the relative speed of IQ3 engines on a 5060 Ti + DDR4 Xeon.
  - https://basalt.jgulfo.com/showcase/engine-comparison/
- Community results include 5060 Ti systems with other CPUs/RAM and differing model packs; use them to identify promising configurations, not to forecast our throughput.
  - https://basalt.jgulfo.com/community/
  - https://github.com/Niko1221/Strata/blob/main/docs/COMMUNITY_BENCHMARKS.md
- The local agent's provisional operator observation is **Basalt > Strata in some tests; capy-flash handles two requests well**. Controlled run data is still required.
- Speculative decoding makes published tok/s particularly sensitive to accepted tokens per verification pass; report both **emitted tokens/s** and **model passes/s**.
- Cache state, CPU worker counts, cooling, PCIe lanes, quantization and source-model identity can invalidate apparent speed differences.

## Fair comparison rule

**Tier A (engine A/B):** same source-model revision, exactly the same tensor values/quantization where possible, context/KV format, decoding policy, prompt, cache state, and number of clients. When formats force representation differences, mark the experiment **not same-weights**.

**Tier B (deployable system comparison):** each engine's best valid supported pack, with quality gates, and a fixed RAM/VRAM budget. This answers “what is best to operate?” but not “which engine executes the same model faster?”

**Tier C (model-selection comparison):** alternative models against agent-task accuracy and cost; not evidence of an engine optimization.

See [benchmark protocol](05-benchmark-plan.md).

## Selection criteria for the fork

Prefer the engine with the best joint result on:
1. Proven quality and tool-call reliability.
2. One-user throughput and p95 latency.
3. Two-user throughput **and fairness** at realistic context.
4. Instrumentation sufficient to locate bottlenecks.
5. Minimal complexity to retain upstream improvements and test changes.

Do not choose based on a single headline tokens-per-second figure or the smallest source tree.

## Additional field research (2026-12-05)

Important new findings include (1) a Strata RTX 5060 Ti regression where a faster route-prior setting may harm tool calling, (2) a compact MTP sidecar and reduced-vocabulary experiments, (3) contrasting positive and negative prefetch results on SM120 cards, and (4) FreeToken and a Qwen4Exp-specific llama.cpp hot-cache fork. See [the evidence-ranked research scan](10-additional-research-2026-12-05.md). These are **not** local performance measurements.
