# Basalt v0.7.3 cache-policy snapshots — 2026-12-15

Both runs use the v0.7.3 experimental build at `7260bbf16367474f971c43ad51f7df2390404fc7` (`BASALT` binary SHA-256 in `manifest.json`). They use the same Flash-Next pack and production-equivalent model settings.

## `upstream-default/`

- Upstream adaptive policy: default decay 0.85 and promotion margin 1.5.
- Experimental cache overrides disabled.
- Completed 1,500-window expert trace: 2,521,920 route entries, 69.57% VRAM-hit fraction, no validator errors.
- 104 sanitized request records, 55,109 output tokens, median 55.95 tok/s.
- This process inherited the old 8 MiB memlock limit. It generated 19 page-lock warnings and a 98.7 s maximum TTFT. Its TTFT/latency is confounded and should not be compared directly with an unlimited-memlock run.

## `equal-size-margin4/`

- `adapt-decay=0.98`
- promotion margin 4.0
- equal-blob-size global allocation enabled
- 150 sanitized request records, 82,700 output tokens, median 55.25 tok/s and 67.2% median hit rate.
- 36 long responses (>=500 tokens): 59.23 output-weighted tok/s and 74.74% weighted hit rate.
- 32,000 adaptation windows: median 13,908 swaps per 2,000 windows.
- One early page-lock warning; subsequent snapshot did not show the repeated warning pattern of the upstream-default run.

These are active observational snapshots, not matched controls. Workload, run phase, and page-lock conditions differ. The primary value is policy behavior and trace coverage; do not claim a clean speed gain without a matched ABBA run.
