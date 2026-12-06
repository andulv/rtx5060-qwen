# Deployment runbook — current production state (2026-12-06)

What runs where, how to operate it, and how to fall back. Companion to the [engine comparison results](results/2026-12-05-engine-comparison.md) and the [system tuning notes](13-system-and-driver-tuning.md).

## Box

| | |
| --- | --- |
| Host | catherder (also runs catherder .NET services, Keycloak, Caddy) |
| OS | Ubuntu 26.04, kernel 7.0.0-44-generic, `iommu=pt` on the kernel line |
| CPU | Xeon E-2378 (8C/16T), AVX-512 F/BW/VL/VNNI |
| RAM | 96 GB DDR4 (~74 GB/s aggregate measured) |
| GPU | RTX 5060 Ti 16 GB, driver 620.73.04 (open kernel module), persistence via `system-tweaks.sh --now` after reboots |
| Disk | 1.8 TB; ~200 GB free after all packs (see inventory) |
| Reverse proxy | Caddy: `llama.catherder.eu` → `localhost:9931` (TLS at the proxy) |

## Active: Basalt v0.7.0 (via the `current` symlink) — two-model router

- **Install:** `/srv/basalt/` — `current` → `basalt-v0.7.0-linux-x64/` (prebuilt release; upgrades = `ln -sfn /srv/basalt/basalt-vX.Y.Z-linux-x64 /srv/basalt/current` + restart; Python server needs `/srv/.venv-basalt`, rebuilt 2026-12-06).
- **Config:** `/srv/basalt/basalt_config.json` — a two-model router config (a request's `model` field picks; one engine loaded at a time; a swap ends the other engine, clients wait through it with keep-alives; conversations survive swaps via `conversation-cache-disk-mib: 32768`):
  - `qwen3.8-flash-next-iq3_s` — ISTA-IQ3_S pack (SHA256 35c70816…), `kv int8`, 262,144 ctx, `max-running 1`, `vision dynamic`, `fit-max-tokens`, **control vector on** (Huihui refusal-direction, layers 4–44, project/per-layer). **No sampling keys** (see [25](25-sampling-policy.md)).
  - `qwen4-35b-a3b-nvfp4` — NVFP4 pack (SHA256 bf3508be…), same engine settings, no cvec (none exists). **No sampling keys.**
  - **Sampling:** both models default to their pack metadata (verified: temperature 1.0 / top_p 0.95 / top_k 20 for both). See [25-sampling-policy.md](25-sampling-policy.md) for the preset history and why.
- **Engine (shared):** `resident-experts`, grammar on, conversation cache 16 GiB / 6 slots / ≥1,024 tokens + 32 GiB disk tier.
- **Service:** `basalt-qwen38.service` (systemd, `Conflicts=strata-qwen38.service`). `ExecStart=/srv/basalt/start-basalt-qwen38.sh` → `current`. Log: `journalctl -u basalt-qwen38`; per-model engine logs under `~/.cache/basalt/<hash>/engine.log` (two hashes now: a1369f… = Flash-Next pack, d166f… = Qwen4 pack).
- **Hand operations:** systemd restart is the primary path. Per-model test instances: `/srv/basalt/test-ctl.sh` (Flash-Next on 9932) and `/srv/basalt/qwen4-ctl.sh` (Qwen4 on 9932); the production engine can be parked without sudo (`POST /unload` on 9931, restored with `POST /load`).
- **Ops facts:** v0.7.0 binds in <1 s; Flash-Next loads in ~85–90 s, Qwen4 in ~44 s; a model swap costs the target model's load time (both don't fit RAM together, so RAM parking is off).
- **Packs on disk:** ISTA-IQ3_S 88 GB, UD-IQ3_XXS 88 GB, UD-IQ4_XS 98 GB (Basalt); Qwen4-35B-A3B-NVFP4 34 GB (`/srv/basalt/models-qwen4/`); capy 64 GB edition ~110 GB.

## Concurrent requests and context capacity: current state

Both production model entries currently use `max-running=1`, `max-context=262144`, `kv=int8` and the shared KV pool. The configured 16 GiB / six-slot conversation cache holds **parked histories**, not six simultaneous running requests.

**Flash-Next v0.7.0 tested:** `max-running=3` with 2 active requests **56.8 tok/s aggregate** and 3 active **62.3 tok/s aggregate**, without aggregate collapse in short synthetic essays. **Long 100–200K multi-agent contexts and >3 active requests are not locally tested.**

**Qwen4:** no local concurrency matrix yet. Upstream Basalt supports **1,048,576 native context**, but current config remains **262,144**. Test 524288 and 1048576 **at one active request first**; do not assume 1M works well on 96 GB RAM. Flash-Next stays at native 262K pending a separate YaRN experiment. See [27](27-concurrency-and-context-capacity.md) for memory behavior, staged tests, and stop criteria.

## Inactive: Strata v0.2.24 (fallback)

- **Install:** `/srv/strata/` — git checkout at tag `v0.2.24` (source tree; binaries in `terminal/engine/`). `deploy/srv.sh start|stop|status` runs it by hand; systemd unit `strata-qwen38.service` (disabled during the Basalt trial; `Conflicts` handles the mutual exclusion if both enabled).
- **Config:** `/srv/strata/config/qwen38-iq3s.json` — IQ3_S, DFlash2 drafter, `STRATA_SPEC_FIXED=1`, CPU-prompt-share auto/max-2048, `--pcie-frac 0.35`, vision GPU reader at 2048 image tokens, 16 GiB conversation cache, plus a **local patch**: `alias_sampling` (server-side sampling presets as model names) + the Focused default and four aliases — this is a modification to `terminal/serve/server.py` (diff saved at `/srv/strata/logs/alias-sampling-feature-20261203.diff`; must be re-applied after any `git pull`, tests in `serve/test_alias_sampling.py`).
- **Data:** model shards, packs, MTP, profiles under `/srv/strata/Strata-data/` and `/srv/strata/terminal/data/`.
- **Rollback:** `sudo systemctl disable --now basalt-qwen38 && sudo systemctl enable --now strata-qwen38` (same port, same model id, same Caddy route — clients unchanged). Strata restart takes ~85–95 s.
- **Known Strata-specific issues** (why Basalt won): slower on every prompt shape with identical weights; the 146K picture conversation lost after an hour of idle (0 tokens reused; no error line) did not reproduce on Basalt in repeated tests; `--parallel 2` costs every request ~35–40 %.

## Reference install: capy-flash v0.17.0 (not production)

- `/home/herder/capy-flash/` (release + `flash-next-64gb` model, 109 GB, SHA256SUMS verified; hand-runner `capy-ctl.sh`). Historically the only engine with a measured aggregate concurrency gain under Basalt v0.6.2; **Basalt v0.7.0 now also improves at c=3 in the synthetic tests** (`--max-concurrency 3 --kv-ram-active --draft-tokens 1`: 1.26× aggregate at 2 clients, 68 tok/s at 3) at a 20–30 % single-stream cost and with `tool_choice: "required"` refused. Run it on a different port if ever needed (RAM: only one engine at a time).

## Tooling (probes and gates)

`/home/herder/inference-tests/` (from the October llama.cpp evaluation workspace, extended):
- `engine_gates.sh <label> [pid]` — full gate set against any `BASE`/`MODEL`: health, smoke (10 arithmetic + tool call), history 65K with stale-plan interference, 4K retrieval, 120K cold+warm pair, decode probe, fresh-prompt curve, picture reading.
- `decode_probe.py` (10K ctx, 3 × 1000-token essays), `prefill_probe.py` (fresh reads 338 B–8K), `pair120k.py`, `req4k.py`, `vision_read_test.py` (1600×900 screenshot with 11 px text, 4 questions), `soak_agent.py <minutes> <label>` (agent-style multi-conversation soak), `concurrent_probe.py` (2–3 parallel essays).
- All take `BASE` (default Strata's 9931) and `MODEL` from the environment. Python: `/srv/strata/.venv/bin/python` (has Pillow).

## Disk inventory (approx)

| Path | Size | What |
| --- | ---: | --- |
| `/srv/basalt/models/` | 88 + 88 + 98 GB | ISTA-IQ3_S (production), UD-IQ3_XXS, UD-IQ4_XS packs |
| `/home/herder/capy-flash/` | ~110 GB | capy-flash release + 64 GB edition model |
| `/srv/strata/Strata-data/` | ~85 GB | Strata GGUF shards + pack + MTP |
| `/srv/strata/upgrade-backup-*`, `relocation-backup-*` | ~5 GB | rollback snapshots |
| Free | ~200 GB | |

## Maintenance checklist

- After any reboot: `sudo /home/herder/system-tweaks.sh --now` (persistence mode; swappiness sticks via `/etc/sysctl.d/99-llm.conf`), then `--verify` (driver 620.73.04, IOMMU `identity`).
- After any driver upgrade: reboot immediately — the mixed userspace/kernel-module state degrades the engine severely (measured 35 vs 60 tok/s) and breaks NVML.
- Basalt version pinning: the release is a moving target; record the version + pack SHA in any future benchmark. Current: v0.7.0, both model packs as above.
- Watch `/health` during engine loads (progress percent) and `journalctl -u basalt-qwen38` for restarts.
- The engine answer sanity check: "What is 17 times 23?" at temperature 0 → `391` (identical across Strata and Basalt on the same weights).
