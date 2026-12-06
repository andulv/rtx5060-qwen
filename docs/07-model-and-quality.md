# Model pack, quantization and quality research

**Current baseline:** Qwen3.8-Flash-Next in an IQ3-class pack used by Strata. The **exact** variant, revision and filenames must be recovered from the local agent.

**December 6 update:** for the actual deployed ISTA IQ3_S pack, measured speed comparisons, alternative model cards, RAM feasibility and recommended tests are now documented in [Flash-Next quantization alternatives](22-flash-next-quantization-options.md). The older claim that UD-IQ4_XS is the only potentially higher-quality pack compatible with 96 GB RAM is not established; SSD-backed tables and mixed-precision packs can change that tradeoff.

## Separate three different optimization decisions

1. **Engine speed on identical weights**: use the same numeric model wherever possible.
2. **Packed model quality/performance**: select an alternate quantizer or per-tensor precision, with calibration and quality gates.
3. **Different model**: choose a different model family, which changes accuracy and often output length; do not confuse with either step above.

A custom pack may be more useful than a custom kernel, but only if it preserves useful coding-agent behavior.

## Candidate pack strategies

| Tensor/part | Research direction | Why | Risk |
|---|---|---|---|
| Dense attention/GDN/indexer | Preserve precision until profile shows cost | Frequent mandatory computation, small relative to entire MoE in many packs | Quality sensitivity |
| Router, shared expert, output head | Compare higher precision and calibration loss | Routing and token ranking affect all outputs | High loss sensitivity |
| GPU-resident routed experts | Hardware-optimized format supported by SM120 kernels | Increase useful resident work | Different arithmetic/format |
| CPU-resident routed experts | Native AVX-512-friendly quant representation | Reduce CPU kernel time | Extra RAM, quality change |
| Rare/less sensitive experts | Lower bit depth if evidence supports it | Reduce resident and transfer footprint | Routing diversity makes “rare” workload-dependent |
| MTP/drafter | Benchmark actual acceptance and verify cost | Faster useful tokens per pass | Draft overhead and KV pressure |
| KV cache | INT8 / hybrid / 4-bit *as separately labeled variants* | Frees VRAM for experts, longer context | Accuracy and prefill tradeoffs |

No row is an established optimal recipe for this machine.

## Proposed controlled pack workflow

1. **Freeze** the original model and exact quantized pack hashes.
2. **Capture** a small representative calibration set: software engineering, tool calls, context replay, long prompts, mixed prose. Keep sensitive code private.
3. **Measure** baseline perplexity/KLD against a suitable higher-precision reference when accessible; always also run agent tasks.
4. **Quantize one tensor group at a time**; record exact calibration and conversion commands.
5. **Evaluate** artifact size, RAM/VRAM footprint, load time, decode/prefill, 1/2 active sessions, tool-call validity and task success.
6. **Compare on a Pareto plot** (quality vs useful tokens/s vs total resident bytes). Do not choose by file size alone.
7. **Pin** the chosen pack and save conversion scripts plus manifest; no opaque downloads.

KLD and perplexity are useful regressions, but they cannot replace coding-agent task success or structured tool-call validation.

## Alternative formats and current research

- Strata documents multiple IQ2/IQ3/Q4 variants and its model compatibility in [MODELS.md](https://github.com/Niko1221/Strata/blob/main/docs/MODELS.md).
- Basalt documents Flash-Next precision sweeps and project-specific packs in [Flash-Next precision](https://github.com/jesdga95/basalt/blob/main/docs/precision/qwen38-flash-next.md) and [Hugging Face pack cards](https://huggingface.co/jesdga/Qwen3.8-Flash-Next-Basalt).
- capy-flash's Flash-Next 64 GB and NVIDIA NVFP4 editions represent different trade-offs; these are not directly comparable to Strata's IQ3 without a quality check.
  - https://github.com/ValerioDolci/capy-flash
- Huawei's [MACaQ](https://github.com/huawei-csl/MACaQ) offers alternative quantization research. [MACaQ-R GGUF instructions](https://github.com/huawei-csl/MACaQ/blob/main/llamacpp/README.md) specify code updates for Q4_K/Q5_K/Q6_K; do not assume direct IQ3 support. Some model-specific transformations need compatible runtime support.
- Experimental formats such as EXL3 or custom ternary packs must be evaluated as **new artifacts**, and may not run in Basalt or Strata without conversion/kernel work.

## Why separate CPU and GPU formats?

The GPU uses Blackwell-oriented matrix kernels and 16 GB local memory. The CPU uses AVX-512/VNNI and DDR4 with a smaller bandwidth ceiling. An identical quantization can be convenient for distribution but non-optimal for each execution location.

Before proposing two copies or conversion of a hot subset:
- determine which experts actually execute on CPU,
- measure whether their kernel is **bandwidth-bound** or **compute-bound**,
- check whether a new representation reduces real memory traffic,
- include conversion scratch and pinned memory,
- check if expert placement changes after a topic shift,
- measure whether GPU/CPU output differences cause unwanted drift.

A static classification “GPU experts vs CPU experts” may become stale as the adaptive cache changes. If separate formats are used, ensure both formats exist where placement can change or make conversion/placement explicit.

## Must-pass quality checks

- Valid OpenAI-compatible tool call IDs, names and JSON arguments.
- No malformed structured output under representative schemas.
- Coding tasks with file edits, test execution, build repair and multi-turn continuation.
- Long-context recall and source-file referencing.
- Run-to-run output consistency where the engine claims it, and documented acceptable drift where CPU/GPU placement changes floating-point rounding.
- Clear treatment of `finish_reason`, context exhaustion, cancellation and multi-client interference.

A model that emits more tokens to finish the same task may be operationally slower even with a higher decode tok/s.

## Artifact manifest template

```yaml
source_model: Qwen/Qwen3.8-Flash-Next
source_revision: FILL_IN
engine_artifact_format: FILL_IN
quantizer_and_revision: FILL_IN
quantization_scheme: FILL_IN
tensor_overrides: {}
calibration_dataset_revision: FILL_IN
model_files_sha256: []
draft_files_sha256: []
kv_format: FILL_IN
context_limit: FILL_IN
reference_quality_report: FILL_IN
conversion_command: FILL_IN
```
