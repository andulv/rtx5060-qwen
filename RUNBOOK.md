# Operate and experiment

Recorded Dec 20, 2026. Versions and paths are in [SYSTEM.md](SYSTEM.md). Verify the live state before acting.

## Production service

- Unit `basalt-qwen38.service` → `/srv/basalt/start-basalt-qwen38.sh` → `cd /srv/basalt/current && ./bin/basalt serve --api-key-file /etc/basalt/key --config /srv/basalt/basalt_config.v0100.json --python /srv/.venv-basalt/bin/python`. The unit sets `LimitMEMLOCK=infinity` and conflicts with the disabled `strata-qwen38.service`.
- Port 9931 on localhost, behind Caddy (`llama.catherder.eu`, `ollama.catherder.eu`). `/health` needs no key; `/v1/status` and `/metrics` do (`-H "Authorization: Bearer $(cat /etc/basalt/key)"`).
- One model is loaded at a time. A request for another alias swaps: Flash-Next ~85 s, Mistral ~60 s, Qwen4 ~42 s, Inkling ~22 s. Conversation caches survive swaps.
- Logs: `journalctl -u basalt-qwen38`, server logs in `/srv/basalt/logs/`, per-model engine logs in `~/.cache/basalt/<hash>/engine.log` (the hash is printed at startup).

**Hand the running server back to systemd** (needed once, as of Dec 20 the process was started by hand and lacks the memlock limit). Wait for an idle moment (`/health` shows no `swap`, engine log shows no live request), then:

```bash
pkill -f 'serve.server --engine-bin /srv/basalt/basalt-v0.10.0' ; sleep 8
sudo systemctl start basalt-qwen38.service && sleep 5 && curl -fsS http://127.0.0.1:9931/health
grep 'locked memory' /proc/$(pgrep -f 'bin/basalt --serve')/limits     # expect unlimited
```

After a reboot: `sudo /home/herder/system-tweaks.sh --now`, then `--verify` (driver 620.73.04, IOMMU identity, swappiness 10). Reboot after driver upgrades.

## Quick experiment

1. Confirm production is idle, then park the loaded model (router stays up): `curl -fsS -X POST http://127.0.0.1:9931/unload`. Both engines share one GPU.
2. Start the test engine on port 9932 with the engine `current` points to (or `ENGINE_DIR=<new install>`):
   ```bash
   /srv/basalt/test-ctl.sh start /srv/basalt/basalt_config.v0100.json [--spec 8 ...]
   ```
   The script derives a test config: port 9932 on localhost, no API key, and `-test9932` suffixed cache directories, so production caches are never touched. Extra arguments go to the engine. The first request loads the model.
3. Probe with `BASE=http://127.0.0.1:9932 MODEL=<alias>`: `/home/herder/inference-tests/decode_probe.py`, `prefill_probe.py`, `req4k.py`, `pair120k.py`, `concurrent_probe.py`, `vision_read_test.py`, `soak_agent.py` (Python: `/srv/.venv-basalt/bin/python`; the legacy probes also run under `/srv/strata/.venv/bin/python`). `tools/collect_request_stats.py` in this repo turns the metrics endpoint into a sanitized per-request CSV.
4. Use the smallest useful comparison: a matched pair on a representative resumed turn, repeated only if the decision needs it. Record build, pack, settings and the actual output.
5. Finish: `/srv/basalt/test-ctl.sh stop`, then `curl -fsS -X POST http://127.0.0.1:9931/load` and check `/health` plus one normal request.

## Build and promote a new upstream release

```bash
cd /home/herder/basalt && git fetch upstream --tags
git worktree add ../basalt-v0.11.0 v0.11.0
cd ../basalt-v0.11.0 && cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DBASALT_MODELS="qwen4exp;inkling2;mistral5" -DCMAKE_CUDA_ARCHITECTURES=120 -DBUILD_TESTING=ON && cmake --build build -j8
bin/basalt config check /srv/basalt/basalt_config.v0100.json && bin/basalt doctor --config /srv/basalt/basalt_config.v0100.json
```

Assemble `/srv/basalt/basalt-v0.11.0-linux-x64` with the same layout as the current install (`bin/`, `data/`, `serve/`, `tools/`, `docs/`, `pyproject.toml`, `uv.lock`, a `BUILD.json` with version, commit, models and binary SHA-256). Test it with `ENGINE_DIR=/srv/basalt/basalt-v0.11.0-linux-x64 /srv/basalt/test-ctl.sh start …`: one smoke request per model, one real resumed turn, a tool call and an image.

Promote only with operator approval: repoint `current`, keep the previous install and config as the rollback pair, `sudo systemctl restart basalt-qwen38`, check `/health` and a useful request. Roll back by restoring the symlink and config together. Remove the older install once the new one has served real work for a few days.

## Recording

Record hypothesis, build/pack/settings, observed outcome, confidence and implication — no template, no standing test queue. Sanitized findings go in [results/](results/README.md); raw logs and traces stay on the server or in the archive tags. Never commit prompts, completions, keys or tool arguments.

## Removed on Dec 20, 2026

Strata, llama.cpp, kvmem-llama.cpp, exllama/tabbyAPI, Basalt v0.6.2–v0.8.0 installs, the unused Flash-Next IQ4_XS and old Qwen4 NVFP4 packs, all pre-v0.8.0 configs, probes and stale caches. Kept: `/srv/strata/.venv` (probe Python), `/srv/strata/Strata-data/control-vectors` (live config reference), `/srv/basalt/archive/strata-local-changes-20261220` (local Strata patches and start scripts). Left for sudo: `rm -rf /srv/llama.cpp /srv/exllama`, `rmdir /srv/kvmem-llama.cpp /srv/basalt/src-repo`, and deleting the unit files `strata-qwen38.service`, `llamacpp-qwen38.service`, `kvmem-qwen38.service` followed by `daemon-reload`.
