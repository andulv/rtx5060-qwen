# Sub-component knowledge base — measured on this hardware, for porting

**Purpose:** everything learned about *individual engine sub-components* on this box (RTX 5060 Ti 16 GB, Xeon E-2378, 96 GB DDR4, PCIe gen4 ×8), organized so it can be ported to Basalt or a future custom engine. Every number below was **measured here** (evidence label: measured) unless marked otherwise; sources are cited per section.

**The target workload** (measured from production traffic, Nov–Dec 2026): agent-style sessions — 5–6 concurrent conversations growing to 50–146K tokens; **78 % of turns read ≤1K fresh tokens**, 10 % read 1–2K, 12 % >2K; 97–98 % of prompt tokens served from cache on follow-ups; 1–1.5K-token generations; pictures every few turns (browser agents). Any sub-component choice should optimize *this* profile, not raw greedy benchmarks.

Primary sources: `/home/herder/inference-tests/` (Oct 4–5 workspace: `plan.md`, `report.md`, `PROGRESS.md`, `optimization/*`), `/srv/strata/deploy/UPGRADE-20261202.md` (Dec 2–3 Strata tuning), `/srv/strata/deploy/ENGINE-ALTERNATIVES-20261203.md` (Dec 5–6 Basalt/capy/system), Pi session logs Oct–Nov 2026.

---

## 1. PCIe expert share (`pcie-frac`, miss split)

The share of missed experts copied to the GPU instead of computed on the CPU.

- **Calibration sweep (Strata, Oct 5, short calibration workload):** 0.00 / 0.20 / 0.35 / 0.55 / 0.75 → 37.5 / 39.4 / **40.9** / 35.4 / 30.3 tok/s. Re-confirmed Dec 2 on the new engine: auto-rule chose 0.20 → 4K decode 44.7 vs 0.35 → 55–62 tok/s; 0.55 worse everywhere.
- **The auto-rule misfires on this box:** it measured the pool at 88 µs/expert and the link at 7.7 GB/s and picked 0.20; the empirically best value is 0.35. Strata's cost model `L/(L+kR)` underweights this slow CPU.
- Basalt probes the link at startup (7.7 GB/s → its own fraction, default 0.55) and is faster than Strata anyway — its streaming/scheduling differs enough that the fraction is not directly comparable.
- capy-flash: `--miss-split` forced off for GGUF block banks (the 64 GB edition); N/A there.

**Porting note:** never trust a cost model on this host — calibrate the fraction empirically (the 5-point sweep is cheap). On the custom-engine list: measure "CPU time per missed expert" *and* "PCIe effective bandwidth" at startup, but validate the formula against a sweep on first run.

## 2. CPU prompt share / hybrid prefill (the biggest single win found)

Which side computes a fresh prompt chunk's experts (CPU) vs streams them to the GPU.

- **Strata regression found Dec 2:** its default CPU-share threshold (3,072-token chunks) made fresh 4K prompts 2.4× slower (15.1 s vs 6.4 s; 273 vs 648 tok/s prefill). On this slow Xeon the share pays only for *small* reads.
- **Threshold sweep (fresh-read TTFT, seconds):**

| chunk size | share off | max 1024 | max 1536 | **max 2048** | max 3072 (default) |
| --- | --- | --- | --- | --- | --- |
| 338 tok | 2.89 | 1.64 | 1.59 | 1.56–1.24 | ~1.6 |
| 938 tok | 3.88 | 2.23–2.48 | 2.50 | 2.01–2.3 | 2.6 |
| 1,088–1,473 tok | 6.06 | 6.06 | 2.41–2.75 | **2.4–3.2** | 6.1 |
| 1,767–2,465 tok | 6.14 | 6.14 | — | **3.2** | 6.1 |
| ≥4K tok | 6.4 | — | — | 6.4 | 6.4 |

The cliff moves with the threshold; on this box 2,048 is the knee. Under it, small reads (78 % of production turns) are 1.6–2.2 s instead of 2.6–3.0 s; over it, 1–2K reads collapse to ~6 s.
- **Why the floor exists:** each prefill chunk streams *every* expert its tokens route to over PCIe (~50 GiB at 17 % residency ≈ 3 s) regardless of chunk length — a fixed per-chunk cost. The CPU share lets the CPU compute the rare experts of a small chunk instead. (Same floor on Basalt and capy: capy with streaming fully disabled was catastrophic — 8K read 80 s — so streaming is essential, only the small-read split is tunable.)
- capy-flash: `--stream-min-tokens 256` + a CPU/GPU cost model for 256–2,047-token chunks; `--expert-cpu-threads 7` (leave one core to the main thread) measured *slower* here despite upstream advice — on 8 physical cores the 8-thread default wins.
- Basalt: GGUF-bank hybrid prefill with cost model `--gguf-hybrid-cost 35,3.6,100` (µs per expert / per routed token / per PCIe-copied expert) — its fresh-read curve was already good with defaults.

**Porting note:** implement the share with a *tunable threshold* and a cost model whose parameters are measured on first run; on this box the winning threshold is ~2× the default. The cost model should treat per-chunk PCIe streaming as a fixed cost, not per-token.

## 3. Drafter: MTP vs DFlash2, floor, depth, window policy

- **Draft floor (Oct 5, Strata MTP):** `--spec-min-p` 0.30 / 0.50 / 0.70 → 38.3 / 39.7 / **41.1** tok/s. Higher floor = fewer, better drafts wins on this model; re-confirmed flat Dec 3 (0.50/0.60/0.70 ≈ equal).
- **DFlash2 vs MTP (Dec 3, Strata):** DFlash2 (Strata's tuned drafter, 499 MB) beat MTP on long-context follow-ups: 120K warm 57.9 → 63.3 tok/s; history 65K 61.6 → 66.5; VRAM 835 vs 773 MiB free (drafter smaller). Essay @10K equal. Became the default drafter (auto→DFlash2).
- **Depth:** `--spec 4` vs 6 flat (Dec 3). capy-flash: `--draft-tokens 1` is best under concurrency, 4 destroys it (33 vs 59 tok/s aggregate).
- **Window-size policy (Dec 3, big one):** `STRATA_SPEC_FIXED=1` (fixed cost table for verify-window sizes instead of measured round times) = **+12 % decode @10K** (46.6→52.3) and level at 120K. On a box where CPU/PCIe misses distort round-time measurements, the adaptive window policy *hurts*.
- **Draft acceptance rates measured:** Strata MTP ~70–80 % (prose 67 %, code higher); DFlash2 63–85 %; capy's re-distilled MTP only 39–65 % — the drafter head quality varies by engine and matters as much as the mechanism.
- **Draft vocabulary:** subset experiments (Oct 5 draft-vocab, upstream `--draft-vocab`) rejected as non-repeatable (cold decode +2 tok/s median, paired ratios straddled 1.0).

**Porting note:** DFlash2-style drafter (block-diffusion, small VRAM footprint, re-distilled on-engine output) + fixed cost-table windows + high floor (0.70) + depth 4 is the measured-best configuration family here. capy's re-distilled MTP head shows distillation quality is the variable to watch.

## 4. Expert cache (VRAM tier)

- **Size:** ~4,200–4,900 slots of 24,576 experts fit in 8–9.5 GiB free VRAM across engines (17–20 % residency). `--vram-reserve-mib 450` (+128 slots, −270 MiB margin): inside noise — don't trade the safety margin.
- **Hit rates (production traffic):** cold ~64–68 %, warm/steady 72–81 %, small-conversation peaks 98 %. Decode speed tracks hit rate: 48 tok/s @ 74 % → 60+ @ 80 %+.
- **Learned profiles: rejected twice.** Oct 5 (Strata): cold expert hits fell 67.4 → 59–61 % and cold decode 46.2 → 40.9 tok/s with a coding-conversation-learned profile. Dec 3: the server-side learned-profile feed-back also didn't engage (config arg ordering). Ship the static frequency-ranked profile; make learning opt-in.
- **Adaptive curve:** Strata's mid-coverage defaults (swaps 96→192, decay 0.92) vs old values: no measurable difference here. `STRATA_ADAPT_OVERLAP/LAG/L2_PF/ROUTE_WIN`: all flat or worse (measured Dec 3).
- **Residency following the conversation** (Basalt/capy both): prompt-continuation keeps the next answer's experts — visible in Basalt's soak (decode *rising* 49.8→62.4 over 40 min as caches warm). This is the single behaviour that makes steady-state beat cold numbers by ~30 %; keep it.
- **Route tail skip** (Strata): on for this card class per upstream (12–16 GB +10–20 %), but it changes output slightly. Basalt computes *every* routed expert on the CPU (documented, bit-exact choice).

**Porting note:** static frequency profile + conversation-following residency + as-large-as-fits cache with a real safety margin. Learned profiles need a much stronger signal than one workload's counters before they help.

## 5. KV cache format and placement

- **int8 KV is the quality-safe choice here.** The Oct plan's rule (from llama.cpp production experience): Q4 K/V showed measurable long-document degradation at high context; int8 = default. capy profile uses int8; Basalt int8.
- **KV streaming / resident window:** 32,768 resident cells per QSA layer in VRAM, rest in pinned RAM (3.09 GiB at 262K) — 97–99 % of block reads hit VRAM in production. Works with the expert cache via the elastic budget.
- **capy's `--kv-ram-active` (active conversation's KV in RAM, VRAM freed for experts):** on one GPU it erodes decode as conversations age (expert columns shrank to 93/layer ≈ 465 experts; soak decode 40.2→35.1). On 16 GB, expert slots > KV-in-VRAM for single-stream; the trade only pays under `--max-concurrency 3`.
- **Basalt elastic KV:** KV pool's VRAM share is borrowed by the expert cache until a request needs it — measured as the best of both (58 tok/s decode + 2,300 tok/s 120K prefill).

**Porting note:** elastic budgeting (KV and experts share a VRAM arena, claimed on demand) is the winning design on this card; a fixed split starves one side.

## 6. Conversation / prefix cache (the production-critical sub-component)

- **Reuse is the workload:** 97–98 % of prompt tokens on follow-up turns; TTFT 0.14–1.5 s vs 50–100 s cold. Any engine must keep parked conversations in RAM.
- **Sizing (measured, both engines):** 16 GiB / 6 slots / min-1,024-token conversations covers catherder's 5–6 live conversations (up to 146K tokens, 2.9 GB each). Basalt's *default is off* — with it off, three small requests evicted a 120K conversation (59 s re-read); with it on, restore is 0.1–0.4 s. Always set it.
- **Picture conversations (the #2228 class bug):** a parked conversation's pictures are keyed by grid + embeddings; a resume with different picture bytes silently matches 0 tokens. Strata lost a 146K conversation this way once (open). Basalt restored 120K picture conversations correctly in repeated tests — key on content hash, not re-encoded embeddings.
- **SSD tier:** parked conversations spill to disk under pressure; restores from SSD ~6.5 s (RAM 0.1–0.4 s). Fine as overflow, don't rely on it.
- **Warm follow-up TTFT compared (120K, same fixture):** llama.cpp Oct 1.00 s; Strata 2.06–2.58 s; Strata Dec-tuned 1.34 s; Basalt 1.11–1.47 s. Sub-1.5 s is achievable and should be the bar.

**Porting note:** this sub-component decides user-visible latency more than decode speed on this workload. Test it with *interleaved* conversations and *pictures*, not just single-session follow-ups — that's where Strata's bug lived.

## 7. Vision (picture reading)

- **Image-token budget is a quality switch:** 300 tokens (CPU default) → small text unreadable (2/4 transcriptions, hallucinated lines); 1,024 → 3/4; **2,048 → 4/4** at 1600×900 screenshots (11 px text). At 2,048 a 1600×900 picture ≈ 1,400–1,500 tokens.
- **GPU reader:** 0.1–0.3 s/picture vs 2–6 s CPU (encode) — but per-picture cost is dominated by the *prefill of the image tokens* (~3 s) plus the model's deliberation (100–1,500 reasoning tokens at `effort: medium`; send `reasoning_effort: none` for pure transcription turns).
- **Elastic encoder interplay (Strata, measured):** with the GPU encoder resident, the expert cache lends it VRAM → prefill chunk halves (16,384→8,192) → a 120K prompt read 107 s instead of 67 s. The encoder must be truly on-demand (start with first picture, stop after idle — Basalt's `vision dynamic` does exactly this, no VRAM at rest).

**Porting note:** in-engine, on-demand encoder with ≥2,048-token budget and no standing VRAM cost.

## 8. Concurrency (1–2 agents)

- Strata `--parallel 2`: −35–40 % for *every* request, 0.81× aggregate — two-slot verify layout costs all windows on 16 GB.
- Basalt `parallel 2`: genuine second slot (each up to 262K ctx, ~350 expert slots cost), aggregate 1.02×, single request −11 %. Not worth it.
- **capy-flash `--max-concurrency 3 --kv-ram-active --draft-tokens 1`: 1.26× aggregate at 2 clients (58.7 tok/s), 68 tok/s at 3** — the only working parallel path, at −20–30 % single-stream and a `tool_choice: required` incompatibility.
- Practical answer for this box: **one slot, queue the rest** (a second request waits ≤ the current turn's remaining decode; both engines serialize fairly).

**Porting note:** multi-slot batched verify needs VRAM headroom this card doesn't have; capy shows the alternative (per-request draft windows in spare verify rows) is viable if single-stream is sacrificed.

## 9. System / driver / kernel (full detail in [13-system-and-driver-tuning.md](13-system-and-driver-tuning.md))

- **Driver 610 → 620 + `iommu=pt`:** decode +5.5 %, fresh 938-tok reads −44 %, 120K cold −12 %. Driver and IOMMU confounded; the mixed userspace/kernel-module state is a −40 % incident — reboot immediately after driver installs.
- **Memory:** ~74 GB/s aggregate (7 workers), ~19 GB/s single-thread. Page-locking the 47 GiB expert arena works (0 swap); `LimitMEMLOCK` would starve the box — rejected. THP `madvise` used effectively by engines (48 GB AnonHugePages observed under Strata).
- **CPU governor:** measured boosting to 4.1 GHz all-core under sustained load with `powersave`+`balance_performance` (Dec 6); an earlier idle-time observation of 2.3 GHz was a sampling artifact. Persistence mode + `vm.swappiness=10` after every reboot.
- **Measured ceilings:** PCIe gen4 ×8 = 7.7 GB/s effective; GPU never power-limited (92 W of 180 W); VRAM bandwidth is the decode bound for cache hits.

## 10. Model / quant choice (cross-cutting, measured)

- **IQ3_S (ISTA) = the quality anchor.** Oct 5 decision: IQ3_XXS faster (61 vs 46 tok/s at 120K in Strata-era engines) but judged "slightly worse"; Swift 1.5 IQ3_XXS best wall-time in the repair matrix (0.686 vs control 1.0) but a fine-tune with different behaviour; kept Base IQ3_S.
- **UD-IQ4_XS (56.2 GiB experts) on Basalt is the only above-IQ3_S quality that fits 96 GB** — costs ~25 % decode (39–46 tok/s). Use if quality is the binding constraint.
- llama.cpp vs Strata, same model, production sampling (Oct 4): llama.cpp faster short decode (62.4 vs 50.4 tok/s), Strata far faster prefill and long contexts (13.7 s vs 20+ s at 16K; 56 vs 212 s at 120K) and 10× less RAM (52 vs 11 GiB — the expert arena). The engines specialize differently; the RAM-for-speed trade is what made Strata-family the choice here.

## 11. API surface and client behaviour (measured, minor)

- All three APIs (`/v1/chat/completions`, `/v1/messages`, `/v1/responses`) share the engine path: identical cache reuse and decode; differences are conversion overhead (≤0.7 s) and wire bytes (Responses echoes `instructions` in status events).
- `tool_choice: "required"`: Strata and Basalt enforce it; capy refuses (HTTP 400). Grammar-enforced tool calls (Basalt, on by default) fix the misnamed-tool-call failure class seen with this model.
- **The model is unreliable in Pi codemode at any sampling profile** (0–2/5, misnamed tools: `code`→`codemode`, garbled catalog names); reliable with declared tools (21/21 MAF). Sampling profiles (Deterministic/Focused/Balanced/Creative) had no effect on codemode pass rate; Focused (0.3/0.9/20) is the production default — measured 5/5 with 17 requests, 28 % less accumulated context than Deterministic at equal speed.

## 12. Rejected experiments (negative results are porting knowledge too)

| Experiment | Result | Source |
| --- | --- | --- |
| Strata `--parallel 2` | every request −35–40 % | Dec 3 |
| Strata full `--deterministic` (pcie 1, CPU share off) | −34 % decode, still not bit-exact with cache misses | Dec 3 |
| `--vram-reserve-mib 450`, adapt-overlap/lag/l2_pf/route-win, spec 6, floor 0.5/0.6 | flat or worse | Dec 3 |
| Learned expert profile (Strata) | cold hits 67→59 %, decode −11 % | Oct 5 |
| Draft vocabulary subset | non-repeatable | Oct 5 |
| capy `--stream-min-tokens 0` | 8K read 80 s (CPU-only misses) | Dec 5 |
| capy `--expert-cpu-threads 7`, `--draft-tokens 4` (multi) | slower | Dec 5 |
| `LimitMEMLOCK=infinity` | would leave ~2 GiB available | Dec 2 |
| KVMem (llama.cpp era) | 256K logical context worked (41–47 tok/s) — revisit only if full attention harms agent quality | plan.md §4 |
| ExLlamaV3/TabbyAPI (27B EXL3) | 47–60 tok/s realistic vs 62.4 greedy — greedy numbers don't transfer; 13.4 GB VRAM at 122K vs 15.6 | plan.md §4 |
| "Speedy" custom Strata fork (Nov 2 session) | dual-GPU/8-channel territory; 5060-Ti-class testers got 0–10 % after full tuning; stay mainline | session 2026-11-02 |

## 13. Porting checklist for Basalt / a custom engine (ranked by measured value on this box)

1. **Elastic VRAM budget** (KV ↔ experts shared arena) — Basalt already has it; keep it.
2. **Hybrid prefill with a tuned threshold** (~2,048 tokens here) and per-chunk streaming as a fixed cost in the model — Basalt's cost model already close; verify with the fresh-read curve (938 tok in ≤1.3 s is the bar).
3. **Conversation cache on by default** (16 GiB/6 slots), picture-safe keys (content hash), sub-1.5 s 120K warm follow-ups.
4. **DFlash2-style drafter + fixed window cost table + floor 0.70 + depth 4.**
5. **In-engine on-demand vision at ≥2,048 image tokens.**
6. **Calibrated PCIe fraction** (sweep once, don't trust the formula).
7. **Static frequency profile + conversation-following residency** for the expert cache.
8. Single-slot serving with fair queuing; parallel only if capy-style spare-row drafting is adopted.
9. System floor: driver 620+, `iommu=pt`, persistence, swappiness 10 — already applied.
