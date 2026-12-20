# What we know

Local measurements unless stated. Figures describe the tested configuration, not universal engine properties. Observations and hypotheses are kept separate.

## What worked — adopted, with evidence

- **Basalt as the engine** (Dec 5): chosen over Strata, llama.cpp, exllama/tabbyAPI and capy-flash for prompt latency, conversation-cache restoration and serving features; same-weight decode was broadly similar to Strata. [Comparison](results/2026-12-05-engine-comparison.md).
- **Revised Qwen4 NVFP4 pack `09bc931b`** (Dec 8): +15.3% on strict JSON (218 vs 189 tok/s, 3/3 valid), +3.1% prose, higher draft acceptance. [Result](results/2026-12-08-qwen4-revised-pack-promotion.md).
- **Qwen4 serving settings**: int8 KV, MTP spec 8, four slots, 524288 context, direct PLE (saves ~10 GiB RAM for no latency cost). MTP8 beat DFlash2/off on the general workload; 2/3/4 active 65K conversations reach ~190/197/204 tok/s aggregate. [ABBA](results/2026-12-07-basalt-v070-focused-abba.md), [concurrency](results/2026-12-07-basalt-v070-long-history-concurrency.md).
- **Conversation cache**: 16 GiB RAM / six slots / 32 GiB disk per model. Flash-Next 120K cold TTFT ~53 s vs ~1.7 s warm; Basalt restored image histories where Strata lost them. Prefix reuse, not kernels, decides most resumed turns.
- **Dynamic vision with GPU encode**: small-text screenshot probe 2/4 → 4/4 at 2048 image tokens; encode ~0.1–0.3 s on GPU vs 2–6 s on CPU, without a standing VRAM allocation.
- **Host tuning**: driver 610→620 + `iommu=pt` + kernel update gave ~5.5% decode and ~44% faster prompt read (effects not isolated). A mixed kernel/userspace driver cost ~35 vs ~60 tok/s — reboot after driver upgrades. No gain from power tuning, VRAM-reserve changes or compiler flags.
- **Page-locked parked conversations** (Basalt ≥ 0.7.3): needs `LimitMEMLOCK=infinity` on the engine process. With the default 8 MiB limit, restores fell back to pageable RAM and TTFT reached 35–99 s on long resumed turns ([Dec 15 snapshots](results/v073-cache-policies-2026-12-15/README.md)). The systemd unit sets it; a hand-started engine does not have it.
- **New models on unpatched upstream v0.9.0 → v0.10.0** (Dec 17–20): Inkling-2-Mini (all-NVFP4, nvfp4 KV, 262K) loads in ~22 s and decodes 116–140 tok/s; Mistral-5-Nano runs vision at 262K with int8 KV in ~60 s load and 62–70 tok/s; Qwen4 abliterated and Swift-Qwen4 added as extra Qwen4 variants. [Result](results/2026-12-20-v080-to-v0100-new-models.md).
- **Upstream only**: every local research patch was retired by Dec 18. Build the release tag with `qwen4exp;inkling2;mistral5`; validate with `basalt config check`, `basalt doctor`, one smoke request per model.

## What we learned

### Flash-Next is host-bound

- Only ~4.3–4.8K of 24,576 expert slots (~9 GiB of 46.8 GiB routed weights) fit in VRAM. Warm hit rates are 60–70% in normal traffic (72–81% best case); real-traffic decode has been **40–56 tok/s on every build since v0.7.0**, across spec 4/8, three upstream releases and every cache policy tried.
- Spec depth 4 vs 8 made no useful difference. Upstream fixes after 0.7.0 raised acceptance (62→67%) and narrowed windows but tok/s stayed flat; the v0.6.2 10K-essay figure of 60.9 tok/s was never recovered on any later build. [Regression](results/2026-12-07-basalt-v070-regression-and-build.md), [main validation](results/2026-12-08-basalt-main-quick-validation.md).
- `k8v5` KV was switched in on Dec 10 to leave more VRAM for experts. No controlled A/B was recorded; treat it as unvalidated.

### Expert-cache policy: traffic is not the bottleneck

The [offline simulator](results/expert-cache-simulation-20261213/README.md) replays our ordered route traces and reproduces observed hit rates (±0.06 pt) and traffic (+7.5%). It predicted, and live traces confirmed:

| Change | Adaptive H2D bytes | Hit rate | Live decode |
| --- | ---: | ---: | ---: |
| Upstream default (decay 0.85, margin 1.5) | baseline | 63.7% (trace) | 52–56 tok/s |
| `adapt-decay 0.98` | −24% | 67.2% | 52–56 tok/s |
| + promotion margin 3 / 4 | −42% / −51% | ≈ neutral | 52–56 tok/s |
| Equal-size global allocation / best-fit | −53% vs default | +0.8 / +0.05 pt vs equal-size | 52–56 tok/s |

So adaptive swap traffic is already overlapped; cutting it does not speed up decode. [Traces](results/expert-cache-decay098-2026-12-13/README.md), [live runs](results/README.md#expert-cache-policy-runs), [v0.7.3 slot-swap replay](results/expert-cache-validation-20261215/README.md).

- Static and learned frequency profiles are **worse** than the adaptive tier: held-out 57.3% vs 64.9% row hits. This explains the earlier Strata learned-profile loss; do not replace the adaptive tier with a static profile.
- A future-aware oracle reaches 85% hits but plans 3.7× more moves: real headroom needs *prediction* of near-term reuse, not a better eviction rule.
- Best-fit across slot sizes adds fragmentation for no gain; equal-size is the simpler reference. One `tier_rank_test` fixture fails for best-fit in the archived branch.
- The exposed cost sits elsewhere: CPU expert compute, worker balance, gather and synchronization. Profile one warm turn's critical path before any new cache work. GPU power (~92 W of 180 W) does not measure idle time.

### Context, concurrency and quality

- Qwen4 retrieved at ~488K tokens; 770K needed ~405 s TTFT and ~986K was refused. Flash-Next YaRN reaches 488K at ~477 s TTFT — not worth enabling. [Qwen4](results/2026-12-07-basalt-v070-qwen4-context.md), [YaRN](results/2026-12-07-basalt-v070-flash-yarn.md).
- Flash-Next with 2–4 concurrent 65K histories gives ~45–47 tok/s aggregate with width-one verify. Four clients: `qfn_round_mul=2` restored drafting (69.6% acceptance) but lowered aggregate throughput 59.4→54.6 tok/s.
- Pack defaults (1.0 / 0.95 / 20) are safe. The old Flash-Next "Focused" preset (0.3 / 0.9 / 20) applied to Qwen4 produced a 138K-token loop; do not generalize presets across models. Tool-call correctness matters more than token rate; upstream parser fix #1391 (calls opened inside thinking) is in all current builds.
- Operator observation (uncontrolled): Flash-Next scores higher on the autonomous visual/browser task (131) than Qwen4 (100–125). Qwen4 has no refusal-direction control vector (different geometry); the abliterated pack is the available alternative. Quality of the abliterated and Swift packs versus stock is **not yet measured**.
- Flash-Next IQ4_XS cost ~25–30% decode and ~10 GiB RSS for no shown quality gain; UD-IQ3_XXS repeated no advantage. Both packs were deleted Dec 20. [Quantization](results/2026-12-07-basalt-v070-flash-quantization.md).

### New models

- **Mistral-5-Nano**: fresh prompt reads run at only 440–2900 tok/s, so TTFT is seconds even for 5–30K prompts; cached prefixes restore fast (0.1–0.9 s). Upstream changed Mistral prompt staging after v0.10.0 (`fix/mistral5-prompt-workspace`, #3273). Residency at 262K is 2.58K/14.8K experts. Image + tool-result handling had upstream fixes in 0.9.x; the `the prompt and its images do not match` error seen from a client was client-side (direct OpenAI/Responses/Anthropic image requests passed).
- **Inkling-2-Mini**: context trades directly against residency (131K: 66% of experts in VRAM; 262K: 51%; 524K: 23%). It is the fastest model to load (~22 s) and a strong candidate for short/tool turns.
- **Swift-Qwen4** showed the highest draft acceptance (83%) and decode (224 tok/s) in traffic; abliterated the lowest (66–69%, 170–183 tok/s).

### Method

- A higher hit rate, acceptance or tok/s on one fixture is not a result: the Dec 12–15 runs showed +3 pt hits with zero decode change. Use time to a correct result on a real resumed turn.
- Do not derive tok/s ceilings from bandwidth ÷ active parameters or from GPU power; the Dec 8 outside review's cost model was a hypothesis, and its predicted limits were not borne out.
- Basalt's own probes report ~13.9 GB/s host-to-device and ~26 GB/s RAM on this host; our older 7.7 GB/s figure used a different method. Measure before modeling.
- Upstream moves fast (≈1400 commits between v0.7.2 and v0.10.0 in nine days). Re-test a release with one smoke per model and a real workload rather than porting old patches.

## Do not repeat

`qfn_round_mul`, `mtp_rule=1`, `cum_scale` sweeps; `iq3s_exact_single` / `cpu_tail_weight` (~3%, inside noise); expert-cache decay/margin/global-allocation/best-fit as a speed lever; static or learned expert profiles; YaRN; Flash-Next IQ4_XS/IQ3_XXS; RAM-resident PLE for Qwen4; KV/context/spec-depth sweeps without a new mechanism; compiler-flag and power-limit variants; restoring draft width under concurrency without a new explanation.

## Further evidence

[results/](results/README.md) indexes the dated reports. Older Strata-era detail: [component knowledge base](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/15-subcomponent-knowledge-base.md), [host tuning](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/13-system-and-driver-tuning.md), [sampling history](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/25-sampling-policy.md).
