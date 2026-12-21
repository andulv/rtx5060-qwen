# Results index

Dated evidence, not instructions. Numbers describe the build, pack and workload recorded in each file. Rollback paths and host paths mentioned inside old reports are historical; several were removed in the Dec 20 cleanup.

## Engine and model selection (v0.6.2 – v0.7.0 era)

| Date | Result | Takeaway |
| --- | --- | --- |
| 2026-12-05 | [Engine comparison](2026-12-05-engine-comparison.md) | Basalt chosen over Strata, llama.cpp, exllama and capy-flash for prompt latency, cache restoration and serving; same-weight decode similar to Strata |
| 2026-12-07 | [v0.7.0 regression and build](2026-12-07-basalt-v070-regression-and-build.md) | Flash-Next spec 4 fell 60.9 → 56.6 tok/s from v0.6.2 to v0.7.0; plain decode ~51 tok/s; never recovered since |
| 2026-12-07 | [v0.7.0 exploration](2026-12-07-basalt-v070-exploration.md) ([csv](2026-12-07-basalt-v070-exploration.csv)) | First spec/drafter/PLE/KV screens on both models |
| 2026-12-07 | [Focused ABBA](2026-12-07-basalt-v070-focused-abba.md) ([csv](2026-12-07-basalt-v070-focused-abba.csv)) | Qwen4: MTP8 beats DFlash2/off; direct PLE saves ~10 GiB RAM for no latency cost |
| 2026-12-07 | [Long history and quality](2026-12-07-basalt-v070-long-history-and-quality.md) | 65K/120K retrieval 5/5 cold and warm; spec-4 gains inconclusive at long context |
| 2026-12-07 | [Long-history concurrency](2026-12-07-basalt-v070-long-history-concurrency.md) | Qwen4 2/3/4 active ≈190/197/204 tok/s aggregate; Flash-Next ~45–47 aggregate with width-one verify at c=4 |
| 2026-12-07 | [Qwen4 context](2026-12-07-basalt-v070-qwen4-context.md) | 3/3 canaries at 488K; 770K admitted at 405 s TTFT; 986K refused |
| 2026-12-07 | [Flash-Next YaRN](2026-12-07-basalt-v070-flash-yarn.md) | 488K reachable at ~477 s TTFT; keep native 262K |
| 2026-12-07 | [Flash-Next quantization](2026-12-07-basalt-v070-flash-quantization.md) | IQ3_S stays; IQ4_XS −25–30% decode, IQ3_XXS no repeat of old advantage |
| 2026-12-08 | [Qwen4 revised pack promotion](2026-12-08-qwen4-revised-pack-promotion.md) | Pack `09bc931b`: +15.3% strict JSON, +3.1% prose; negative screens of `qfn_round_mul`, `mtp_rule`, `cum_scale`, CPU knobs |
| 2026-12-08 | [Upstream main quick validation](2026-12-08-basalt-main-quick-validation.md) | Acceptance up, tok/s flat, warm Qwen4 TTFT lower; inconclusive, no rollout |

## Expert-cache data, traces and simulation (v0.7.2 – v0.7.3, Dec 12–15)

Goal: learn whether a better Flash-Next expert-placement policy is worth building. Outcome: policies change traffic and hit rate as predicted, but **live decode does not move** (52–56 tok/s in every arm). See [KNOWLEDGE.md](../KNOWLEDGE.md#expert-cache-policy-traffic-is-not-the-bottleneck).

| Date | Result | Takeaway |
| --- | --- | --- |
| 2026-12-12 | [Expert-cache data bundle](expert-cache-data-2026-12-12/README.md) | 163 requests, geometry (48×512, seven blob sizes), shipped profile; aggregate data cannot reconstruct routes |
| 2026-12-13 | [Ordered route trace](expert-cache-trace-20261213/README.md) | 1,500 windows, 2.16M routes, 63.7% VRAM hits (decay 0.85) |
| 2026-12-13 | [Offline simulation](expert-cache-simulation-20261213/README.md) | Replay reproduces hits/traffic; decay 0.98 −24% adaptive bytes; static profiles worse than adaptive; future-aware oracle 85% hits |
| 2026-12-13 | [decay 0.98 traces](expert-cache-decay098-2026-12-13/README.md) | Complete and partial captures, 67.0–67.2% hits |
| 2026-12-14 | [Validation and holdout](expert-cache-validation-20261214/README.md) | Margin 3/4 cut bytes −18/−30% on the holdout trace with ≈neutral hits; frozen layer profile not superior |
| 2026-12-14 | [Promotion margin 3.0 run](adapt-margin3-2026-12-14/README.md) | Live: median 53.0 tok/s, hit 64.2% |
| 2026-12-14 | [Promotion margin 4.0 run](adapt-margin4-2026-12-14/README.md) | Live: median 53.9 tok/s, hit 64.0% |
| 2026-12-14 | [Global allocation run](global-allocation-margin4-2026-12-14/README.md) | Live: median 55.4 tok/s, hit 65.3%; fewer swaps, no speed change |
| 2026-12-15 | [v0.7.3 cache-policy snapshots](v073-cache-policies-2026-12-15/README.md) | Upstream default vs equal-size+margin 4 on v0.7.3: 56.0 vs 55.3 tok/s; memlock confound documented |
| 2026-12-15 | [v0.7.3 best-fit run](v073-best-fit-margin4-2026-12-15/README.md) | Best-fit ran but `tier_rank_test` fixture fails; 51.8 tok/s |
| 2026-12-15 | [v0.7.3 slot-swap replay](expert-cache-validation-20261215/README.md) | Best-fit ≈ equal-size (+0.05 pt) with 114 MB unused slot capacity; equal-size is the simpler reference |

## Expert-cache policy runs

Live observational runs above used normal local-agent traffic on experimental builds; they are not matched controls. Long generations (≥500 tokens) ran 49–62 tok/s output-weighted in every arm.

## Upstream v0.8.0 – v0.10.0 and new models (Dec 17–20)

| Date | Result | Takeaway |
| --- | --- | --- |
| 2026-12-20 | [v0.10.0 drafter, KV and pack bench](2026-12-20-bench-v0100-drafter-kv-packs.md) ([runs](2026-12-20-bench-v0100/)) | Qwen4: DFlash 2 default +9% structured over MTP 8; nvfp4 KV +4%; Inkling MX8 pack slower; Mistral fp8 KV no gain; host RAM 26 GB/s |
| 2026-12-20 | [Upgrade log: main `58c86883e`, Qwen4 drafter, Gemma 4](2026-12-20-upgrade-log.md) ([bench](2026-12-20-bench-main/), [probe](2026-12-20-realpath-probe/)) | Not worse on any model, Mistral prefill +10%; Mistral needs `vram-reserve-mib 1536` on the serving path; parked-state layout follows the drafter |
| 2026-12-20 | [Mistral-5-Nano headroom](2026-12-20-mistral-headroom.md) ([runs](2026-12-20-mistral-headroom/)) | Decode is RAM-bandwidth-bound (CPU pool 29 GB/s); fresh-read floor is one PCIe staging pass; tip gives +10% decode and no fallback; PR #3453 halves short reads; spec 8 = spec 4 |
| 2026-12-21 | [Patch inventory](2026-12-21-patch-inventory.md) | Our archived Basalt patches vs upstream today: expert trace, sampling logger, IQ3_S single-row, CPU tail weight, round multiplier, lazy warm-up, cache-policy experiments — what is obsolete, what is worth a re-test |
| 2026-12-19 | [Community-preset bench, Flash-Next on v0.9.0](2026-12-19-community-bench-flash-next-v090.json) | Basalt `community-1` preset: 87.2 tok/s conv, 97 structured, prefill 2298 tok/s @16K (66K context, int8 KV) |
| 2026-12-20 | [v0.8.0 → v0.10.0, Inkling-2-Mini, Mistral-5-Nano, Qwen4 variants](2026-12-20-v080-to-v0100-new-models.md) | Unpatched upstream in production; six models; real-traffic rates per model; host cleanup record |

Raw local artifacts (perf-runs, raw traces, experiment build dirs) were removed on Dec 20, 2026; the committed files above are the record. The research code behind the traces lives in the `archive/experiments-*` tags of [andulv/basalt](https://github.com/andulv/basalt/tags).
