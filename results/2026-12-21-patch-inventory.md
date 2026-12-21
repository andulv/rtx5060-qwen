# Inventory of our Basalt patches and their relevance today

Date: 2026-12-21. Sources: the fork's `archive/experiments-*` tags (25 commits, ~4,500 lines on top of upstream bases `03e897d4d`, `c696074aa`, `e9411f12b`), the pre-cleanup archive, and upstream `main` at `313e28943` (what we run).

## Observability

| Patch | What it did | Result then | Upstream today | Relevant? |
| --- | --- | --- | --- | --- |
| Expert route trace (`BASALT_EXPERT_TRACE`, `…_WINDOWS`, `…_PROMOTION_MARGIN`, per-layer overrides; v0.7.2–0.8.0) | Time-ordered expert demands, residency and adaptive moves per decode window, with CPU/VRAM/PCIe classification | Produced the traces the [offline simulator](expert-cache-simulation-20261213/README.md) replays; policy changes cut traffic 24–53% but live decode did not move | A flight recorder for **timing** events (`--trace-ring`, `--trace-dir`, `--trace-gap-ms`, `POST /v1/trace`) and CLI-only `--dump-routing`; no ordered expert-demand trace on the serve path | Only if cache-policy research resumes. On this host the lever is RAM bandwidth, and faster RAM lowers the value of each avoided miss — low |
| Sampling logger (`sampling-log` key in the v0.6–0.7 local Python router; never committed to the fork, source lost with the old trees) | Logged each request's effective sampling parameters | Used for the Qwen4 "Focused preset" loop investigation | Load-time defaults line (`temp=1.0 top_p=0.95 top_k=20`); `--draft-log` records `R temp=… S=…` per request; no per-request top_p/top_k in the router log or metrics | A small quality-debug aid; recreate on demand (a few lines in `serve/`, or the external `inference-tests/recording_proxy.py`) rather than carry |
| Effective experiment-flag logging at model load | Made A/B trials verifiable | Moot once the flags went | The model line at load lists effective settings | No |

Upstream now covers the performance-timing side we used to patch around: `--profile` (GPU stage times), `--wait-stats` (host waits), `--decode-timing`, `--draft-log`, `--stage-timing`, `--gpu-only-full` / `--graph-only` / `--stats` (the true per-token GPU floor), and the tier's final report with the CPU pool's bandwidth (the 29.1 GB/s figure in the Mistral analysis).

## Performance knobs (all Flash-Next / `qwen4exp`, Dec 8 branch)

| Patch | What it did | Result then | Upstream today | Relevant? |
| --- | --- | --- | --- | --- |
| `iq3s_exact_single` (11 lines, `native_expert.cpp`) | Use the AVX-512 exact IQ3_S kernel for a single token instead of ggml's one-token dot | ≈+3%, inside run-to-run noise; not repeated | Unchanged by design: "the IQ2/IQ3 multi-token kernels only pay off" from two tokens up | **Yes, as a cheap re-test after the RAM stick.** Only Flash-Next's CPU experts use IQ3_S; with faster RAM the compute share grows, so the kernel choice matters more. Port is trivial |
| `cpu_tail_weight` (9 lines, `pool.cpp`) | Rebalanced short tail tasks against main tasks in the CPU pool partition (weight 4 → other values) | ≈+3%, noise; 8 was worse | The pool was rewritten: L3-group balancing, work stealing, "one tail, not two" (#3007) | No — the idea was taken up upstream in another form |
| `qfn_round_mul`, `qfn_slot_cap`, `qfn_force_batch` (per-slot speculative depth under concurrency) | Restore drafting with several active requests | Drafting returned, aggregate throughput fell 59.4 → 54.6 tok/s | Batch/verify scheduling reworked since | No |
| `qfn_warm_graphs`, `qfn_warm_solo`, `qfn_warm_prompt` (lazy graph capture / warm-up) | Defer warm-up to cut model-switch time and startup VRAM | Built, never measured | Warm-up cost reduced upstream (#2483, #3036, #2253, PLE warm-up on the calling thread); `--no-capture` is a diagnostic, not a deferral | **Possibly, as an idea rather than a patch.** Swaps are more frequent with seven models; Flash-Next's 83 s load is ~55 s of disk read at 1.1 GB/s, then ~15 s after placement (capture/warm-up) and ~7 s to ready. First measure that split on the current build; the port itself is non-trivial |

## Expert-cache policy experiments (v0.7.2–v0.7.3)

| Patch | Result | Relevant? |
| --- | --- | --- |
| Per-layer promotion-margin and decay overrides, global promotion threshold | Observational runs all 52–56 tok/s | No |
| Global allocation within equal blob-size classes | Fewer swaps, no speed change | No |
| Best-fit across fixed GPU slot sizes | Equals equal-size in simulation; a `tier_rank_test` fixture fails | No |
| Geometry guard so experiments ignore other `qwen4exp` packs | Only needed by the above | No |

The conclusion stands: adaptive swap traffic is overlapped and not on the critical path; static or learned profiles are worse than the adaptive tier; the remaining headroom needs prediction of near-term reuse, which no configuration gives.

## What to do

1. Keep the archive tags; nothing in them is applied or needed for the current build.
2. After the RAM stick: re-test `iq3s_exact_single` on Flash-Next (port the 11 lines onto `main`, one matched ABBA).
3. For model-switch latency, measure the load split first (disk, placement/pin, capture/warm-up, router start) with `--stage-timing` and the load log; only then decide whether a lazy-warm-up port or faster storage is worth it.
4. Recreate the sampling logger only when a quality investigation needs it.
