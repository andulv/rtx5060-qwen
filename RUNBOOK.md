# Operate and experiment

Recorded Dec 21, 2026, after the second upgrade. Versions and paths are in [SYSTEM.md](SYSTEM.md). Verify the live state before acting.

## Production service

- Unit `basalt-qwen38.service` → `/srv/basalt/start-basalt-qwen38.sh` → `cd /srv/basalt/current && ./bin/basalt serve --api-key-file /etc/basalt/key --config /srv/basalt/basalt_config.main-313e28943.json --python /srv/basalt/.venv-basalt-main/bin/python`. The unit sets `LimitMEMLOCK=infinity` (page-locked parked conversations need it).
- Port 9931 on localhost, behind Caddy (`llama.catherder.eu`, `ollama.catherder.eu`). `/health` needs no key; `/v1/status`, `/metrics`, `/unload`, `/load` do: `-H "Authorization: Bearer $(cat /etc/basalt/key)" -H "Content-Type: application/json" -d '{}'`.
- One model is loaded at a time. A request for another alias swaps: Flash-Next ~85 s, Mistral ~57 s, Qwen4 ~43 s, Gemma ~38 s, Inkling ~21 s. Conversation caches survive swaps.
- Logs: `journalctl -u basalt-qwen38`, `/srv/basalt/logs/`, per-model `~/.cache/basalt/<hash>/engine.log`. After any engine, drafter or KV change, grep the engine log for `restoring a parked conversation failed` and `reading in decode windows`.
- Host tuning: `iommu=pt` is on the kernel command line; `vm.swappiness=10` is persistent in `/etc/sysctl.d/99-llm.conf` (written by `system-tweaks.sh --now`, first done Dec 21 — the Dec 8 reboot had run with the default 60 until then). The per-GPU persistence flag is not persistent, but `nvidia-persistenced` starts with the driver at boot; `--now` then `--verify` after a reboot is a check, not a requirement. Reboot after driver upgrades.

**Restart without sudo** (when only the `herder` user is available): confirm the server is idle, `POST /unload` (flushes conversations), then `kill -9` the router's MainPID; systemd's `Restart=on-failure` starts it again within ~15 s with whatever `current` and the launcher point to. Validate the new build on the test port first — five failed starts within 300 s lock the unit until `systemctl reset-failed`.

## Quick experiment

1. Confirm production is idle, then park the loaded model: `POST /unload` on 9931. Both engines share one GPU.
2. Start the test engine on port 9932 with the engine `current` points to, or another install:
   ```bash
   ENGINE_DIR=/srv/basalt/<install> PY=/srv/basalt/<matching venv>/bin/python \
     /srv/basalt/test-ctl.sh start /srv/basalt/basalt_config.main-313e28943.json [--spec 8 ...]
   ```
   The script derives a test config: port 9932 on localhost, no API key, `-test9932`-suffixed cache directories. Extra arguments go to the engine. The first request loads the model.
3. Measure. `basalt-bench` (in each install's `bin/`) gives seeded, repeatable fixtures and `-o json`; `tools/bench_summarize.py` tabulates. For anything that touches memory, caches or drafter state, also run `tools/realpath_probe.py --label X --out runs.jsonl --models <aliases>` against the real server (or `--base http://127.0.0.1:9932 --key-file /dev/null`): chat, forced tool call, JSON schema, image, 45K cold read and next turn.
4. Use the smallest useful comparison; a matched pair on a representative turn is enough to screen.
5. Finish: `test-ctl.sh stop`, `POST /load` on 9931, check `/health` and one request. To stop a test engine started by hand, kill the router by PID and wait for the `basalt --serve` child to exit; never `pkill -f` a pattern that also matches your own shell.

## Build and promote a new upstream revision

```bash
cd /home/herder/basalt && git fetch upstream --tags
git worktree add ../basalt-<name> <tag-or-commit> && cd ../basalt-<name>
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DBASALT_MODELS="qwen4exp;inkling2;mistral5;gemma4" \
  -DCMAKE_CUDA_ARCHITECTURES=120 -DBUILD_TESTING=ON && cmake --build build -j8     # pause it while measuring
```

Assemble `/srv/basalt/basalt-<name>-linux-x64` like the current install: `bin/` from the build; `serve/`, `docs/`, `data/`, `LICENSE`, `README.md`, `THIRD_PARTY_LICENSES`, `pyproject.toml`, `uv.lock`, `tools/{migrations,model_file.py,tokenizer.py}` from the source; a `BUILD.json` with version, commit, models and binary SHA-256. Give it its own Python environment if the lock changed:

```bash
cd /srv/basalt/basalt-<name>-linux-x64 && UV_PROJECT_ENVIRONMENT=/srv/basalt/.venv-<name> uv sync --frozen
bin/basalt config check /srv/basalt/<config>.json && bin/basalt doctor --config /srv/basalt/<config>.json --python /srv/basalt/.venv-<name>/bin/python
```

Test on 9932 with `ENGINE_DIR`/`PY`, then promote: repoint `current`, point the launcher at the new config and environment, bounce, check `/health` and one real request. Keep exactly one rollback pair; the previous pair was removed on promotion. If the drafter or KV format of a model changed, move its parked conversations aside (`conversations` → `conversations.<layout>-<date>`) so stale states do not shadow new ones.

## Recording

Record hypothesis, build/pack/settings, observed outcome, confidence and implication — no template, no standing test queue. Sanitized findings go in [results/](results/README.md); `basalt-bench -o json` files and probe JSONL rows contain metrics only and can be committed. Never commit prompts, completions, keys or tool arguments.

## Rollback of the 2026-12-21 upgrade

`current` → `/srv/basalt/basalt-main-58c86883e-linux-x64`; launcher `--config /srv/basalt/basalt_config.main-20261220.json` (it carries the Mistral `vram-reserve-mib 1536` that build needs); bounce. The v0.10.0 release pair and the MTP-layout conversation caches were removed on Dec 21; v0.10.0 can be rebuilt from its tag if ever needed.

## Removed on Dec 20, 2026

Morning: Strata models/source, llama.cpp, kvmem-llama.cpp, Basalt v0.6.2–v0.8.0, the IQ3_S conversion kit, raw traces, orphaned caches, pre-v0.8.0 configs (kept `/srv/strata/.venv`, the control vector and `/srv/basalt/archive/strata-local-changes-20261220`). Evening: Basalt v0.9.0 and `basalt_config.v090.json`. Dec 21: Basalt v0.10.0 install, `basalt_config.v0100.json`, `/srv/.venv-basalt` (contents) and the MTP-layout Qwen4 conversation caches. Root-owned remnants (`/srv/llama.cpp/build-new`, `/srv/exllama`) and the disabled `strata-|llamacpp-|kvmem-qwen38.service` units still need `sudo` to remove.
