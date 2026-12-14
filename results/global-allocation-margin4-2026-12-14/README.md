# Flash-Next global allocation, promotion margin 4.0 — 2026-12-14

Normal local-agent workload on experimental Basalt branch `experiments/expert-cache-global-allocation`, commit `1b8b21711e95a73ed6777ba9f1a75ca320092256`, with:

- `adapt-decay: 0.98`
- `BASALT_ADAPT_PROMOTION_MARGIN=4.0`
- `BASALT_ADAPT_GLOBAL_ALLOCATION=1`
- No expert trace instrumentation
- Existing Flash-Next pack and production-equivalent model settings

The engine independently logged both effective experiment settings at startup:

```text
adaptive experiment: promotion margin 4
adaptive experiment: global allocation within equal-size blob classes
```

At extraction, the active run contained 193 completed requests and 96,854 emitted tokens. Median decode was 55.4 tok/s and median request hit rate 65.3%. The 54 requests emitting at least 500 tokens totaled 74,204 output tokens at an output-weighted 62.00 tok/s and 75.20% hit rate.

The adaptation log reached 34,000 windows. Across 17 two-thousand-window summaries, median swaps were 21,835, median VRAM experts 24.50 per layer-window and median CPU experts 7.54 per layer-window.

This branch permits a VRAM/RAM expert slot to move between layers only when their blobs have exactly the same byte size. It does not provide unrestricted allocation across the seven size classes. The run is an active observational snapshot, not a controlled speed conclusion. Compare with a matched task and identical starting cache/profile before attributing speed to global allocation.
