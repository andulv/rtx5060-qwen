# Mistral-5-Nano on this host: where the time goes and what is realistic

Date: 2026-12-20 (late evening). Sources: our benches and server logs, upstream issues and PRs up to `313e28943`, and three measurements made for this note: upstream's current tip, PR #3453, and speculation depth. Run files: [2026-12-20-mistral-headroom/](2026-12-20-mistral-headroom/) plus the evening's [bench-main/](2026-12-20-bench-main/) and [realpath probe](2026-12-20-realpath-probe/).

## 1. What we have (production: `58c86883e`, int8 KV, spec 4, 262144, reserve 1536)

| Path | Measured |
| --- | --- |
| Decode, bench conv / prose | 59–63 / 67–71 tok/s; 600-token answer 56 tok/s; real traffic 59–68 |
| Structured output, bench, no drafter | 63.6 tok/s (with the drafter, community 5060 Ti rows: 76–120) |
| Fresh prompt read, 0.8K–3.3K tokens (prompt path, one pass) | 3.2–3.7 s whatever the length |
| Fresh read ≤320 tokens (decode windows) | ~1.5 s for 160–180 tokens, ~9–12 ms per row |
| Cold read 16K / 64K (bench) | 4.0K / 4.5K tok/s → 4 passes at 64K |
| Resumed turn after a pause | 0.3 s (state restored) |
| Image | ~1.8 s encode + read |
| Model load | 57 s |

Real traffic (Dec 18–20, 23 requests): 35% of turns add ≤330 fresh tokens; TTFT median 0.5 s (≤100 fresh), 1.5 s (100–330), 3.5 s (1K–4K, p90 9.2 s).

## 2. Where the time goes

- **Decode is bound by the CPU expert path over RAM.** Per token the model routes 28 layers × 10 experts; an expert copy is ~3.2 MiB, so ~0.9 GiB of expert weights is touched per token. With 65–71% of lookups hitting the card's expert copies, ~260–320 MiB per token are read from RAM by the CPU pool. The engine's own counter says the pool reads at **29.1 GB/s**, which is our single-channel memory (26–27 GB/s measured). That is 9–11 ms of a 16–18 ms window; the rest is GPU work and synchronization (an all-resident 5090 decodes at 204 tok/s, ~5 ms a token).
- **Speculation adds little here.** A one-row window costs ~17 ms and each drafted row brings its own experts: spec 0 = 55.8 / 63.6 / 58.0 tok/s (conv / struct / prose), spec 4 = 59.3 / — / 67.2, spec 8 = 57.0 / — / 65.5. On a 5090 the same drafter gives +40–120%.
- **The fresh-read floor is one staging pass.** A prompt pass copies every off-card expert to the card: ~400 of 512 per layer × 28 × 3.2 MiB ≈ 36–40 GiB over PCIe 4.0 x8 (Basalt probe 13.9 GB/s) ≈ 3 s. Hence 3.2–3.7 s for any read of ~800–2K tokens, and ~13 s for 64K (four passes). Upstream reports the same 3.4 s pass on another x8 host (#3483).
- **Short reads (≤320 rows) skip the prompt path** and run as 16-row decode windows, each row paying its own expert reads: ~1.5 s for a 170-token turn.

Hardware ceilings: RAM 26 GB/s (2+1 DIMMs; a fourth is on order), PCIe 4.0 x8 (the RTX 5060 Ti is an x8 card; Gen5 hosts get 28.8 GB/s), 16 GB VRAM holding 15–19% of the experts.

## 3. Upstream state (Dec 20)

| Reference | What it is | Status |
| --- | --- | --- |
| #3231, #3203 | 16 GB 5060 Ti falls back to decode-window reads; maintainer reproduces; workaround `--expert-cache`/reserve | open; the fallback is gone on `main` tip `313e28943` (#3308) |
| #3316 → **PR #3453** | short reads stage only the experts they route to (≤2,048 rows), CPU computes the rare ones; threshold drops from 320 to 96 rows | open, conflicts with last night's changes; independent testers: −35% at 257 rows, −60% at 878 rows |
| #3476 | reads with off-card experts slower since #3273 (the prompt workspace) | open; #3453 fixes the reported cases |
| #3483, #3509 → PR #3570 | pass planning for long reads (one pass per chunk) and tier lending after long answers | open |
| #3678 (in tip) | spare KV space holds expert copies; longer greedy drafts | merged Dec 20 |
| #3596 | an image request re-reads a respelled conversation (agents that take screenshots) | open, fix branch |
| #3613 | doorbell thread wakes ~1,000/s while idle | open |
| #3621, #3456, #3652 | peer-mode hit rate, SSD placement on 5090, `--resident-budget-gib` | not our configuration |

## 4. Measurements for this note

**Upstream tip `313e28943`** (224 commits after #3453's base; includes #3308 and #3678):

| | v0.10.0 | evening build `58c86883e` | tip |
| --- | ---: | ---: | ---: |
| Bench conv / prose, default reserve | 62.0 / 65.7 | 63.0 / 71.4 | **68.4 / 73.9** |
| Expert hit (bench conv) | 67% | 67% | 71% |
| Prefill 16K / 64K | 3636 / 4131 | 4041 / 4552 | 4168 / 4541 |
| Serving path, default reserve | n/a | decode-window fallback on every fresh read | **no fallback** |
| 600-token answer, default reserve | — | — | 66–68 tok/s |

With `vram-reserve-mib 1536` the tip gives 64.1 / 71.5 — so the reserve is no longer needed once the tip is promoted.

**PR #3453** (built on its own base `2c9385166`, reserve 1536, same serving-path test):

| Fresh read | evening build | with #3453 |
| --- | ---: | ---: |
| 183 tokens (decode-window path before; prompt path now) | 2.28 s | **1.21 s** |
| 831 tokens | 3.47 s | **1.70 s** |
| 1,173 tokens | 3.47 s | **1.96 s** |
| 1,286 tokens | 3.84 s | **2.45 s** |
| 3,268 tokens (above its 2,048-row limit) | 3.58 s | 3.87 s |
| 600-token decode | 56 tok/s | 57 tok/s |

Its log: 111–185 experts per layer copied in, 137–161 computed by the CPU; the CPU pool ran at 29.1 GB/s.

## 5. Opinion: what is realistic

1. **Take the upstream tip — free, available now.** Mistral conversation +10% over v0.10.0, prose +12%, and the prompt path no longer falls back, so the 1536 MiB reserve (and its 4–6% decode cost) can go. Realistically that is Mistral at ~68 / ~74 tok/s with the same prompt latency as tonight.
2. **Short-turn latency will improve when #3453 lands** (merge or a rebase; it conflicts with Dec 20 changes). Expect the common agent turn — 100–2K fresh tokens — to go from 1.5–3.7 s to **1.2–2.5 s**; long reads are unchanged. Until then nothing configurable helps that path.
3. **The RAM stick is worth +25–35% on Mistral decode** (CPU pool 29 → ~45–50 GB/s: ~68 → **85–95 tok/s**), and it speeds the CPU-computed share of short reads. It does **not** shorten the staging pass, which is bound by PCIe.
4. **The next hard wall is PCIe 4.0 x8 (13.9 GB/s).** Every long fresh read pays ~3 s per pass copying ~40 GiB of experts. A Gen5 host would halve it; this T350 cannot. A second GPU in peer mode roughly doubles decode in upstream's 2×5060 Ti rows, but needs a slot with real bandwidth, power and space — not something I would try in this chassis without checking the slot map.
5. **Not worth your time:** drafter depth (spec 8 = spec 4), KV format (fp8 = int8), a larger reserve, cache-policy knobs, CPU worker counts (one core already pulls 22 of the 27 GB/s).
6. **Keep the model choice in view.** On this host Qwen4 decodes at 215 tok/s and answers a typical 1K-fresh-token turn in ~0.4 s; Mistral takes 3.5 s before the first token and decodes at 68. After items 1–3, a 1K-fresh / 800-token Mistral turn drops from ~15 s to ~11 s; Qwen4 does it in ~4 s. Mistral's case is vision at 262K and whatever quality difference you see in practice — worth a small real-task comparison before investing further.

## 6. Suggested order

1. Done 2026-12-21 03:40 UTC: upstream tip `313e28943` promoted with Mistral at the default reserve ([upgrade log §8](2026-12-20-upgrade-log.md)).
2. Watch #3453, #3483/#3570 and #3596; re-test short reads when #3453 merges. Our numbers are a ready data point for the maintainers (16 GB, 15–19% resident, 29 GB/s RAM).
3. Re-baseline after the RAM stick: decode and short reads first, staging passes unchanged.
