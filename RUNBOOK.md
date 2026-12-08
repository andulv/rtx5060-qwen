# Operate and experiment

Recorded setup as of Dec 7–8, 2026. Verify actual state before acting. See [SYSTEM.md](SYSTEM.md) for per-model settings.

## Stable service

- Install: `/srv/basalt/`; `current` symlink to `basalt-v0.7.0-linux-x64/`, Python venv `/srv/.venv-basalt`.
- Router config: `/srv/basalt/basalt_config.json`. Service: `basalt-qwen38.service`, launcher `/srv/basalt/start-basalt-qwen38.sh`. Log: `journalctl -u basalt-qwen38`; model logs under `~/.cache/basalt/<hash>/engine.log`.
- Production port 9931, Caddy TLS proxy. One model engine loaded at a time. Router model swap preserves conversation disk cache; historically Flash-Next loads ~85–90 s, Qwen4 ~44 s. Check `/health` for progress.
- Packs: `/srv/basalt/models/` (ISTA IQ3_S, UD-IQ3_XXS, UD-IQ4_XS), `/srv/basalt/models-qwen4/` (NVFP4). Check disk space before adding packs.

## Quick experiment

1. Select a useful hypothesis and workload. Check that the server is idle before parking the production engine. Do not disrupt active requests.
2. Use a separate source/build/config and the test port 9932. Existing scripts: `/srv/basalt/test-ctl.sh` (Flash-Next), `/srv/basalt/qwen4-ctl.sh` (Qwen4). Inspect script options on the host. Production can be parked with `POST /unload` on 9931 and restored with `POST /load`. Both ports share one GPU; do not assume simultaneous engines fit.
3. Set probe `BASE` and `MODEL` explicitly (defaults may target production). Use the smallest useful comparison. A single matched pair can screen an idea. Repeat only if a decision needs more confidence. Record actual model/pack/build, changes and relevant observations.
4. Stop the test engine and restore the original model if parked, including after a failed test. Check health and a normal request. Keep the working binary, config and packs unchanged.

Existing probes at `/home/herder/inference-tests/`: `decode_probe.py`, `prefill_probe.py`, `pair120k.py`, `req4k.py`, `vision_read_test.py`, `concurrent_probe.py`, `soak_agent.py`, `engine_gates.sh` (full gate set, optional for promotion). Python `/srv/strata/.venv/bin/python`. Use `--draft-log`, `--decode-timing`, status and metrics when relevant. Raw logs stay local; add sanitized findings only.

## Promotion and recovery

Only promote with operator approval. Keep the old binary/config pair and restore path. Validate the affected behavior on a real workload, and select regression checks proportional to the code or config risk. A shared server/cache change may need both models; a local microkernel experiment need not. Change the production symlink/config only for an approved promotion. Restart with systemd and check health plus a useful request; roll back both config and binary if necessary. Tested upstream main does not support the local `sampling-log` config key.

After reboot: `sudo /home/herder/system-tweaks.sh --now`, then `/home/herder/system-tweaks.sh --verify`. Expected driver 620.73.04, IOMMU identity, persistence enabled, swappiness 10. Reboot after driver upgrades to avoid mixed kernel/userspace modules.

Historical fallback: Strata v0.2.24 under `/srv/strata/`, mutually exclusive systemd service `strata-qwen38.service`; capy-flash reference under `/home/herder/capy-flash/`. See [archived runbook](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/14-deployment-runbook.md) for exact fallback configuration and commands. Do not switch without operator approval.

## Notes

Record only useful evidence: hypothesis, build/pack and relevant setting, observed outcome, confidence or limitation, and implication. No report template or standing test queue. For longer reports use [results/](results/).
