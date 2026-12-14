# Flash-Next adaptive promotion margin 3.0 — 2026-12-14

Normal local-agent workload on experimental Basalt `experiments/expert-cache-trace-v072`, commit `9177ac5fb8b08757611a7e96e4fcaf63dca19d71`, with:

- `adapt-decay: 0.98`
- `BASALT_ADAPT_PROMOTION_MARGIN=3.0`
- No expert trace instrumentation
- Existing Flash-Next pack and production-equivalent model settings

At extraction, the run contained 139 completed requests and 76,019 emitted tokens. Median decode was 53.0 tok/s and median request hit rate 64.2%. The 40 requests emitting at least 500 tokens totaled 59,347 output tokens at an output-weighted 58.48 tok/s and 73.15% hit rate.

The adaptation log reached 28,000 windows. Across the 14 two-thousand-window summaries, median swaps were 21,643.5, median VRAM experts 23.35 per layer-window and median CPU experts 8.01 per layer-window.

Files:

- `summary.json`: run identity and aggregate request statistics.
- `requests.csv` / `requests.json`: sanitized request metadata only. No prompts, tokens, completions, tool arguments or source files.
- `adaptation.csv` / `adaptation.json`: adaptive-tier summaries from the engine log.
- `adaptation-summary.json`: aggregate adaptation counters.

This is an observational normal-workload run, not a controlled speed conclusion. Workload and request mix differ from the margin-1.5 traces. Compare on a matched task and account for context/hit behavior before attributing speed to the promotion margin.
