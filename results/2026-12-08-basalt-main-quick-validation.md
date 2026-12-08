# Basalt latest-main quick validation — 2026-12-08

## Decision

**INCONCLUSIVE — REPEAT SHORT TEST; NOT YET READY FOR MANUAL PI HANDOFF**

The unmodified upstream build succeeded and both models passed the quick functional/tool/cache checks. It did not materially regress Qwen4 or Flash-Next, and draft acceptance improved in the matched Flash-Next tests. However, the measured Flash-Next throughput improvement was inside the observed run spread and did not recover the v0.6.2-era 60+ tok/s result. The test plan requires a clear or repeatable gain before handoff when results are close or noisy.

No production rollout or Pi test was performed.

## Baseline and candidate

| Item | Baseline | Candidate |
| --- | --- | --- |
| Source/build | Local v0.7.0 checkout `bf55f01d0fcaa512f683524e24eaae744f4209d8` | Unmodified upstream `main` `03e897d4d5534075733607eddce2e04832d4c213` |
| Binary version | v0.7.0 | v0.7.1, 163 commits after the v0.7.1 tag (`v0.7.1-163-g03e897d4`) |
| Candidate binary SHA256 | — | `d2c8cd8649ca47a7460f1f3df5444b02d89ec565057c8dd17be9298ddc641eb6` |
| Build | Release, Ninja, `qwen4exp`, `BUILD_TESTING=ON`, `WERROR=ON`, CUDA sm_120 | Same |
| GPU | RTX 5060 Ti 16 GiB, driver 620.73.04 | Same |
| GPU power limit | 180 W | Same |
| Host | Xeon E-2378, 96 GB DDR4, kernel 7.0.0-44, `iommu=pt` | Same |

The upstream candidate contained all three intended post-v0.7.0 fixes before the build:

- `c30aefe1d`: separate MTP/DFlash2 acceptance tables
- `1189d31a5`: correct prompt chunk cap when experts stream from RAM
- `6137925e7`: remove CPU-miss PCIe sharing in batch verification

No local or unmerged patch was applied to the candidate build.

## Packs and configuration

- Flash-Next: `/srv/basalt/models/Qwen3.8-FN-ISTA-IQ3_S.basalt`
- Qwen4: `/srv/basalt/models-qwen4/Qwen4-35B-A3B-NVFP4.basalt`
- Explicit request sampling: `temperature=1.0`, `top_p=0.95`, `top_k=20`
- Flash-Next profile: 262,144 context, max-running 1, int8 KV, CPU share 0.6, existing control vector
- Qwen4 profile: 524,288 context, max-running 4, MTP 8, direct PLE, inflight 256, int8 KV

The production Python distribution contains a local `sampling-log` option. Upstream `main` rejects that option because the sampling logger is not in the upstream source. Test configs therefore omitted only this diagnostic key. The model, cache, sampling and engine settings were unchanged. A production move to unmodified `main` would temporarily lose the per-request effective-sampling log unless that local diagnostic is separately ported.

## Build and functional checks

- Candidate build completed successfully: `basalt`, `basalt-bench`, `basalt-probe`, `basalt-vision`.
- Six relevant CPU tests passed: `qwen4exp_slot_read_test`, `qwen4exp_kv_batch_test`, `qwen4exp_meta_test`, `qwen4exp_dense_i8_test`, `qwen4exp_dflash2_checks_test`, `mtp_plan_bytes_test`.
- Flash-Next candidate smoke: `17 * 23 = 391`; valid required `bash` tool call with `echo ok`; marker retained over a multi-turn prompt.
- Qwen4 candidate smoke: deterministic prime implementation passed the executable checks; one valid required bash call produced the exact expected sorted output.
- No crash, load failure, or unexpected OOM was observed.

## Flash-Next matched ABBA matrix

Existing 10K essay fixture, fixed 1,000 generated tokens, one warm-up plus three measured runs per launch. Sequence `v0.7.0, main, main, v0.7.0` per spec setting; six measured requests per build and setting.

| Spec | v0.7.0 mean / median / range | Main mean / median / range | v0.7.0 acceptance | Main acceptance |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 49.82 / 50.00 / 47.5–51.0 tok/s | 49.23 / 49.25 / 48.0–50.5 | 0.0% | 0.0% |
| 4 | 56.58 / 57.40 / 53.1–59.7 | 56.78 / 56.95 / 51.9–60.6 | 63.5% | 66.6% |
| 8 | 53.27 / 53.50 / 51.3–55.6 | 54.15 / 54.05 / 49.1–59.2 | 55.7% | 62.1% |

### Mean verify window width from `--draft-log`

| Spec/build | Mean requested window | Mean accepted drafts | Draft acceptance |
| --- | ---: | ---: | ---: |
| spec 4, v0.7.0 | 2.60 | 0.99 | 62.0% |
| spec 4, main | 2.40 | 0.93 | 66.0% |
| spec 8, v0.7.0 | 2.85 | 1.04 | 56.2% |
| spec 8, main | 2.60 | 0.99 | 61.8% |

Main chose slightly narrower windows and accepted drafts more often, matching the intent of the three upstream fixes. The throughput mean improved by only +0.4% at spec 4 and +1.7% at spec 8, both inside the observed ranges. Spec 0 regressed by about 1.2%, also inside noise. This does not recover the v0.6.2 reference values of 60.86 tok/s at spec 4 or 61.24 at spec 8.

## Qwen4 matched ABBA check

MTP spec 8, direct PLE. Same `v0.7.0, main, main, v0.7.0` order and fixed 10K/1K fixture; six measured warm requests per build.

| Build | Mean / median / range | Draft acceptance | Result |
| --- | ---: | ---: | --- |
| v0.7.0 | 136.10 / 134.90 / 133.7–139.7 tok/s | 63.2% | control |
| Main | 134.88 / 134.80 / 132.2–137.4 tok/s | 61.7% | about 0.9% slower, within run spread |

Qwen4's code and required-tool checks passed. Candidate warm TTFT was lower in this server fixture (about 20–40 ms versus 150–160 ms), but that is a different server-path observation and should not offset the slightly lower decode mean without further repetition.

## Assessment

Main is not materially worse on the tested matched controls, and the Flash-Next acceptance/window behavior improved as expected from the three upstream fixes. It also passed both models' functional gate. However, the measured tok/s recovery is not clear enough to authorize a manual Pi trial under the plan's evidence rule.

**Server-agent follow-up (Dec 8):** the original suggestion to try a separate #1248 patch was mistaken. [Solo-graph fix `8945de9c`](https://github.com/jesdga95/basalt/commit/8945de9ca81828431dc7736573442c8f339448d2) is [already in the tested `03e897d4`](https://github.com/jesdga95/basalt/compare/8945de9ca81828431dc7736573442c8f339448d2...03e897d4d5534075733607eddce2e04832d4c213). Do not recreate it. The agent flagged the substantially lower Qwen4 warm TTFT above, not a material decode gain. This whole-build comparison cannot attribute the latency change to that commit alone.

For Flash-Next follow-up, the server agent proposed either a fixed-code, longer-warm-context spec 4/8 comparison or a separate trial of the existing cost-aware MTP rule (`--exp mtp_rule=1`, then `mtp_skip=1` only if the first result helps). See the [code-gain candidates](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/31-basalt-code-gain-candidates-2026-12-08.md).

The original decode verdict and measurements stand; v0.7.0 remains the recorded daily profile and rollback. For new experiments see the [source and fork review](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/research-2026-12-08.md).

## Local artifacts

Raw build logs, test logs, status snapshots, draft logs and result JSON are under:

`/srv/basalt/perf-runs/20261208-main-quick/`

References: upstream issue #1587 and issue #1248, and [the test plan](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/30-basalt-main-upgrade-quick-validation-and-pi-handoff.md).
