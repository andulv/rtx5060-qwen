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

## Active: Basalt v0.7.0 (via the `current` symlink), ISTA-IQ3_S pack

- **Install:** `/srv/basalt/` — `current` → `basalt-v0.7.0-linux-x64/` (prebuilt release; upgrades = `ln -sfn /srv/basalt/basalt-vX.Y.Z-linux-x64 /srv/basalt/current` + restart; Python server needs `/srv/.venv-basalt`, rebuilt 2026-12-06).
- **Pack:** `/srv/basalt/models/Qwen3.8-FN-ISTA-IQ3_S.basalt` (87,643,882,685 B; SHA256 `35c70816114e87d8796ee1c42f0b06705de9f430d9ab1badcc37198d6b106ec0`). Experts: ISTA-DASLab GSQ-RCO IQ3_S, converted locally from Strata's own GGUF shards, `--verify` OK (1224/1224 tensors).
- **Config:** `/srv/basalt/basalt_config.json` — one GPU, `alias qwen3.8-flash-next-iq3_s` (drop-in model name), `kv int8`, 262,144 ctx, `max-running 1` (v0.7.0 continuous batching limited to one request — best single-agent latency; set 3 for heavy multi-agent periods), server sampling default 0.3/0.9/0.20 (Focused), `vision dynamic`, grammar-enforced tool calls on, conversation cache 16 GiB / 6 slots / ≥1,024-token conversations, **control vector on** (Huihui refusal-direction, layers 4–44, project/per-layer), port 9931, `allowed-host llama.catherder.eu`.
- **Service:** `basalt-qwen38.service` (systemd, `Conflicts=strata-qwen38.service` so starting one stops the other). `ExecStart=/srv/basalt/start-basalt-qwen38.sh` (foreground exec, sets `LD_LIBRARY_PATH`, uses `/srv/.venv-basalt/bin/python`). Log: `journalctl -u basalt-qwen38`; the engine's own log: `~/.cache/basalt/<model-hash>/engine.log`.
- **Hand operations:** systemd (`systemctl restart basalt-qwen38`) is the primary path. A side test instance on port 9932: `/srv/basalt/test-ctl.sh start|stop|status` with `basalt_config.test.json`; the production engine can be parked without sudo (`POST /unload` on 9931, restored with `POST /load`).
- **Ops facts:** v0.7.0 binds in <1 s, model loads in ~55–90 s (`/health` reports `loading: true, percent: N` meanwhile); ~62–70 GB RAM, 15.2 GB VRAM, 0 swap; `systemctl stop` takes up to ~60 s (TimeoutStopSec; graceful TERM can be slow — the unit's control-group kill covers it).
- **Packs on disk (switch by editing the config's `model` path):** UD-IQ3_XXS (87.6 GB, ~10 % faster, one quant step down; SHA256 b59b3500…) and UD-IQ4_XS (97.6 GB, quality-up option, needs `conversation-cache-mib: 12288`).

### Client wiring

- **Anything OpenAI/Anthropic-compatible:** base URL `http://127.0.0.1:9931` (or `https://llama.catherder.eu`), model `qwen3.8-flash-next-iq3_s`. `tool_choice: "required"` is accepted (grammar-enforced).
- **Pi:** provider `llama.cpp`; `~/.pi/agent/models.json` defines four preset models — `qwen-deterministic` (0.1/0.7/10), `qwen-focused` (0.3/0.9/20), `qwen-balanced` (0.5/0.95/40), `qwen-creative` (0.7/0.98/64) — each with per-model `samplingParams` (verified: the values are sent in the request body; request fields always win server-side). Codemode is off for this model (`autoEnableCodemode: false`, MCP `exposure: deferred` — the model is unreliable in codemode at any sampling profile).
- **Sampling presets are client-side.** Basalt has no server-side per-alias config (its multi-entry config loads one engine per entry). Requests that send no sampling get the server default (Focused).

## Inactive: Strata v0.2.24 (fallback)

- **Install:** `/srv/strata/` — git checkout at tag `v0.2.24` (source tree; binaries in `terminal/engine/`). `deploy/srv.sh start|stop|status` runs it by hand; systemd unit `strata-qwen38.service` (disabled during the Basalt trial; `Conflicts` handles the mutual exclusion if both enabled).
- **Config:** `/srv/strata/config/qwen38-iq3s.json` — IQ3_S, DFlash2 drafter, `STRATA_SPEC_FIXED=1`, CPU-prompt-share auto/max-2048, `--pcie-frac 0.35`, vision GPU reader at 2048 image tokens, 16 GiB conversation cache, plus a **local patch**: `alias_sampling` (server-side sampling presets as model names) + the Focused default and four aliases — this is a modification to `terminal/serve/server.py` (diff saved at `/srv/strata/logs/alias-sampling-feature-20261203.diff`; must be re-applied after any `git pull`, tests in `serve/test_alias_sampling.py`).
- **Data:** model shards, packs, MTP, profiles under `/srv/strata/Strata-data/` and `/srv/strata/terminal/data/`.
- **Rollback:** `sudo systemctl disable --now basalt-qwen38 && sudo systemctl enable --now strata-qwen38` (same port, same model id, same Caddy route — clients unchanged). Strata restart takes ~85–95 s.
- **Known Strata-specific issues** (why Basalt won): slower on every prompt shape with identical weights; the 146K picture conversation lost after an hour of idle (0 tokens reused; no error line) did not reproduce on Basalt in repeated tests; `--parallel 2` costs every request ~35–40 %.

## Reference install: capy-flash v0.17.0 (not production)

- `/home/herder/capy-flash/` (release + `flash-next-64gb` model, 109 GB, SHA256SUMS verified; hand-runner `capy-ctl.sh`). The only engine with working parallel requests on this card (`--max-concurrency 3 --kv-ram-active --draft-tokens 1`: 1.26× aggregate at 2 clients, 68 tok/s at 3) at a 20–30 % single-stream cost and with `tool_choice: "required"` refused. Run it on a different port if ever needed (RAM: only one engine at a time).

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
- Basalt version pinning: the release is a moving target; record the version + pack SHA in any future benchmark. Current: v0.6.2, ISTA-IQ3_S pack as above.
- Watch `/health` during engine loads (progress percent) and `journalctl -u basalt-qwen38` for restarts.
- The engine answer sanity check: "What is 17 times 23?" at temperature 0 → `391` (identical across Strata and Basalt on the same weights).
