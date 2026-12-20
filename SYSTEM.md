# Current system

Recorded 2026-12-20 from the live host. Verify before a test; this is not a live inventory.

| Resource | Configuration |
| --- | --- |
| Host | Dell PowerEdge T350, Ubuntu 26.04, kernel 7.0.0-44, `iommu=pt` |
| CPU / RAM | Xeon E-2378, 8 cores / 16 threads, AVX-512; 96 GB DDR4, two channels |
| GPU | RTX 5060 Ti 16 GB (SM120), driver 620.73.04, 180 W, PCIe Gen4 x8 |
| Storage | 1.8 TB SSD, ~720 GB free after the Dec 20 cleanup; pack reads ~1.1 GB/s |

## Engine

| Item | Value |
| --- | --- |
| Production | Basalt **v0.10.0** (tag `v0.10.0`, commit `a4cfc94f79840`), `/srv/basalt/basalt-v0.10.0-linux-x64`, binary SHA-256 `a25723f4…05805a` |
| Rollback pair | `/srv/basalt/basalt-v0.9.0-314e7dc0f-linux-x64` + `basalt_config.v090.json` (identical to the live config except Mistral context 131072) |
| Source | unpatched upstream `jesdga95/basalt`; clone in `/home/herder/basalt` (remotes `origin` = fork, `upstream`); build dir `build-v0100` kept for incremental rebuilds |
| Build | `cmake -S . -B build-v0100 -G Ninja -DCMAKE_BUILD_TYPE=Release -DBASALT_MODELS="qwen4exp;inkling2;mistral5" -DCMAKE_CUDA_ARCHITECTURES=120 -DBUILD_TESTING=ON` |
| Config | `/srv/basalt/basalt_config.v0100.json`; `current` symlink → install; launcher `/srv/basalt/start-basalt-qwen38.sh` |
| Service | `basalt-qwen38.service` (enabled, `LimitMEMLOCK=infinity`, conflicts with the disabled `strata-qwen38.service`); router = Python `serve.server` from the install with `/srv/.venv-basalt` |
| Endpoint | `127.0.0.1:9931`, API key `/etc/basalt/key`, Caddy TLS at `llama.catherder.eu` |
| Logs | `~/.cache/basalt/<hash>/engine.log` (one hash per model), server logs `/srv/basalt/logs/`, `journalctl -u basalt-qwen38` |

**Caveat (Dec 20):** the running router/engine were started by hand (parent PID 1), not by systemd. The engine therefore has the default 8 MiB memlock limit, and v0.7.3+ cannot page-lock parked conversations. Restart under systemd at the next idle period; see [RUNBOOK.md](RUNBOOK.md).

## Models

One model is loaded at a time; a swap unloads the current one. All use `expert-cache auto`, `kv-pool`, grammar, `fit-max-tokens`, dynamic vision, a 16 GiB / six-slot conversation RAM cache (min 1024 tokens) and a 32 GiB disk tier.

| Alias | Pack (size) | KV | Context | Slots | Spec / drafter | Model-specific |
| --- | --- | --- | ---: | ---: | --- | --- |
| `qwen3.8-flash-next-iq3_s` | `models/Qwen3.8-FN-ISTA-IQ3_S.basalt` (81.6 GiB, `35c70816…`) | k8v5 | 262144 | 1 | 4 / pack MTP | prefill-cpu-share 0.6; control vector (Huihui refusal direction, layers 4–44, project); `flash-initial.prof` starting profile; adapt every 1, 96 swaps, decay 0.85; short-read 64 |
| `qwen4-35b-a3b-nvfp4` | `models-qwen4/Qwen4-35B-A3B-NVFP4-09bc931b.basalt` (32.0 GiB) | int8 | 524288 | 4 | 8 / mtp | ple-io direct, ple-inflight 256 |
| `qwen4-35b-a3b-abliterated` | `models-qwen4/Qwen4-35B-A3B-abliterated.basalt` (32.0 GiB, `6891b515…`) | int8 | 524288 | 4 | 8 / mtp | as qwen4 |
| `swift-qwen4` | `models-qwen4/Swift-Qwen4-35B-A3B-NVFP4.basalt` (32.0 GiB, `e8b3afdd…`) | int8 | 524288 | 4 | 8 / mtp | as qwen4 |
| `inkling-2-mini` | `models-inkling/Inkling-2-Mini-NVFP4.basalt` (16.5 GiB, `45ca652a…`) | nvfp4 | 262144 | 1 | 8 / pack DSpark | all-NVFP4 experts; no control-vector support |
| `mistral-5-nano` | `models-mistral5/Mistral-5-Nano-Preview-MXFP4.basalt` (55.2 GiB, `a4112e81…`) | int8 | 262144 | 1 | 4 / mtp | pack sampling top_p 1.0, min_p 0.005 |

Pack defaults are used for sampling (Qwen 1.0 / 0.95 / 20); clients may override per request. Conversation disk caches live under `/srv/basalt/rtx5060-v080-test-data/<name>/conversations` (misnamed: this is the live cache for five models) and `/srv/basalt/v090-mistral-conversations` (Mistral). The Flash-Next control vector still lives at `/srv/strata/Strata-data/control-vectors/` (copy in `/srv/basalt/profiles/`).

## Measured on this host

Real traffic from the server logs of Dec 17–20, median over requests with ≥200 generated tokens. Different workloads per model, so compare with care; smoke numbers are short-prompt.

| Model | Decode | Draft acceptance | TTFT (median) | Expert hit | Load time | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Qwen4-35B-A3B NVFP4 | 207–240 tok/s | 71–80% | ~0.4 s | 96–98% | ~42 s | 217–219 tok/s strict JSON; ~15.2 GiB VRAM, 17.5 GiB RAM expert tier |
| Qwen4 abliterated | 170–183 tok/s | 66–69% | ~0.3–0.5 s | 94–98% | ~42 s | |
| Swift-Qwen4 | 224 tok/s | 83% | ~0.4 s | 97% | ~42 s | one session, 93 requests |
| Inkling-2-Mini | 116–140 tok/s | 74–85% | 0.3–0.6 s | 98–99.8% | 21–23 s | ~16.4 GB VRAM; 2.0K/3.07K experts resident at 131K, ~1.57K at 262K |
| Mistral-5-Nano (262K) | 62–70 tok/s | 60–69% | 3.1–3.4 s | 67–75% | 56–63 s | TTFT is prompt-read bound: 440–2900 tok/s on fresh tokens; 2.58K/14.8K experts resident, 13.6 GiB VRAM |
| Flash-Next IQ3_S | ~47 tok/s | 77% | ~1.0 s | 64% | 83–90 s | long contexts (up to 190K); 40–55 tok/s; 60.6 GiB weights, 13.5 GiB VRAM, 47 GiB RAM |

Reference, not ours to claim: Basalt's synthetic `community-1` preset on Flash-Next with v0.9.0 (66K context, int8 KV) measured 87.2 tok/s conversational decode and 2298 tok/s 16K prefill ([run](results/2026-12-19-community-bench-flash-next-v090.json)). Earlier matched numbers (v0.6.2–v0.7.0 era) are in [results/](results/README.md).

## Workload

Interactive coding and tool/vision agents; parked conversations of 50–190K tokens; most turns add ≤1K fresh tokens with ~97% prefix reuse and generate 1–1.5K tokens. Optimize resumed-turn latency and useful completion, not synthetic throughput.
