# Backlog

Ordered by expected value, not by cost. Each item names the cheapest useful test. Items are hypotheses until measured; none is a mandatory queue. Pursue a new idea if it offers more.

## 1. Re-baseline when the RAM stick arrives

The 2+1 DIMM population gives 26 GB/s; balanced dual-channel DDR4 should about double that. When the fourth stick is in: `basalt-bench --hardware`, then the same bench set and `tools/realpath_probe.py` as on 2026-12-20, per model. Expected: Flash-Next decode and every cold prompt read move most; GPU-resident models least. The baseline is in [SYSTEM.md](SYSTEM.md).

## 2. Mistral: take the tip, then ride upstream's prompt-path work

Tip `313e28943` is promoted (Mistral +10% decode, no fallback, default reserve). Re-test short fresh reads when PR #3453 merges (−36…−51% here, measured on its own base) and watch #3483/#3570 (pass planning) and #3596 (image requests re-reading conversations). Also report the two cache-restore problems from the upgrade log (stale parked state shadowing a valid one; failed restore without fallback). Our numbers are a ready 16 GB / DDR4 data point for the maintainers.

## 3. nvfp4 KV for Qwen4, with a quality gate

+4% conversation and +6% prefill in the bench. Cheapest test: the 45K canary probe at 130K+ tokens and one real long resumed turn, int8 against nvfp4, comparing answers token for token where greedy.

## 4. Route work to the right model

Seven models cover different niches: Inkling (fast load, short turns), Gemma-4-26B-A4B (vision, 262K, 130 tok/s prose, quality unknown), Qwen4 stock/Swift (coding, tools, concurrency), Flash-Next (long context, refusal-free), Mistral (vision at 262K, slowest). Test: a small set of real tasks with executable checks (code, tool call, screenshot question, long resume) scored for correctness and time-to-correct on each; include the three Qwen4 packs. Then set client defaults and retire what loses.

## 5. Flash-Next critical path (one warm turn)

Cache traffic is not the bottleneck. Capture one long-history continuation with `--decode-timing`, `--wait-stats`, `--draft-log`; split CPU expert compute, worker imbalance, GPU stage time, PCIe and synchronization; include eight physical cores vs 16 threads for the CPU expert pool. After the RAM fix, repeat — the balance may change.

## 6. Pruned Flash-Next "Coder" pack (GSQ-RCO)

Routed weights 46.8 → 23.4 GiB: more residency, less RAM traffic, unknown quality. Stage, run a coding task with an executable check, compare latency, RSS and hit rate with IQ3_S.

## 6b. Re-test the IQ3_S single-token kernel after the RAM upgrade

The archived `iq3s_exact_single` patch (11 lines) routes a single Flash-Next token through the AVX-512 exact kernel instead of ggml's one-token dot; upstream keeps ggml's path by design. First screen was +3% inside noise under single-channel RAM. After the stick: port onto `main`, one matched ABBA on a real resumed turn. See the [patch inventory](results/2026-12-21-patch-inventory.md).

## 7. Model load and switching

Flash-Next loads in 84–92 s at ~1.1 GB/s. Hypotheses: read throughput is the limit, or RAM parking (`model-cache-mib`) of a small model such as Inkling or Gemma (16–17 GiB) removes swaps. One profiled load, then a parking trial with real free-RAM measurements.

## 8. Upstream cadence

Build `main` into a separate worktree weekly, `config check` + `doctor` with a matching Python environment, one smoke per model, the realpath probe, then decide. Promote only after the serving-path check: the bench misses cache and VRAM effects.

## When to move on

If a cheap test shows no meaningful signal, park it and explore something else. Revisit a negative result only when a new mechanism, model or workload changes the premise.
