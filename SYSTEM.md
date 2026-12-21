# Current system

Recorded 2026-12-21 03:50 UTC from the live host, after the second upgrade. Verify before a test; this is not a live inventory.

| Resource | Configuration |
| --- | --- |
| Host | Dell PowerEdge T350, Ubuntu 26.04, kernel 7.0.0-44, `iommu=pt` |
| CPU / RAM | Xeon E-2378, 8 cores / 16 threads, AVX-512; 96 GB DDR4 in a 2+1 DIMM population — **26 GB/s measured read bandwidth** (one channel); a fourth DIMM is on order |
| GPU | RTX 5060 Ti 16 GB (SM120), driver 620.73.04, 180 W, PCIe Gen4 x8 (Basalt probe: 13.9 GB/s host-to-device) |
| Storage | 1.8 TB SSD, ~690 GB free; pack reads ~1.1 GB/s |

## Engine

| Item | Value |
| --- | --- |
| Production | **Upstream main `313e28943`** (2026-12-20 17:07 UTC, after the v0.10.0 tag; reports version `v0.10.0`), `/srv/basalt/basalt-main-313e28943-linux-x64`, binary SHA-256 `eb2e8960…` (provenance in its `BUILD.json`) |
| Rollback pair | `/srv/basalt/basalt-main-58c86883e-linux-x64` + `basalt_config.main-20261220.json` (same Python environment) |
| Source | unpatched `jesdga95/basalt`; worktree `/home/herder/basalt-main-20261220` (build dir kept for incremental rebuilds); fork clone in `/home/herder/basalt` (remotes `origin`, `upstream`) |
| Build | `cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DBASALT_MODELS="qwen4exp;inkling2;mistral5;gemma4" -DCMAKE_CUDA_ARCHITECTURES=120 -DBUILD_TESTING=ON` |
| Config | `/srv/basalt/basalt_config.main-313e28943.json`; `current` → install; launcher `/srv/basalt/start-basalt-qwen38.sh` |
| Python | `/srv/basalt/.venv-basalt-main` — `basalt serve` checks the interpreter's packages against the install's `uv.lock` (exact versions); a new install needs its own environment only when the lock changes (`uv sync --frozen` with `UV_PROJECT_ENVIRONMENT`) |
| Service | `basalt-qwen38.service` (enabled, `LimitMEMLOCK=infinity`), router = Python `serve.server` from the install |
| Endpoint | `127.0.0.1:9931`, API key `/etc/basalt/key`, Caddy TLS at `llama.catherder.eu` |
| Logs | `~/.cache/basalt/<hash>/engine.log` (one hash per model), server logs `/srv/basalt/logs/`, `journalctl -u basalt-qwen38` |

## Models

One model is loaded at a time; a request for another alias swaps. All use `kv-pool`, grammar, `fit-max-tokens`, dynamic vision, a 16 GiB / six-slot conversation RAM cache (min 1024 tokens) and a 32 GiB disk tier.

| Alias | Pack (size, SHA-256 prefix) | KV | Context | Slots | Spec / drafter | Model-specific |
| --- | --- | --- | ---: | ---: | --- | --- |
| `qwen3.8-flash-next-iq3_s` | `models/Qwen3.8-FN-ISTA-IQ3_S.basalt` (81.6 GiB, `35c70816`) | k8v5 | 262144 | 1 | 4 / pack MTP | prefill-cpu-share 0.6; control vector (Huihui refusal direction, layers 4–44); `flash-initial.prof`; adapt every 1, 96 swaps, decay 0.85; short-read 64 |
| `qwen4-35b-a3b-nvfp4` | `models-qwen4/Qwen4-35B-A3B-NVFP4-09bc931b.basalt` (32.0 GiB) | int8 | 524288 | 4 | **default: DFlash 2, window 8** | ple-io direct, ple-inflight 256 |
| `qwen4-35b-a3b-abliterated` | `models-qwen4/Qwen4-35B-A3B-abliterated.basalt` (32.0 GiB, `6891b515`) | int8 | 524288 | 4 | as qwen4 | as qwen4 |
| `swift-qwen4` | `models-qwen4/Swift-Qwen4-35B-A3B-NVFP4.basalt` (32.0 GiB, `e8b3afdd`) | int8 | 524288 | 4 | as qwen4 | as qwen4 |
| `inkling-2-mini` | `models-inkling/Inkling-2-Mini-NVFP4.basalt` (16.5 GiB, `45ca652a`; official `NVFP4-MX8` staged beside it) | nvfp4 | 262144 | 1 | 8 / pack DSpark | |
| `mistral-5-nano` | `models-mistral5/Mistral-5-Nano-Preview-MXFP4.basalt` (55.2 GiB, `a4112e81`) | int8 | 262144 | 1 | 4 / MTP | default VRAM reserve; 89 of 512 experts per layer cached, more copies in spare KV space |
| `gemma-4-26b-a4b` | `models-gemma4/Gemma-4-26B-A4B-it-NVFP4-F8.basalt` (17.2 GiB, `47b5c5a4`) | fp8 | 262144 | 4 | 7 / Google assistant drafter | pack sampling top_k 64 |

Pack defaults are used for sampling (Qwen 1.0 / 0.95 / 20; Inkling top_p 1.0; Mistral top_p 1.0, min_p 0.005). Conversation disk caches: `/srv/basalt/rtx5060-v080-test-data/<name>/conversations` (misnamed: live for six models) and `/srv/basalt/v090-mistral-conversations` (Mistral). The Qwen4-family caches written under the MTP drafter sit beside them as `conversations.mtp-layout-20261220` (readable only if the MTP drafter is restored). The Flash-Next control vector still lives at `/srv/strata/Strata-data/control-vectors/`.

## Measured on this host

`basalt-bench` (seeded fixtures, production-shaped flags) on the current engine, and the real-server probe ([log](results/2026-12-20-upgrade-log.md)).

| Model | Decode conv / struct / prose | Prefill 16K | Real path | Load |
| --- | --- | ---: | --- | ---: |
| Qwen4-35B-A3B NVFP4 | 215 / 454 / 173 | 6.8K tok/s | tool call 0.36 s; 45K cold read 5.2 s (9.1K tok/s); next turn 0.22 s; image 1.1 s | ~43 s |
| Inkling-2-Mini | 127 / 257 / 100 | 4.5K | tool 0.7 s; image 1.6 s; 47K next turn 1.9 s | ~21 s |
| Mistral-5-Nano | 68 / — / 74 | 4.2K | fresh 1–3K read 3.6–3.9 s (one staging pass); cold 18K read 4.8 s; next turn 0.3–1.0 s; image read 3.5 s | ~57 s warm, ~140 s cold |
| Flash-Next IQ3_S | 65 / 84 / 65 | 2.0K | 46K cold read 23.6 s; next turn 1.9–2.6 s; image ~2 s | ~84 s |
| Gemma-4-26B-A4B | 146 / 209 / 130 | 4.8K | tool 1.0 s; 45K cold read 14.3 s; next turn 3.8 s; image 0.8 s | ~38 s |

Real-traffic medians before the upgrade (v0.10.0, long agent contexts, Dec 17–20) were Qwen4 207–240 tok/s, Inkling 116–140, Mistral 62–70, Flash-Next ~47; expect similar or slightly better. Basalt's synthetic `community-1` preset reference for Flash-Next on v0.9.0: [run](results/2026-12-19-community-bench-flash-next-v090.json).

## Workload

Interactive coding and tool/vision agents; parked conversations of 50–190K tokens; most turns add ≤1–2K fresh tokens with ~97% prefix reuse and generate 1–1.5K tokens. Optimize resumed-turn latency and useful completion, not synthetic throughput.
