# Basalt v0.7.3 global best-fit, margin 4.0

Normal local-agent snapshot on experimental branch `experiments/expert-cache-global-v073`, commit `7260bbf16367474f971c43ad51f7df2390404fc7`.

Verified effective policy:

- `BASALT_ADAPT_GLOBAL_ALLOCATION=best-fit`
- promotion margin 4.0
- `adapt-decay=0.98`
- equal per-layer blob sizes in the tested Flash-Next pack, but candidates may take any physically compatible fixed GPU slot
- expert tracing disabled

Engine startup logged `adaptive experiment: global allocation best-fit across fixed GPU slots`, confirming the option engaged.

At extraction:

- 84 requests, 27,434 output tokens
- median decode 51.8 tok/s, median hit rate 67.5%
- long requests >=500 tokens: 49.58 output-weighted tok/s, 68.57% weighted hit rate
- 10,000 adaptation windows; median 24,018 swaps per 2,000 windows
- median VRAM experts 20.06 and CPU experts 8.11 per layer-window
- 3 page-lock warnings in the process, so TTFT is mildly confounded by the inherited 8 MiB memlock limit

Important validation note: this run exercised best-fit successfully, including normal requests and adaptive rounds. However, the branch's standalone `qwen4exp_tier_rank_test` still fails in a constructed best-fit ordering fixture. The runtime result is therefore useful observational evidence, not a complete policy validation. Keep the test failure visible before promotion.

No prompts, completions, token IDs, tool arguments or source files are included. This is an active observational snapshot, not a matched speed comparison.
