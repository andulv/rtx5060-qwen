# Priority update: Qwen4-35B-A3B changes the optimization target

**As of:** 2026-12-05. **Highest-priority new finding of the web scan.**

## Why this is important

[Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B) was publicly announced by Hugging Face/Qwen on **2026-12-04**. It uses the same general Qwen4Exp hybrid family as Qwen3.8-Flash-Next, but is much smaller and could be a more practical **coding-agent inference target on a single RTX 5060 Ti 16 GB**.

Official launch article: https://huggingface.co/blog/qwen4

The official model: ~35B main parameters (~3.8B active/token), ~20.5B n-gram/PLE table (~56B total), 256 experts, 40 decoder layers with sparse attention/Gated DeltaNet, multimodal input and a claimed native **1M-token context**. It is **Apache-2.0 licensed**, unlike many larger Qwen3.8 Flash-Next distributions with more restrictive licensing. Check each derivative pack's own license.

The Hugging Face launch post states Qwen4 performs comparably to Qwen3.8-Flash-Next on some benchmarks and better on others. These are **publisher benchmarks, not validation on our quantization and coding tasks**.

## Concrete 16 GB implementations already exist

### Option A — Strata Compact

Strata documents three Qwen4 packs:
- **Compact 11.49 GB**, intended for 12 GiB graphics cards;
- **Balanced 22.64 GB**, intended for 24 GiB graphics cards;
- **Ultra 28.08 GB**, intended for 32 GiB graphics cards.

Source: https://github.com/Niko1221/Strata (Qwen4-35B-A3B model table).

Compact is the **lowest-friction new model test** for our existing Strata installation. It is a low-bit pack, so do not infer it retains high-precision quality. Balanced offloads and is not necessarily faster than Compact even though it has better precision.

External operator data on RTX 5060 Ti reports the Compact pack with single-stream MTP at around 121 tok/s and good English agent/tool behavior, but very poor Japanese prose in one small suite; this demonstrates why **task and language quality gates matter**, not a guaranteed local speed. Some available web indexes are mutable and may include reports dated after this snapshot; use a properly dated pinned primary report for any numeric result.

### Option B — Basalt NVFP4 pack

Basalt's first-party model guide: https://github.com/jesdga95/basalt/blob/main/docs/models/qwen4-35b-a3b.md

Basalt's described model pack is ~**42.3 GiB** total including a large n-gram table read from SSD, with routed experts in NVFP4 and dense matrices typically in Q6_K/Q8_0. The guide reports a **single RTX 5060 Ti** profile: ~13.7 GiB on GPU, ~6.0 GiB of expert weights in RAM and a 99.5% routed-expert cache-hit fraction. These are **upstream reports**, not local observations. Available Qwen4 packs can include an MTP and/or DFlash2 drafter, and use model-specific draft-vocabulary screening.

A third-party test repository provides pinned Basalt patches and benchmarks for a single 5060 Ti; understand its caveats about different pack hashes, different draft methods and exact tested engine revisions:
https://github.com/aktor-lab/Qwen4-Basalt-NVFP4

Potential merit: much less CPU expert work than Flash-Next if the hot expert working set fits in VRAM. Possible drawback: a large SSD-backed n-gram table and extra conversion/pack complexity.

### Option C — Other backends

- llama.cpp and GGUF have day-0 official support, making a useful reference.
- capy-flash supports Qwen4 and has an API/batching path, but its documented Qwen4 profile needs **two 16 GB GPUs**: not a deployable one-GPU option on our server without new work.
- FreeToken / SGLang / vLLM are interesting implementation sources but not necessarily better for 16 GB than the existing Strata or Basalt variants.

## Immediate implication: choose the MODEL before freezing the ENGINE fork

Previously our goal was “the best Qwen3.8-Flash-Next IQ3 runtime.” The real objective is **fast, reliable local coding agents**. The new model means we must evaluate:

| Track | Engine / pack | What it tests |
|---|---|---|
| Baseline A | Existing Strata + Flash-Next IQ3 | Current full-system reference |
| Track B | Strata + Qwen4 Compact | Easiest near-VRAM-resident model, lower bit precision |
| Track C | Basalt + Qwen4 NVFP4 | Balanced quality/performance on one 16 GB Blackwell card |
| Optional D | Strata + Qwen4 Balanced | Accuracy-oriented quality/control point; more CPU/RAM use |
| Optional E | llama.cpp + Qwen4 GGUF | Independent correctness/latency reference |
| Existing concurrency track | capy-flash + Flash-Next, Basalt + Flash-Next | Continue already-running engine comparisons |

The engine selection decision must use results **for the final chosen model**, not speed comparisons on an older Flash-Next pack alone.

## Required test protocol

- Same 8–12 representative coding-agent tasks across model/engine combinations, with real compilation/test results; use independent grading.
- 1 and 2 active requests; short and 16K/64K/128K prompt lengths, then native 262K/1M only if available, stable and useful.
- Report agent wall time, output tokens to reach a correct solution, tool-call validity, prefill TTFT, accepted decode tokens/sec, aggregate throughput, p95/fairness, VRAM/RAM and SSD/PLE reads.
- Apply the **same reasoning effort and output budget where semantically comparable**; report if effort controls differ and do not claim an equal-work benchmark if they do.
- Especially test **Norwegian and English** text, coding instructions and structured JSON/tool calls. A 2-bit model may fail language or correctness cases a 4-bit pack handles.
- For reproducibility, pin model SHA256, server commit, draft mode, KV format and context.
- Keep model-selection results separate from same-weight engine A/B tests.

## Candidate engine design shift

If Qwen4 performs well and keeps nearly all experts on GPU:
1. CPU+GPU expert offload remains as a fallback, but CPU-optimization work may have **low value** on the common path.
2. Concurrency and KV-cache/VRAM management become more important than low-level CPU expert kernels.
3. The new fork could be substantially smaller, with one Qwen4-family pack and SM120 code paths, but still preserve upstream's tokenizer, forward pass, draft and quality harness.
4. Budgeting the large n-gram/PLE table and its SSD/RAM access matters despite the main expert model being small.
5. A “specialized engine fork” may no longer provide enough uplift to justify maintenance if stock Basalt/Strata already serve Qwen4 efficiently.

**Recommendation: do a Qwen4 baseline first, then decide whether a fork has enough remaining headroom.**

## Follow-up actions for the server agent

1. Preserve and complete the current Flash-Next Strata/Basalt/capy runs (don't erase unfinished evidence).
2. Install/test **Strata Compact Qwen4** with a new isolated profile.
3. Test **Basalt Qwen4 NVFP4** only after recording the current, compatible pack and runtime SHA.
4. Run identical coding/tool tasks and two-client tests.
5. Report whether CPU expert time is still on the critical path for Qwen4.
6. Update [ADR 0001](adr/0001-engine-base.md) with *selected model first*, engine second, using actual local data.

### Primary sources

- Official Hugging Face release, dated Dec 4, 2026: https://huggingface.co/blog/qwen4
- Official model and license: https://huggingface.co/Qwen/Qwen4-35B-A3B
- Strata pack sizes / engine support: https://github.com/Niko1221/Strata
- Basalt Qwen4 support and 5060 Ti memory budget: https://github.com/jesdga95/basalt/blob/main/docs/models/qwen4-35b-a3b.md
- Basalt community patch/bench comparison with precise caveats: https://github.com/aktor-lab/Qwen4-Basalt-NVFP4
- capy-flash Qwen4 two-card requirement: https://github.com/ValerioDolci/capy-flash/blob/main/README.md
