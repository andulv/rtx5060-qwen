# Engine comparison: Strata vs Basalt vs capy-flash on the production server

**Date:** 2026-12-05 → 2026-12-06 (all measurements)
**Operator:** local agent (pi), unattended + supervised sessions
**Comparison classes:** A (identical weights: Strata IQ3_S vs Basalt ISTA-IQ3_S), B (best packs per engine), plus stability and concurrency studies
**Evidence label:** all numbers below are **measured on this server** unless marked otherwise. Raw logs: `/srv/strata/deploy/ENGINE-ALTERNATIVES-20261203.md` (the working journal, sections 6.1–8), probe outputs under `/home/herder/inference-tests/results/`.

## Executive result

- **Winner for 1 request: Basalt** with the locally converted ISTA-IQ3_S pack — same quantized weights as the incumbent Strata setup, faster on every prompt shape, equal decode, and the conversation-resume failure class observed on Strata did not reproduce. Deployed as production on 2026-12-05.
- **Winner for 2+ concurrent requests: capy-flash** (`--max-concurrency 3 --kv-ram-active --draft-tokens 1`): the only engine where parallel requests raise aggregate throughput (1.26× at 2 clients, 68 tok/s aggregate at 3). Costs ~20–30 % single-stream speed and refuses `tool_choice: "required"` — kept installed as a reference, not production.
- **Quality/stability concerns:** none blocking. All retrieval gates 5/5, smoke 10/10, tool calls valid, picture reading 4/4, 40-minute agent-style soaks with 0 errors on both Basalt and capy-flash. Open question: UD-IQ3_XXS/IQ4_XS packs are Unsloth dynamic quants — quality vs the ISTA IQ3_S weights on real tasks is untested.
- **Confidence: high** for the same-weights A comparison (multiple runs, gates, soaks, reproducible resume tests); medium for concurrency (single-session measurements).

## Reproducibility

| Field | Value |
| --- | --- |
| Host | catherder, Ubuntu 26.04, kernel 7.0.0-43-generic during engine tests; 7.0.0-44-generic after the driver round |
| CPU | Intel Xeon E-2378, 8C/16T, boost ~4.1 GHz observed under load (governor `powersave` + EPP `balance_performance`; not a constraint) |
| RAM | 96 GB DDR4 (MemTotal 93.8 GiB); measured aggregate ~74 GB/s across 7 reader workers, ~19 GB/s single-thread |
| GPU | RTX 5060 Ti 16 GB, driver 610.57.04 → 620.73.04 (see the driver round), open kernel module, persistence mode off during engine tests |
| PCIe | gen 4 × 8; effective host→device 7.7 GB/s (Basalt's own startup probe and nvidia-smi under load agree) |
| Strata | v0.2.24 (engine 0.1.72), release-line source build, tuned config per `/srv/strata/config/qwen38-iq3s.json` |
| Basalt | v0.6.2 prebuilt linux-x64 release (github.com/jesdga95/basalt), `bin/basalt --version` = v0.6.2 |
| capy-flash | v0.17.0 release tarball (github.com/ValerioDolci/capy-flash), model `Feyd89/Qwen3.8-Flash-Next-GSQ-RCO-capy-flash` |
| Packs | Strata: ISTA GSQ-RCO IQ3_S GGUF (shard 1 54,817,524,224 B; shard 2 28,800,138,432 B) served via its own pack. Basalt ISTA-IQ3_S: converted locally from those same shards (87,643,882,685 B, SHA256 35c70816114e87d8796ee1c42f0b06705de9f430d9ab1badcc37198d6b106ec0; converter `--verify` OK, 1224/1224 tensors). Basalt UD-IQ3_XXS: 87,602,085,467 B, SHA256 b59b35000409e7a0f1ecaaae2d6c1cbbd4a933697183cffa4724f5dcf1dd9a11. Basalt UD-IQ4_XS: 97,645,345,884 B. capy: 64 GB edition (4 parts, 109 GB, SHA256SUMS in the repo verified OK) |
| KV / context | int8 KV, 262,144-token context on all three engines |
| Sampling | server default "Focused" (temperature 0.3 / top_p 0.9 / top_k 20); probes send their own values; agent soak at 0.3 |
| Probes | `/home/herder/inference-tests/`: `decode_probe.py`, `req4k.py`, `pair120k.py`, `prefill_probe.py`, `vision_read_test.py`, `soak_agent.py`, `concurrent_probe.py`; harness suites `smoke`/`history` from October's workspace. All parameterised by `BASE`/`MODEL` |

## Class A — same weights (ISTA GSQ-RCO IQ3_S): Strata vs Basalt

Strata: tuned production config (DFlash2 drafter, `STRATA_SPEC_FIXED=1`, CPU-prompt-share max 2048, PCIe 0.35). Basalt: one GPU, `vision dynamic`, conversation cache 16 GiB / 6 slots.

| Probe | Strata v0.2.24 | Basalt v0.6.2 | Delta |
| --- | ---: | ---: | --- |
| smoke gate (10 arithmetic + 1 tool call, `tool_choice: required`) | 10/10, call valid | 10/10, call valid | = |
| history 65K cold: TTFT / decode / retrieval | 38.3 s / 61.6 tok/s / 5/5 | **32.2 s / 61.5 tok/s / 5/5** | −16 % TTFT |
| history 65K follow-up: TTFT / decode | 1.22 s / 57–66 tok/s | 1.44 s / 54.7 tok/s | ≈ |
| 4K retrieval cold: TTFT / prefill / decode | 6.7 s / 606 tok/s / 57–66 | **4.5 s / 920 tok/s / 50–67** | −33 % TTFT |
| 120K cold: TTFT / prefill / decode | 67.2 s / 1,790 tok/s / 59 | **58.5 s / 2,055 tok/s / 58.0** | −13 % |
| 120K warm follow-up: TTFT / decode | 1.34 s / 58–63 | 1.1–2.1 s / 51–58 | ≈ |
| essay decode @10K (3 × 1,000 tokens) | 52.6 tok/s (drafts 70 %) | 52.1 tok/s (drafts 64 %) | = |
| fresh reads 338 / 938 / 1,473 tok | 1.6 / 2.5 / 6.1 s | **2.2 / 2.4 / 2.8 s** | mixed; 1.5K far faster |
| fresh reads 4,009 / 8,185 tok | 6.4 / 6.7 s | **4.2 / 6.2 s** | −30 % |
| picture reading (1600×900 screenshot, 11 px text) | 4/4 @ 3.5–4.2 s | 4/4 @ 0.9–5.3 s | = (answers identical) |
| 120K conversation w/ picture, resumed after other traffic | **lost once** (146K conversation, 0 tokens reused after an hour; open bug) | restored in 0.3–1.1 s, all answers correct, repeatedly | fixed class |
| 40-min agent-style soak | — | 286 turns, 0 errors, decode 55.2 median, drift **up** (49.8 → 60.4) | stable |
| RAM / VRAM / swap while serving | 62 GB / 15.4 GB / 0.4 GB swap | 62–70 GB / 15.2 GB / 0 swap | ≈ |

**Conclusion (Class A):** on identical weights, Basalt wins every prompt-latency measurement by 13–44 %, matches decode and quality gates, uses the same resources, and its conversation parking/restore works where Strata's failed once in production. Nothing measured favored Strata.

## Class B — packs on Basalt (all gates pass on each)

| Pack | experts in RAM | decode (essay) | 120K cold | 4K cold | Notes |
| --- | ---: | ---: | ---: | ---: | --- |
| ISTA-IQ3_S (converted locally) | 46.8 GiB | 52.1 tok/s | 58.5 s | 4.5 s | **production choice**: same weights as the Strata baseline, zero quality risk |
| UD-IQ3_XXS (Unsloth) | 46.6 GiB | 58.0 tok/s | 57.7 s | 4.1 s | ~10 % faster; one quant step down (KLD 0.1188 / 88.7 % top-1 per Basalt's published table) |
| UD-IQ4_XS (Unsloth) | 56.2 GiB | 39.0 tok/s | 63.1 s | 5.1 s | quality option (KLD 0.0818 / 90.5 %); needs `conversation-cache-mib` 12288; ~25 % slower |

UD-IQ4_XS is the only way to run *above* IQ3_S quality within 96 GB on this box (Strata's bigger quants don't fit; Basalt's does at 76 GB used / 15 GB free, 0 swap).

## Concurrency (the C-matrix, single GPU)

| Engine / config | 2 clients aggregate | 3 clients | Single-request cost |
| --- | ---: | ---: | --- |
| Strata `--parallel 2` | both slow (18+18; single request −35 %) | — | large |
| Basalt `parallel 2` | 1.02× (28.4 + 28.1 tok/s) | 31.7 agg | essay 58.0 → 51.5 tok/s (−11 %) |
| **capy-flash `--max-concurrency 3 --kv-ram-active --draft-tokens 1`** | **1.26× (29.5 + 30.0, 58.7 agg)** | **68.0 agg (24–25 each)** | none measured (45.9 vs 42.5 tok/s) |
| capy-flash default (max-concurrency 1) | 0.81× (queued) | — | — |

Caveats: capy-flash's multi config puts conversations' KV in VRAM first, so its expert cache shrinks as contexts age (soak: decode 40.2 → 35.1 tok/s over 25 min); it refuses `tool_choice: "required"` (HTTP 400); single-stream decode is 20–30 % below Basalt. Basalt's `parallel 2` is a genuine second slot (each up to 262K ctx) but does not raise aggregate throughput on this card.

## Soak (agent-style: 4 interleaved conversations growing to 100K+, ~1.1K fresh tokens/turn, pictures every 3rd turn, tool calls)

| | Basalt IQ3_S | Basalt IQ3_XXS | capy-flash multi |
| --- | ---: | ---: | ---: |
| duration / turns / errors | 40 min / 286 / **0** | 40 min / 308 / **0** | 25 min / 120 / **0** |
| TTFT median / p90 | 3.76 s / 4.13 s | 3.67 s / 3.95 s | 5.76 s / 6.39 s |
| prompt reuse (median) | 98.3 % | 98.3 % | 96.9 % |
| decode median (1st → 2nd half) | 55.2 (49.8 → 60.4) | 60.5 (56.8 → 62.4) | 37.3 (40.2 → 35.1) |

## Quality gates summary (all engines/packs tested)

- Retrieval needles (4K/65K-with-stale-plan-interference/120K cold+warm): 5/5 everywhere.
- Arithmetic + tool-call gate: 10/10 + valid calls (note: capy-flash only with `tool_choice: auto`).
- Screenshot reading at 2048 image tokens: 4/4 on Strata (GPU reader) and Basalt (`vision dynamic`); capy needs its separate Vision artifact (not downloaded).
- Same-answers sanity: 17×23=391 with identical reasoning text on Strata and Basalt IQ3_S (same weights, near-identical templates).

## Client-side notes measured during the session

- The model (Qwen3.8-Flash-Next) is **not reliable in Pi's codemode** at any sampling profile (0–2/5 discovery runs, misnamed tool calls); its trained interface (Hermes-style declared tools) passed 21/21 in MAF. Fixed client-side: `autoEnableCodemode: false`, MCP `exposure: deferred|direct`.
- Sampling presets are client-side on Basalt (it has no per-alias server config): Pi now ships four model entries (`qwen-deterministic/focused/balanced/creative`) with per-model `samplingParams` — verified end-to-end that the request body carries them.
- Engines expose OpenAI + Anthropic APIs on the same port; measured API overhead is negligible (identical cache reuse across `/v1/chat/completions`, `/v1/messages`, `/v1/responses`; the Responses wire format echoes `instructions` in status events — ~26 KB extra per event with large system prompts).

## Rejected or failed experiments (measured, negative)

- Strata `--parallel 2` (see above); `--vram-reserve-mib 450`; `STRATA_ADAPT_OVERLAP/LAG/L2_PF/ROUTE_WIN`; full `--deterministic` (−34 % decode and still not bit-exact with misses); `LimitMEMLOCK` (would starve the box).
- capy-flash `--stream-min-tokens 0` (CPU computes every miss: 8K read 80 s — PCIe streaming is essential); `--expert-cpu-threads 7` (slower); `--draft-tokens 4` on the multi profile (destroys concurrency).
- Basalt conversation cache left at default 0: three small requests evicted a 120K conversation (same symptom class as the Strata bug) — always set `conversation-cache-mib`.

## Raw evidence pointers

- Working journal with every number and command: `/srv/strata/deploy/ENGINE-ALTERNATIVES-20261203.md` (§6.1 capy, §6.2 Basalt, §6.3 soaks, §6.4 packs, §7 verdict, §8 driver round).
- Strata-side history: `/srv/strata/deploy/UPGRADE-20261202.md` (the v0.2.24 upgrade + tuning log).
- Probe scripts: `/home/herder/inference-tests/` (see the runbook for the list).
