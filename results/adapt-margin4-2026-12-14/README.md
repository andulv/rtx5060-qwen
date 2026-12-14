# Flash-Next adaptive promotion margin 4.0 — 2026-12-14

Normal local-agent workload on experimental Basalt `experiments/expert-cache-trace-v072`, commit `9177ac5fb8b08757611a7e96e4fcaf63dca19d71`, with:

- `adapt-decay: 0.98`
- `BASALT_ADAPT_PROMOTION_MARGIN=4.0`
- No expert trace instrumentation
- Existing Flash-Next pack and production-equivalent model settings

At extraction, the run contained 116 completed requests and 50,236 emitted tokens. Median decode was 53.85 tok/s and median request hit rate 64.0%. The 29 requests emitting at least 500 tokens totaled 35,124 output tokens at an output-weighted 59.40 tok/s and 72.74% hit rate.

The adaptation log reached 18,000 windows. Across the nine two-thousand-window summaries, median swaps were 19,668, median VRAM experts 23.79 per layer-window and median CPU experts 8.44 per layer-window. The engine logged `adaptive experiment: promotion margin 4`, confirming that the override engaged.

Files:

- `summary.json`: run identity and aggregate request statistics.
- `requests.csv` / `requests.json`: sanitized request metadata only. No prompts, tokens, completions, tool arguments or source files.
- `adaptation.csv` / `adaptation.json`: adaptive-tier summaries from the engine log.
- `adaptation-summary.json`: aggregate adaptation counters.

This is an observational normal-workload snapshot and the run may have continued after extraction. It is not a controlled speed conclusion: request mix differs from the margin-3.0 run. A matched task is required before attributing speed to the promotion margin.
