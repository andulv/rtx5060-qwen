# What we know

Local measurements unless stated. Figures describe the tested configuration, not universal engine properties. Observations and hypotheses are kept separate.

## What worked — adopted, with evidence

- **Basalt as the engine** (Dec 5): chosen over Strata, llama.cpp, exllama/tabbyAPI and capy-flash for prompt latency, conversation-cache restoration and serving features. [Comparison](results/2026-12-05-engine-comparison.md).
- **Revised Qwen4 NVFP4 pack `09bc931b`** (Dec 8): +15.3% strict JSON, +3.1% prose. Still the current official file. [Result](results/2026-12-08-qwen4-revised-pack-promotion.md).
- **Qwen4 on the DFlash 2 default drafter** (Dec 20): +9% structured output over the MTP 8 we had forced since v0.7.0, equal conversation, −2% prose. [Bench](results/2026-12-20-bench-v0100-drafter-kv-packs.md).
- **Qwen4 serving shape**: int8 KV, 524288 context, KV pool, four slots, direct PLE (saves ~10 GiB RAM). The long-context shape costs nothing against a small one. MTP 8 had beaten DFlash2 on v0.7.0; that no longer holds.
- **Conversation cache**: 16 GiB RAM / six slots / 32 GiB disk per model. A 45K-token Qwen4 conversation resumes in 0.22 s in RAM and 0.6–0.8 s from disk after a model swap, against a 5–6 s re-read. Page-locked parked conversations need `LimitMEMLOCK=infinity` (systemd unit); without it restores fell back to pageable RAM and TTFT reached 35–99 s.
- **Upstream main `58c86883e` over v0.10.0** (Dec 20): Mistral prefill +10% and prose +9% in the bench, Flash-Next conversation +7%, Qwen4 and Inkling unchanged; all functional checks pass. [Upgrade log](results/2026-12-20-upgrade-log.md).
- **Upstream tip `313e28943`** (Dec 21): #3308 removes the decode-window fallback and #3678 keeps expert copies in spare KV space — Mistral 68 / 74 tok/s (v0.10.0: 62 / 66) at the default reserve.
- **Gemma-4-26B-A4B** as a seventh model: 146 / 209 / 130 tok/s (conv / struct / prose) at the full 262144 context, prefill 4.8K tok/s, 97.7% expert hit, correct tool call, JSON and image reads. Quality on real tasks not yet evaluated.
- **Dynamic vision with GPU encode**: small-text screenshot probe 2/4 → 4/4 at 2048 image tokens. On this host an image costs about 0.3 s (Gemma, Qwen4) to 1.8 s (Mistral) to encode.
- **Host tuning**: driver 610→620 + `iommu=pt` + kernel update gave ~5.5% decode and ~44% faster prompt read. A mixed kernel/userspace driver cost ~35 vs ~60 tok/s.

## What we learned

### Host memory is the ceiling for RAM-expert models

Three DIMMs in a 2+1 population: 26–27 GB/s read bandwidth, flat from 1 to 16 threads — one DDR4-3200 channel. Balanced DDR4 hosts measure 43–50 GB/s in the same probe, and Flash-Next there reaches 103–137 tok/s in the community preset against our 87. A fourth DIMM is on order; re-baseline everything when it arrives.

### Flash-Next is host-bound

- ~4.3–4.8K of 24,576 expert slots fit in VRAM; 48 GiB of experts sit in RAM. Warm hit rates 60–74%; real-traffic decode has been 40–56 tok/s on every build since v0.7.0; bench conversation 60–65.
- Spec depth, upstream releases and every cache policy tried left decode flat; `k8v5` KV was never A/B tested.

### Expert-cache policy: traffic is not the bottleneck

The [offline simulator](results/expert-cache-simulation-20261213/README.md) reproduces our traces; decay 0.98 cuts adaptive bytes 24%, margins 3/4 cut 42–51%, best-fit equals equal-size, static/learned profiles are worse than the adaptive tier (57% vs 65% held-out), a future-aware oracle reaches 85% hits with 3.7× the moves. Live decode stayed 52–56 tok/s throughout. [Index](results/README.md).

### The serving path differs from the bench

`basalt-bench` starts a bare engine: no conversation cache, default expert cache. Two problems on Dec 20 appeared only on the real server:

- **Mistral prompt path needs VRAM room.** On `main`, with expert *copies* only and the default 512 MiB reserve, every fresh prompt read logged `no room for prompt buffers and staging, reading in decode windows` and ran at 130–150 tok/s (3.3K tokens in 22 s). With `vram-reserve-mib 1536` the tier holds 78 instead of 89 experts per layer, reads take the prompt path (fresh 1.3K in 3.2 s, 18K in 4.8 s, 38K in 8.8 s) and bench conversation decode is 4–6% lower than the default.
- **Parked-conversation layout follows the drafter.** MTP stores an extra draft-layer cell; DFlash 2 none. After the switch, states parked under MTP failed with `cells of another layout`, and the stale disk entry was chosen over newer valid states, so the same turn re-read every time. Fresh conversations and disk persistence work normally under DFlash 2. We moved the 1,293 old entries aside.
- Mistral also does not reuse a conversation parked in RAM when the next turn arrives within the same second (on either engine); after a pause it restores in ~0.3 s.
- **Mistral's three costs on this host** ([analysis](results/2026-12-20-mistral-headroom.md)): decode is bound by the CPU expert pool reading RAM at 29 GB/s (one channel); a fresh read of ~0.8K–2K tokens pays one staging pass of ~40 GiB over PCIe 4.0 x8 (~3.3 s); reads ≤320 rows run as decode windows at ~10 ms a row. Speculation adds only 6–16% because every drafted row brings its own experts. Tip `313e28943` (now production) lifts decode to 68 / 74 tok/s and removes the fallback, so the reserve is gone; PR #3453 (open) cuts reads of 0.2K–1.3K tokens by 36–51% here.

### KV formats and packs (Dec 20 bench)

| Candidate | Result |
| --- | --- |
| Qwen4 nvfp4 KV (vs int8) | +4% conversation, +6% prefill; 4-bit KV — adopt only after a long-context quality check |
| Mistral fp8 KV (vs int8) | no difference |
| Inkling fp8 KV (vs nvfp4, our pack) | −2% (noise); keep nvfp4 |
| Inkling official `NVFP4-MX8` pack (vs third-party all-NVFP4) | 4–17% slower, more experts in RAM; higher documented fidelity; staged |
| Qwen4 MXFP8 / STQ packs (community, single 5060 Ti) | 204 / 311 tok/s against NVFP4's 395 — not for speed |

### Context, concurrency and quality

- Qwen4 retrieved at ~488K tokens; 770K needed ~405 s TTFT. Flash-Next YaRN reaches 488K at ~477 s — not worth enabling.
- Qwen4 with 2–4 active 65K conversations: ~190–204 tok/s aggregate. Flash-Next 2–4 concurrent: ~45–47 aggregate.
- Pack defaults (1.0 / 0.95 / 20) are safe; the old "Focused" preset on Qwen4 produced a 138K-token loop. Qwen4 has no refusal-direction vector; the abliterated pack is the alternative. Quality of abliterated and Swift versus stock is unmeasured.
- Operator observation (uncontrolled): Flash-Next scores higher than Qwen4 on the autonomous visual/browser task. Mistral, Qwen4 and Gemma all read our shipping-label test image correctly; Inkling did not honour "exactly three lines" in a JSON invoice on either engine.
- Flash-Next IQ4_XS cost ~25–30% decode; removed with IQ3_XXS.

### Method

- A higher hit rate, acceptance or tok/s on one fixture is not a result; use time to a correct result on a real resumed turn, and confirm memory-sensitive changes on the serving path.
- Single-engine benches cannot show conversation-cache effects; cross-engine upgrades can invalidate parked state — check `restoring … failed` in the engine log after any drafter or KV change.
- Do not derive tok/s ceilings from bandwidth ÷ active parameters or GPU power. Basalt's probes report 25.4 GB/s RAM and 13.9 GB/s host-to-device here.
- Upstream moves fast (≈1400 commits between v0.7.2 and v0.10.0 in nine days). Build the release, `config check` + `doctor` with the install's own Python environment, then run the probe on the server path.

## Do not repeat

MTP for Qwen4 on 0.10+; `qfn_round_mul`, `mtp_rule=1`, `cum_scale`; `iq3s_exact_single` / `cpu_tail_weight` (~3%, noise); expert-cache decay/margin/global-allocation/best-fit as a speed lever; static or learned expert profiles; YaRN; Flash-Next IQ4_XS/IQ3_XXS; RAM-resident PLE for Qwen4; fp8 KV for Mistral or Inkling; Qwen4 MXFP8/STQ packs; KV/context/spec-depth sweeps without a new mechanism; compiler-flag and power-limit variants; Flash-Next tuning before the RAM is balanced.

## Our own patches

None are applied; production is unpatched upstream. The archived experiment branches and what became of them: [patch inventory](results/2026-12-21-patch-inventory.md). Still worth a re-test: `iq3s_exact_single` for Flash-Next after the RAM upgrade. Idea, not patch: lazy warm-up for model switches — measure the load-time split first.

## Further evidence

[results/](results/README.md) indexes the dated reports. Older Strata-era detail: [component knowledge base](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/15-subcomponent-knowledge-base.md), [host tuning](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/13-system-and-driver-tuning.md), [sampling history](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/25-sampling-policy.md).
