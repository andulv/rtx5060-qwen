# Initial Basalt v0.7.0 exploration summary

This was an exploratory campaign, not an acceptance decision. A single fixed essay fixture and the existing gate set were used to preserve outputs for later A/B/ABBA follow-up.

## Control

- Source build: `/home/herder/basalt-v070-dev/bin/basalt`, `bf55f01d0fcaa512f683524e24eaae744f4209d8`
- Prebuilt: `/srv/basalt/basalt-v0.7.0-linux-x64/bin/basalt`
- GPU: RTX 5060 Ti 16 GiB, driver 620.73.04
- KV: int8, 262,144 context, one running request unless stated otherwise
- Sampling: 1.0 / 0.95 / 20
- Production remained unloaded only during the campaign and was restored afterward.

## Functional/gate observations

Flash-Next source build:

- 4K retrieval: 5/5, TTFT 3.62 s, prefill 1,246 tok/s, decode 54.2 tok/s.
- 120K cold: 5/5, TTFT 53.0 s, prefill 2,268 tok/s, decode 56.2 tok/s.
- 120K warm: 5/5, TTFT 1.82 s, decode 55.9 tok/s.
- Vision: 3/4 questions correct. The same question missed as in both model runs; investigate prompt/image parsing separately if this gate matters.

Qwen4 source build:

- 4K retrieval: 5/5, TTFT 1.31 s, prefill 4,732 tok/s, decode 285.5 tok/s on that short structured task.
- 120K cold: 5/5, TTFT 13.2 s, prefill 9,181 tok/s, decode 276.4 tok/s.
- 120K warm: 5/5, TTFT 0.71 s, decode 289.7 tok/s.
- Vision: 3/4, same missed question as Flash-Next.

## Flash-Next speculative-depth matrix

Synthetic 10K essay, fixed 1,000 generated tokens, five warm runs:

| Setting | Weighted warm decode | Median | Draft acceptance | Note |
| --- | ---: | ---: | ---: | --- |
| default spec 8 | 52.8 tok/s | 53.6 | 56.3% | control order after prior gate activity |
| spec 0 | 50.3 | 50.5 | 0% | stable plain decode |
| spec 4 | **55.4** | 55.7 | **62.4%** | best in this fixture |
| spec 6 | 53.5 | 53.7 | 57.9% | no repeatable benefit over 4 |
| spec 8 | 52.0 | 51.8 | 55.8% | reproduced current weaker default behavior |

Preliminary finding: `--spec 4` is worth further investigation for Flash-Next. It gained about 5% over the observed default in this fixture with higher draft acceptance. It still needs structured/tool, long-warm-history, ABBA and output-parity follow-up.

## Flash-Next short-prefill CPU-share

For prompts below roughly 2K fresh tokens, `prefill-cpu-share=0` was consistently worse. The 0.6 and 1.0 values were nearly equal. TTFT examples:

| Fresh tokens | share 0 | share 0.6 | share 1.0 |
| ---: | ---: | ---: | ---: |
| 338 | 2.09 s | **1.44 s** | 1.52 s |
| 510 | 1.95 | 1.15 | 1.15 |
| 938 | 2.19 | 1.38 | **1.37** |
| 1,452 | 2.35 | 1.60 | 1.60 |
| 1,727 | 2.49 | **1.74** | 1.77 |
| 2,001 | 2.52 | **1.86** | 1.88 |
| 2,420 | 3.01 | **3.01** | 3.02 |
| 3,964 | 3.14 | **3.13** | 3.15 |
| 8,185 | 4.18 | **4.18** | 4.19 |

There is a clear cliff around 2.0–2.4K where the CPU-share advantage disappears. Keep 0.6; 1.0 is not materially better.

## Qwen4 drafter matrix

Synthetic 10K essay, fixed 1,000 generated tokens, five warm runs:

| Setting | Weighted warm decode | Median | Draft acceptance |
| --- | ---: | ---: | ---: |
| default DFlash2 | 126.6 | 126.3 | 57.8% |
| spec 0 | 102.8 | 102.8 | 0% |
| DFlash2 spec 4 | 126.1 | 126.4 | 58.8% |
| DFlash2 spec 8 | 125.0 | 125.3 | 61.2% |
| DFlash2 spec 12 | 125.2 | 125.7 | 61.2% |
| MTP spec 4 | **137.4** | **137.4** | 61.0% |
| MTP spec 8 | 136.7 | 136.2 | 60.5% |
| MTP spec 12 | 136.7 | 136.3 | 60.5% |

MTP is clearly faster than DFlash2 in this fixture. Spec 4 had the highest result but the widest spread; spec 8 was nearly identical and much tighter. Prefer MTP 8 for the next workload-specific stage.

## Qwen4 PLE direct vs RAM

With MTP 8:

| Metric | direct | RAM | RAM cost |
| --- | ---: | ---: | ---: |
| 4K TTFT | 1.40 s | 1.24 s | about 10.4 GiB higher process RSS |
| 120K cold TTFT | 13.88 s | 13.64 s | about 10.1 GiB higher process RSS |
| 120K warm TTFT | 1.00 s | 0.99 s | no material improvement |
| 4K decode | 227.9 tok/s | 233.1 | small, near one-run noise |
| 120K cold decode | 205.9 | 206.8 | effectively equal |

Keep direct as the likely default. RAM mode is only a small latency option at a very large memory cost. `--ple-inflight 64/128/256/512` produced essentially identical 4K and 120K timings, so the default 256 is not the source of a visible bottleneck.

## Concurrency: short 10K histories, 1K output/request

### Qwen4, MTP 8, direct PLE

| Active | Concurrent aggregate | Sequential aggregate | Ratio | Per-client decode |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 136.9 | 136.5 | 1.00x | 138.8 |
| 2 | 186.5 | 129.4 | 1.44x | 93.6–98.3 |
| 3 | 227.8 | 133.0 | 1.71x | 76.2–77.9 |
| 4 | **255.5** | 132.3 | **1.93x** | 64.4–65.8 |

Qwen4 batches well in this synthetic short-context case. Investigate `max-running 3` or 4 only after long-history KV/expert-cache tests.

### Flash-Next, spec 4

| Active | Concurrent aggregate | Sequential aggregate | Ratio | Per-client decode |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 57.3 | 52.8 | 1.09x | 57.7 |
| 2 | 51.8 | 52.7 | 0.98x | 26.1–26.6 |
| 3 | 58.7 | 55.8 | 1.05x | 19.7–20.5 |
| 4 | 58.0 | 53.4 | 1.09x | 14.6 |

Flash-Next gains little aggregate throughput and sharply worsens individual latency. At four active requests, draft counters were zero, so drafting is effectively absent in that batched path. This deserves profiling; it may explain the flattened aggregate rate. Keep `max-running 1` for interactive one-agent use unless a real overlap workload proves otherwise.

## Locally built vs prebuilt release

With the same fixed source tag and pack:

- Flash-Next `spec 4`: source weighted warm decode 55.4 tok/s; prebuilt 53.9 tok/s. The source build was also faster from 512 through approximately 2K fresh-prompt tokens; the 2.4K+ values converged.
- Qwen4 MTP 8: source 136.7 tok/s; prebuilt 136.0 tok/s. Effectively equal and consistent. Source short-prefill was equal or faster after the first 338-token cold request; 0.86 vs 0.47 at the first 338-token row is a warm-up/startup anomaly requiring repeat before interpretation.

Conclusion: the source build is not obviously disadvantaged. There is no need to add global `-march=native`, LTO or fast-math merely to close a build gap.

## Follow-up priorities

1. Repeat Flash-Next spec 4/default 8 in ABBA order; test structured tool output, code, 65K/120K warm histories and actual task completion.
2. Test Qwen4 MTP 4 vs 8 on structured tool/JSON and image turns; MTP 4's higher synthetic peak may not hold.
3. Profile Flash-Next c=4's zero-draft path and verify whether it is intended, then test real 2–4-client agent overlap.
4. Repeat prebuilt/source short-prefill A/B after identical warm-up, especially Qwen4's anomalous first 338-token row.
5. Keep PLE direct/inflight 256.
6. Use these results to choose the next code-level instrumentation; no code change is justified solely by this first pass.
