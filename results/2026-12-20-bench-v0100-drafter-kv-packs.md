# Basalt v0.10.0 — drafter, KV format and pack bench

Date: 2026-12-20. Production parked for 27 minutes (`POST /unload`, restored with `POST /load`).

## Setup

- Engine: Basalt v0.10.0 (`a4cfc94f79`), its own `basalt-bench`; fixtures conv / struct / prose (about 1200 / 7230 / 1200 tokens, seed 1) and prefill at 16K (and 64K where noted). One fresh engine per run; every run started after the previous one, so decode is comparable across rows and prefill is comparable from the second run on.
- Host: RTX 5060 Ti 16 GB at 180 W, Xeon E-2378, 96 GB DDR4 in an unbalanced 2+1 population (26 GB/s read, see [the RAM note](#host-ram)).
- Run files: [2026-12-20-bench-v0100/](2026-12-20-bench-v0100/); `tools/bench_summarize.py` prints the table.
- Noise: a repeat of the Qwen4 default arm differed by ≤2% on every decode figure. Differences under ~3% are not evidence.

## Qwen4-35B-A3B NVFP4 (pack `09bc931b`, the current official file)

| Arm | Context / KV / shape | conv | struct | prose | prefill 16K | draft acc. conv / struct |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| default drafter (DFlash 2) | bench-sized 16720, int8 | 203.7 | 450.3 | 170.2 | 1880 (cold file) | 57 / 93% |
| same, repeat | 16720, int8 | 204.7 | 452.1 | 173.8 | 6676 | |
| `--drafter mtp --spec 8` (production) | 16720, int8 | 204.0 | 412.7 | 178.2 | 6095 | 65 / 95% |
| `--spec 0` (no drafting) | 16720, int8 | 83.5 | 109.0 | 108.0 | 6545 | — |
| default drafter | 524288, int8, kv-pool, 4 slots, direct PLE | 214.3 | 453.6 | 172.5 | 6790 | 60 / 93% |
| `--drafter mtp --spec 8` | same production shape | 209.8 | 415.6 | 175.5 | 6129 | 66 / 95% |
| default drafter | production shape, nvfp4 KV | 222.9 | 454.8 | 176.3 | 7188 | 60 / 93% |

- **Drafter:** upstream's one-card default, DFlash 2, equals MTP 8 on conversation, is **+9% on structured output** (454 vs 416 tok/s) and 2–3% lower on prose. Token-weighted over the three fixtures: 344 vs 324 tok/s (+6%). Tool calls and JSON dominate our agent traffic, so the default fits us better than the forced MTP 8 chosen on v0.7.0. Drafting roughly doubles decode (plain decode 84–109 tok/s).
- **Production shape costs nothing:** the 524288 ceiling, KV pool and four slots leave the same 11.6 GiB expert tier and the same speed as the small bench context.
- **nvfp4 KV:** +4% conversation, +2% prose, +6% prefill over int8 in the production shape; expert hit rate 98.2% vs 98.4%. The KV cache is 4-bit here, and our history with Q4 KV on Flash-Next was quality loss on long documents — check needle retrieval at 130K+ before adopting.
- Reference: single-5060 Ti community rows on faster hosts (DDR5, some overclocked) reach conv 240–265 and struct ~500 with prefill 8.5–9.5K tok/s. We are 10–15% behind on decode and ~30% on prefill.

## Inkling-2-Mini (262144, kv-pool, spec 8)

| Pack | KV | conv | struct | prose | prefill 16K | expert hit |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| third-party all-NVFP4 (current, `45ca652a…`) | nvfp4 | 126.7 | 257.2 | 100.2 | 4534 | 100% |
| third-party all-NVFP4 | fp8 | 124.4 | 253.0 | 97.8 | 4434 | 100% |
| official `NVFP4-MX8` (`28ec7072…`) | nvfp4 | 113.7 | 214.7 | 91.9 | 4181 | 99.2% |
| official `NVFP4-MX8` | fp8 | 121.2 | 236.3 | 94.6 | 4032 | 99.2% |

The official pack keeps layers 20–23 at the release's MXFP8 bits (documented KLD 0.0030, top-1 97.8%) and is 4–17% slower: more bytes per token and more experts pushed to RAM (8.1–10.3 GiB vs 6.4 GiB). The current pack with nvfp4 KV is the fastest configuration tested; keep it for speed and keep the MX8 file as the fidelity option.

## Mistral-5-Nano MXFP4 (262144, kv-pool, spec 4)

| KV | conv | prose | prefill 16K | prefill 64K | expert hit |
| --- | ---: | ---: | ---: | ---: | ---: |
| int8 (production) | 62.0 | 65.7 | 3636 | 4131 | 67% |
| fp8 (upstream recommendation) | 60.0 | 67.0 | 3636 | 4157 | 65% |

No difference. In isolation the text prompt reads at 3.6–4.1K tok/s; the 3+ s TTFT in production traffic comes from image encoding (about 2 s per image on this host) and conversation-cache restores, not from text prefill. Decode at 62–67 tok/s matches production.

## Flash-Next IQ3_S (production shape: k8v5, spec 4, 262144, CPU share 0.6)

conv 60.5, struct 83.9, prose 63.9 tok/s; prefill 1997 (16K) and 2264 tok/s (64K); expert hit 74%; 48 GiB of experts in RAM; 42–47 ms per window. This is the baseline for the RAM upgrade and for the upstream-main comparison.

## Host RAM

Three DIMMs, two in one channel and one in the other. Measured while idle: 26–27 GB/s aggregate read, the same from 1 to 16 threads and from 2 GiB to 12 GiB buffers; Basalt's probe reports 25.4 GB/s. That is one DDR4-3200 channel. Balanced DDR4 hosts measure 43–50 GB/s in the same probe, and Flash-Next on such hosts reaches 103–137 tok/s in the community preset against our 87. A fourth DIMM is on order.

## Decisions and next steps

1. **Proposed for approval:** remove `drafter: mtp` and `spec: 8` from the three Qwen4 entries so they use the DFlash 2 default (+9% structured output; takes effect at the next restart).
2. Inkling and Mistral: no configuration change. The official Inkling MX8 pack is available beside the current one if fidelity matters more than speed.
3. nvfp4 KV for Qwen4: candidate only, after a long-context quality check.
4. Next window: upstream `main` (`58c86883e`, with the post-0.10.0 Mistral prompt-path work) on Mistral, Qwen4 and Flash-Next, and a first run of Gemma-4-26B-A4B (190 tok/s on a single 5060 Ti elsewhere, mostly VRAM-resident).
