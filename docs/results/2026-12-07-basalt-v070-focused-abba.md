# Basalt v0.7.0 focused ABBA follow-up

## Method

- Date: 2026-12-07.
- Source build and pack identity are unchanged from the initial exploration.
- Production was unloaded only for the test interval and restored afterward.
- Default pack sampling: 1.0 / 0.95 / 20.
- Each profile was cold-started four times in balanced ABBA order: `8,4,4,8,8,4,4,8`.
- Within each start, identical essay, required-tool and code requests were warmed once and then measured once.
- These are performance and reproducibility observations, not task-quality acceptance results.

## Flash-Next: spec 4 vs spec 8

| Case | spec 4 mean | spec 8 mean | Spec 4 delta | Notes |
| --- | ---: | ---: | ---: | --- |
| 10K essay, 1K output | 55.20 tok/s | 51.78 tok/s | +6.6% | 60.2% vs 56.4% draft acceptance |
| 10K code, 1K output | 61.27 tok/s | 58.58 tok/s | +4.6% | 74.9% vs 68.1% acceptance |
| Required tool call | 58.90 tok/s | 53.92 tok/s | +9.2% | spec 4 emitted 251 tokens; spec 8 emitted 124 |

Spread was small enough to investigate but not enough to make a production change yet:

- Essay: spec 4 53.0–57.9, spec 8 49.7–55.1 tok/s.
- Code: spec 4 58.6–63.0, spec 8 56.4–60.7 tok/s.
- Required tool: spec 4 53.8–60.8, spec 8 51.4–55.0 tok/s; all 8/8 requests produced one valid `bash` call.

The important caveat is output length/content. With the same fixed seed, each profile gave stable but different response hashes for essay and code. Speculative verification preserves the sampled distribution but does not promise the same random path for different draft configurations. The tool case also completed in half the tokens under spec 8, so spec 4's higher token rate did **not** produce the shorter task wall time.

Conclusion: `spec 4` is a credible decode-speed candidate for long code/prose, but not yet a general default. Next validate actual code correctness, tool argument semantics and 65K/120K warm follow-ups.

## Qwen4: MTP 4 vs MTP 8

| Case | MTP 4 mean | MTP 8 mean | Notes |
| --- | ---: | ---: | --- |
| 10K essay, 1K output | 135.65 tok/s | **139.82 tok/s** | MTP 8 +3.1%; 64.1% vs 61.1% acceptance |
| 10K code, 1K output | **171.95 tok/s** | 165.57 tok/s | MTP 4 +3.9%; 72.5% vs 67.8% acceptance |
| Required tool call | **166.45 tok/s** | 148.47 tok/s | MTP 4 emitted 199 tokens; MTP 8 emitted 79 |

Observed task wall time:

- Essay: MTP 8 7.26 s versus MTP 4 7.48 s.
- Code: MTP 4 5.95 s versus MTP 8 6.16 s.
- Required tool: MTP 8 0.70 s versus MTP 4 1.35 s because it generated much less text.

All required-tool requests produced one valid `bash` call. Output hashes were stable within each configuration and differed across configurations.

Conclusion: there is no universal MTP winner. MTP 8 favors this prose essay and the compact tool completion; MTP 4 favors the fixed-length code generation. MTP 8 remains the safer stable default candidate until task success and real agent wall time separate the paths.

## Findings worth retaining

1. Flash-Next spec 4 is not a false positive: it repeated across ABBA order for essay, code and tool decode rate.
2. Fixed token-rate gains can hide a worse total result because draft depth changes the random path and response length. Always report actual emitted tokens and wall time.
3. Required tool syntax remained valid in every focused run, but argument semantics and response hashes were not evaluated in this pass.
4. Qwen4 MTP preference appears workload-sensitive, which supports separate profiles or a later adaptive policy only if a reliable predictor is identified.
5. The same seed does not make responses byte-identical across speculative depths. Do not use byte identity alone as the correctness criterion.

## Next tests

- Save and compare full tool messages with call IDs removed.
- Verify generated code with a deterministic test harness rather than only timing it.
- Repeat Flash-Next spec 4/8 at 65K and 120K warm history.
- Repeat Qwen4 MTP 4/8 on task-verifier workloads with measured solves/hour.
- Profile the Flash-Next batched path where c=4 previously disabled drafting.
