# Basalt v0.6.2 → v0.7.0 upgrade — measured findings

**Date:** 2026-12-06 (night). **Status:** deployed to production and verified. All numbers measured on this server with the standard probe set; baseline = v0.6.2, ISTA-IQ3_S pack, driver 620.73.04 + `iommu=pt`.

v0.7.0 was released 2026-12-06. Relevant changes: continuous batching reaches Flash-Next (`--parallel`/`--batch`/`--slots` removed, replaced by `max-running`, up to 64 slots); `basalt serve` binds in <1 s; a real stop path (fixes slow `systemctl stop`); Qwen4-35B-A3B and EXL3 experts join; the PCIe probe now measures 13.9 GB/s (vs 7.7 before the driver round — the driver 620 + `iommu=pt` change doubled effective DMA bandwidth; the engine's auto `pcie-frac` adjusted to 0.38).

## Same-weights comparison (ISTA-IQ3_S pack, engine_gates + probes)

| Probe | v0.6.2 | v0.7.0 (`max-running 1`) | v0.7.0 (`max-running 3`) |
| --- | ---: | ---: | ---: |
| sanity 17×23 / smoke / tool call | 391 / 10/10 / ok | 391 / 10/10 / ok | — |
| history 65K cold: TTFT / retrieval | 32.2 s / 5/5 | 30.7 s / 5/5 | — |
| 120K cold: TTFT / prefill / decode | 51.6 s / 2,327 / — | **50.3 s / 2,389** / 53.2 | — |
| 120K warm follow-up TTFT | 1.47 s | 1.61 s | — |
| essay decode @10K (weighted) | 63.0 tok/s (drafts 63–65 %) | 55–58 tok/s (drafts 56–59 %) | ~52 |
| fresh reads 338 / 938 / 1,473 / 4,009 / 8,185 tok | 1.27 / 1.28 / 1.51 / 2.70 / 4.10 s | 1.65 / 1.48 / 1.65 / 3.14 / 3.97 s | — |
| 2 concurrent essays: aggregate vs sequential | 0.96–1.02× | (queues, ~52 agg) | **1.08×** (28.1 + 28.7 tok/s) |
| 3 concurrent essays: aggregate | — | — | **62.3 tok/s** (21–22 each) |
| 9–10 min agent soak | 55.2 decode median, 0 errors | **53.8 median, 0 errors, no drift** (cvec on) | — |

## The one regression, isolated

Single-stream essay decode is ~57–58 vs 63.0 tok/s (−8–10 %), entirely from **draft acceptance 56–59 % vs 63–65 %** — v0.7.0's new batch-round drafting path. Ruled out by measurement: the control vector (no-cvec run identical), window sizing (`spec 8` / `mtp-max-t 8` fixed — no change), the 64-slot pre-allocation (`max-running 1` recovers ~2 tok/s of it), pool-workers 6/7/8 (all within noise; default auto = 7 kept), and machine interference (a Chrome/Playwright run mid-session explained one 47.8 outlier; re-measured clean). In soak terms (realistic agent traffic with prefill mixed in) the cost is ~2.5 % (53.8 vs 55.2 median). Note: v0.7.0's essay generations also stop at ~500 tokens where v0.6.2 ran to 1,000 under the same seed — output text differs slightly (some rounding change upstream), quality gates all pass.

## Concurrency qualification added 2026-12-06

The 2-client **56.8** and 3-client **62.3 tok/s** aggregate results on v0.7.0 demonstrate useful **short synthetic decode** parallelism. They do **not** establish performance with three 100–200K-token agent histories, or prove zero KV preemption/expert displacement. The old v0.6.2 three-client value **31.7** is no longer a current Basalt ceiling. Qwen4 has no local parallel matrix. The staged real-history saturation and Qwen4 512K/1M context tests are in [27](27-concurrency-and-context-capacity.md).

## The concurrency trade, and the `max-running` decision

- `max-running 1` (production choice): best single-agent latency (57–58 tok/s); two queued agents get ~the same aggregate as two parallel ones (queueing is fair); cold 120K prefill slightly better than v0.6.2.
- `max-running 3`: real parallelism (1.08× at 2, 62 tok/s at 3) at ~52 tok/s single-stream — 64-row batch windows cost every window. For catherder's profile (mostly one active agent) `max-running 1` wins; switch to 3 for heavy multi-agent periods (one config line + restart).
- capy-flash remains the concurrency champion (1.26× at 2, 68 at 3) but at a bigger single-stream cost and `tool_choice: required` incompatibility.

## Deployment notes

- `/srv/basalt/current` symlink → `basalt-v0.7.0-linux-x64`; `start-basalt-qwen38.sh` uses it — future weekly upgrades are one `ln -sfn` + restart.
- Production config: `max-running 1`, control vector on (verified loading: `layers 4..44, 41 steered`), everything else unchanged (16 GiB conversation cache, vision dynamic, grammar). **Later update:** current sampling uses each model pack's metadata defaults; see [25](25-sampling-policy.md) and [current runbook](14-deployment-runbook.md).
- `/srv/.venv-basalt` rebuilt (its pip shebangs broke in the /home→/srv move).
- `/srv/basalt/test-ctl.sh` runs a side test instance on port 9932 with `basalt_config.test.json` (handy for gating upgrades; only one engine fits in RAM at a time — the production engine can be parked with `POST /unload` and restored with `POST /load` without sudo).
- Verified in production: v0.7.0 engine, cvec line, 391 sanity, loaded in ~55 s.
