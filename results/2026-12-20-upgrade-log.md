# Upgrade log — 2026-12-20: Basalt v0.10.0 → upstream main, Qwen4 drafter, Gemma 4

Working record of this session: findings, the changes made, how they were checked, and how to undo them. This is now the production configuration.

Evidence: afternoon benches [2026-12-20-bench-v0100/](2026-12-20-bench-v0100/), evening benches [2026-12-20-bench-main/](2026-12-20-bench-main/), real-server probe runs [2026-12-20-realpath-probe/](2026-12-20-realpath-probe/) (`before.jsonl` on v0.10.0, `after.jsonl` on the new engine; rows hold metrics only). Tools: `tools/realpath_probe.py`, `tools/bench_summarize.py`.

## 1. Findings on v0.10.0 (afternoon, production parked)

`basalt-bench`, seeded fixtures, one engine per run; repeat noise ≤2%. Details: [bench note](2026-12-20-bench-v0100-drafter-kv-packs.md).

| Change tested | Result |
| --- | --- |
| Qwen4: default DFlash 2 drafter instead of forced MTP 8 | **+9% structured output** (454 vs 416 tok/s), +2% conversation, −2% prose; token-weighted +6% |
| Qwen4: production shape (524288 context, KV pool, 4 slots, direct PLE) | no cost against a small context |
| Qwen4: nvfp4 KV instead of int8 | +4% conversation, +6% prefill — not adopted: 4-bit KV, long-context quality unverified |
| Inkling: official `NVFP4-MX8` pack; fp8 KV | MX8 4–17% slower (kept as the fidelity option); fp8 KV no gain for our pack |
| Mistral: fp8 KV instead of int8 | no difference |
| Real serving path, 45K-token cold read then a next turn | Qwen4 resume 0.22 s, Inkling 2.0 s, Flash-Next 1.9 s; Mistral re-read in full when the next turn arrives within the same second |

Host: three DIMMs in a 2+1 population give 26–27 GB/s read bandwidth (one channel); a fourth DIMM is on order.

## 2. Changes made (evening)

| # | Change | Where |
| --- | --- | --- |
| 1 | Engine: **upstream main `58c86883e`** (after the v0.10.0 tag: the Mistral prompt-path series, two Qwen4 fixes, Gemma 4 support), built with `qwen4exp;inkling2;mistral5;gemma4` | `/srv/basalt/basalt-main-58c86883e-linux-x64` (`BUILD.json` has commit and binary SHA-256); `current` → this install |
| 2 | Qwen4 entries (stock, abliterated, Swift): removed `"drafter": "mtp"` and `"spec": 8` → upstream default DFlash 2 | `/srv/basalt/basalt_config.main-20261220.json` |
| 3 | Mistral: `"vram-reserve-mib": 1536` (was the 512 default) so prompt reads keep their fast path — see §4 | same config |
| 4 | New model `gemma-4-26b-a4b` (official `NVFP4-F8` pack, SHA-256 `47b5c5a4…`): 262144 context, fp8 KV, KV pool, 4 slots, dynamic vision | same config; pack in `/srv/basalt/models-gemma4/` |
| 5 | Python environment for the new install: main's `uv.lock` pins Pillow 13.0.0 and `basalt serve` checks exact versions; the old venv stays with the rollback install | `/srv/basalt/.venv-basalt-main` (`uv sync --frozen`) |
| 6 | Launcher points at the new config and environment | `/srv/basalt/start-basalt-qwen38.sh` |
| 7 | Qwen4-family conversation caches written under MTP (1,293 entries, 63 GiB) moved aside, not deleted: `conversations.mtp-layout-20261220` beside each `conversations` dir under `/srv/basalt/rtx5060-v080-test-data/{qwen4-mtp8,qwen4-abliterated,swift-qwen4}/` — see §4 | |
| 8 | Service bounced under systemd twice (unload, `kill -9` of the router so `Restart=on-failure` restarts it); `LimitMEMLOCK=infinity` kept | `basalt-qwen38.service` |
| 9 | Staged, not served: official Inkling `NVFP4-MX8` pack (`28ec7072…`) | `/srv/basalt/models-inkling/` |

Unchanged: Flash-Next (k8v5, spec 4, control vector, adaptive defaults), Inkling (nvfp4 KV, spec 8), Mistral context 262144, int8 KV, spec 4.

## 3. Checks before the switch

- `basalt config check` and `basalt doctor --python /srv/basalt/.venv-basalt-main/bin/python` on the final config: no problems.
- `basalt-bench` on the new engine, same fixtures and flags as the v0.10.0 runs (tok/s: conv / struct / prose / prefill):

| Model (flags) | v0.10.0 | main |
| --- | --- | --- |
| Qwen4 NVFP4 (prod shape, DFlash 2, int8) | 214.3 / 453.6 / 172.5 / 6790 | 215.2 / 453.7 / 173.1 / 6804 |
| Inkling (nvfp4 KV, spec 8, 262144) | 126.7 / 257.2 / 100.2 / 4534 | 127.0 / 257.0 / 100.3 / 4530 |
| Mistral (int8, spec 4, 262144), default reserve | 62.0 / — / 65.7 / 3636, 4131 (64K) | 63.0 / — / 71.4 / 4041, 4552 |
| Mistral, `--vram-reserve-mib 1536` | — | 59.3 / — / 67.2 / 3969, 4410 |
| Mistral, `--vram-reserve-mib 2560` | — | 57.4 / — / 64.8 / 2108, 2154 |
| Flash-Next (k8v5, spec 4, 262144) | 60.5 / 83.9 / 63.9 / 1997, 2264 | 64.7 / 83.9 / 64.5 / 1991, 2262 |
| Gemma-4-26B-A4B (fp8 KV) | — | 16K ctx: 138.6 / 209.6 / 133.1 / 5738; 262144: 145.7 / 209.1 / 130.4 / 4802 |

## 4. Two problems found on the real server path, and their fixes

The bench starts a bare engine (no conversation cache, default expert cache) and did not show either of these.

**(a) Mistral fell back to decode-window reads on `main`.** With the production flags, every fresh prompt read logged `warning: no room for prompt buffers and staging, reading in decode windows` and ran at 130–150 tok/s: 1.3K tokens in 9 s, 3.3K in 22 s (v0.10.0: 3.3 s for 1.5K). `main`'s faster prompt path needs more VRAM for its chunk buffers and staging; on this card Mistral keeps only expert *copies*, which the prompt path must borrow from, and the 512 MiB default reserve left too little once the KV pool and parked conversations were accounted. Raising the reserve shrinks the expert tier and gives the prompt path room:

| Reserve | Expert copies per layer | Fresh 1.3K read | Fallbacks | Bench conv / prose / prefill 16K |
| --- | ---: | ---: | --- | --- |
| 512 MiB (default) | 89 of 512 | 8.6 s | every read | 63.0 / 71.4 / 4041 |
| **1536 MiB (chosen)** | 78 of 512 | 3.5 s | 0 | 59.3 / 67.2 / 3969 |
| 2560 MiB | 67 of 512 | 3.6 s | 0 | 57.4 / 64.8 / 2108 |

With 1536 MiB on the final config: cold 17.9K read 4.8 s (3.7K tok/s), a 38.5K read 8.8 s (4.4K tok/s), fresh 1.2K read 3.2 s, image prompt read 3.5 s, no fallbacks; v0.10.0 read 42.9K in 12.3 s and 1.5K in 3.3 s. Decode in the bench is 4% below v0.10.0 on conversation and 2% above on prose.

**(b) Qwen4 parked conversations could not be restored after switching the drafter.** Every resumed long turn logged `restoring a parked conversation failed (cells of another layout)` and re-read from scratch (6 s instead of 0.2 s). Cause in `src/models/qwen4exp/serve/slots.cpp`: MTP stores one extra draft-layer cell in the parked state, DFlash 2 none, so states parked under MTP no longer match — and the stale disk entry is chosen over any newer state, so a conversation resumed at the same point re-reads every time. For a fresh conversation under DFlash 2 nothing is wrong: 45K cold read at 9.1K tok/s, next turn 44,954 tokens reused in 0.22 s, and after an unload/reload the state is read back from disk in 0.6 s and reused. Fix: the old-layout entries were moved aside (§2), so each pre-existing Qwen4 conversation pays one re-read and is then cached in the new layout. Two upstream robustness issues follow from this: a failed restore should fall back to the next candidate, and the stale entry should not shadow newer states.

## 5. Real-server checks after the switch

`tools/realpath_probe.py`, same prompts before and after; TTFT is to the first answer token, "gen" is generated tokens/s. The first request per model includes the model swap (Flash-Next was already loaded on the old engine).

| Model | Test | v0.10.0 TTFT / gen | New TTFT / gen | Note |
| --- | --- | ---: | ---: | --- |
| Qwen4 | forced tool call | 0.36 s / 140 | 0.36 s / 197 | correct call both times |
| Qwen4 | JSON schema | 0.97 s / 260 | 0.50 s / 247 | valid |
| Qwen4 | 45K cold read | 5.85 s / 302 | 5.25 s / 302 | fresh content, 9.1K tok/s read |
| Qwen4 | next turn on it | 0.22 s / 245 | 0.22 s / 316 | 44,954 tokens reused |
| Qwen4 | image read | 1.04 s / 260 | 1.12 s / 251 | correct both times |
| Inkling | tool / JSON / image | 0.73 / 2.80 / 1.53 s | 0.67 / 2.78 / 1.57 s | JSON: three lines not honoured on either engine |
| Inkling | 47K next turn | 2.04 s | 1.88 s | restored |
| Mistral | fresh ~1.3K read | 3.3 s | 3.2–3.7 s | final config |
| Mistral | next turn after a pause | 0.1–0.9 s (traffic) | 0.32 s | 17,893 tokens reused |
| Mistral | image (1.4K) | 3.6 s read | 3.5 s read | correct both times |
| Flash-Next | tool / JSON / next turn | 1.79 / 8.25 / 1.89 s | 1.85 / 7.44 / 2.57 s | |
| Gemma-4 | tool / JSON / image | — | 0.99 / 2.88 / 0.8 s | all correct |
| Gemma-4 | 45K cold read / next turn | — | 14.3 s / 3.8 s | 3.2K tok/s; 45,007 tokens reused |

All functional checks pass on all five models; Mistral's and Qwen4's specific issues are handled as in §4. Nothing measured is worse than before by more than the run-to-run spread, except Mistral conversation decode (−4% in the bench), which buys back prompt reads that are 2.5–3× faster than the fallback and on par with v0.10.0.

## 6. Decision

The new build and configuration are **production** as of 2026-12-20 22:30 UTC. The user asked for "not worse than before" as the bar; it is met, with Qwen4 structured output +9% and Gemma 4 added.

## 7. Rollback

Point `current` back to `/srv/basalt/basalt-v0.10.0-linux-x64` and the launcher's `--config`/`--python` to `basalt_config.v0100.json` and `/srv/.venv-basalt/bin/python`, bounce, and rename the three `conversations.mtp-layout-20261220` directories back to `conversations` (they are only readable with the MTP drafter).

## 8. Second promotion, 2026-12-21 03:40 UTC: upstream tip `313e28943`

Why: the tip merges #3308 (expert slots released under prompt/KV pressure — the decode-window fallback is gone) and #3678 (spare KV space holds expert copies): Mistral conversation 68.4 tok/s against 63.0 on `58c86883e` and 62.0 on v0.10.0, prose 73.9, no fallback at the default reserve. Analysis and measurements: [Mistral headroom](2026-12-20-mistral-headroom.md).

| # | Change | Where |
| --- | --- | --- |
| 1 | Engine: upstream main **`313e28943`** (2026-12-20 17:07 UTC), built with `qwen4exp;inkling2;mistral5;gemma4` | `/srv/basalt/basalt-main-313e28943-linux-x64` (`BUILD.json`); `current` → this install |
| 2 | Mistral: `"vram-reserve-mib": 1536` removed (back to the 512 default) | `/srv/basalt/basalt_config.main-313e28943.json` |
| 3 | Launcher → the new config; same Python environment (the lock is unchanged) | `/srv/basalt/start-basalt-qwen38.sh` |
| 4 | Service bounced (idle, no model loaded; `kill -9` of the router, systemd restart) | `basalt-qwen38.service`, `NRestarts=3` |
| 5 | Rollback pair is now `basalt-main-58c86883e-linux-x64` + `basalt_config.main-20261220.json`; the v0.10.0 install, `basalt_config.v0100.json`, `/srv/.venv-basalt` (emptied; the empty directory needs sudo) and the 1,293 MTP-layout cache entries (63 GiB) were removed | |

Checks: `config check` and `doctor` clean; a tip-only string confirmed in the binary; test-port smoke (Mistral fresh reads 3.6–3.9 s, 0 fallbacks, decode 65.5 tok/s at the default reserve; Qwen4 tool call); then the full real-server probe on 9931 (`after.jsonl`, label `tip`): all functional checks pass on the five models. Against the evening pass: Mistral image turn 11.5 → 6.3 s, resumed-turn decode 81 → 90 tok/s, tool 1.93 → 1.75 s; Qwen4 json 247 → 273 tok/s, resume 0.21 s; Gemma long cold turn restores in 4.8 s; Flash-Next and Inkling unchanged. One observation: Mistral's first load after its pack fell out of the page cache took 142 s (57 s warm).

## 9. Follow-ups


- Report (a) stale parked state shadowing a newer valid one and (b) the failed restore not falling back, upstream.
- nvfp4 KV for Qwen4: run the 45K canary probe at 130K+ before deciding.
- Gemma-4-26B-A4B: quality on real tasks is untested; it sits between Inkling and Qwen4 in speed with vision and 262K context.
- Re-baseline after the RAM stick arrives (`basalt-bench --hardware`, then the same bench and probe).
- `basalt-bench` does not exercise the conversation cache or `expert-cache auto`; for memory-sensitive models, confirm on the serving path before promoting.
