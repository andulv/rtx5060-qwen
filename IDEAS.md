# Research opportunities

These are questions and starting points, not a ranked backlog. Pursue a new idea if it has greater potential. Combine compatible changes to screen them quickly. No mandatory test matrix.

## Current research direction — Dec 8

The [outside review](DeepSeek-Review-20261208.md) and our follow-up agree on the direction: reduce the work and data movement, identify the actual critical path, and look for large gains in useful task completion rather than small changes in synthetic token rates. The review's numerical cost model is a hypothesis, not measured evidence; see [KNOWLEDGE.md](KNOWLEDGE.md#limits-of-the-dec-8-cost-model).

### High-value opportunities

- **Revised Qwen4 MTP pack:** check the installed hash. If it is old, compare the new pack on one representative structured/code task. This is a cheap opportunity to benefit from better draft weights without changing the engine. Do not assume Qwen4 is at its hardware limit.
- **Pruned Flash-Next Coder:** fewer total expert weights may increase VRAM cache coverage, reduce host traffic and lower RAM use. The same ten experts are still selected per token; a cache miss is not intrinsically half as expensive. Test actual coding correctness, latency and memory use. Keep the general-purpose/vision pack available. No predicted speedup is guaranteed.
- **Understand Flash-Next's critical path:** capture one representative warm turn (for example, a long-history agent continuation) with existing timing tools. Separate GPU work, CPU expert work, PCIe transfer, draft/verify and synchronization; identify overlap and exposed waits rather than adding concurrent times. Check the extent of expert reuse across verify rows and whether unused GPU capacity can hide host work. This observation can guide new ideas, including expert-major batching, improved placement, prefetch from draft routing, compressed weights or better CPU/GPU scheduling. Check what the current code already does before prototyping.
- **Model load and switching:** determine whether swaps are a real user-visible cost from available logs/metrics. If relevant, profile one slow load (disk reads, pack preparation, allocation, upload, graph capture). The smaller Coder pack may make RAM parking of another model practical; measure actual resident and parked state, KV/cache requirements and free RAM, not the sum of pack file sizes. Basalt already has [model-cache-mib](https://github.com/andulv/basalt/blob/03e897d4d5534075733607eddce2e04832d4c213/docs/configuration/models.md#parking-models-in-ram). Consider selective routing or smaller resident helpers only if this improves useful completion time including swaps and retries. Both current models remain useful.
- **Warm Qwen4 latency:** the tested main reduced warm TTFT in one fixture from ~150–160 ms to ~20–40 ms, with decode variation inside noise. This deserves consideration on its own merits. A one-active-slot comparison with max-running 1 vs 4, or a short real agent turn, may clarify the mechanism and value. No need to recover the Flash-Next spec regression before considering an independent useful improvement. Preserve needed concurrency and local sampling logging, and obtain approval for any production change.

These leads are deliberately not a queue. Select work according to potential benefit, available evidence and the operator's workload. Existing experimental knobs are optional diagnostics. New research directions can supersede these leads.

### Evidence and stopping rules

Use time to a correct result, including waiting, tools and retries, where it is meaningful. For a kernel or load hypothesis, use the relevant stage metric. A fixed 65K transcript is useful for some questions, not a universal benchmark. Refresh workload estimates from available telemetry when needed; no mandatory collection period. Do not spend time resolving differences inside normal variation unless they matter to a real decision. One informative comparison may be enough to select the next experiment; repeat only promising or decision-sensitive results. Avoid more routine spec-depth/PLE/context sweeps and compiler variants without a new mechanism or workload. A meaningful latency or quality improvement need not also improve decode rate.

## Reduce the work, not just the cost of a kernel

- **Expert traffic:** can routing history, semantic locality or inexpensive predictors place the right experts in VRAM before use? Can compressed representations, pruning, repacking, sharing or layer-aware placement reduce bytes moved? Study other engines and new MoE methods. Earlier learned profiles failed; new predictive signals may change the result.
- **CPU/GPU cooperation:** investigate critical-path overlap, CPU SIMD kernels, parallel execution of expert work, scheduling and prefetch. Estimate possible gain before spending time on micro-tuning. Our PCIe and memory limits are specific to this host.
- **Speculation:** investigate new drafter architectures, better draft weights, draft/verify scheduling and useful accepted tokens per round. Historical fixed-window Strata gain and Flash-Next v0.7.0 regression suggest opportunities. Main already includes several fixes. Existing solo `mtp_rule=1` is a cheap experiment, not a prerequisite.
- **Concurrency and cache:** can we preserve speculative width across requests, share work or avoid unnecessary prefix reconstruction? Optimize actual queue wait and completion, not just aggregate synthetic tok/s. A slow resumed turn with unexpectedly low reuse may offer a much larger gain than a kernel change.
- **Quality and new capabilities:** evaluate improved packs, training/LoRA, precision, pruning, multimodal approaches or alternative architectures. Quality should be judged on real tasks; a different pack changes the model and is not an isolated engine improvement. Research need not be confined to the two production models.

## Technical reference for available candidates

- Qwen4 NVFP4 pack revised without filename change: recorded Dec 5 hash bf3508be, Dec 6 82d6bdee (n-gram rounding), Dec 7 09bc931b (new MTP weights, requires >=0.7.0). Publisher reports 5090 gains, especially structured output (636→1052 tok/s); not a prediction for our GPU. Check actual installed hash; compare one useful task with the revised pack. A Dec 5→7 comparison changes both target and drafter.
- Flash-Next pruned GSQ-RCO Coder pack cuts routed weights 46.8→23.42 GiB while still selecting ten experts/token. More cache coverage may help; quality and local speed are unknown. [Pack](https://huggingface.co/knoopx/Qwen3.8-Flash-Next-GSQ-RCO-Coder-Basalt), [source model](https://huggingface.co/ISTA-DASLab/Qwen3.8-Flash-Next-GSQ-RCO-Coder-GGUF).
- Qwen4 EXL3 6.08-bpw recipe is a possible quality comparison, but loses MTP and requires conversion. No established local advantage.
- Parser fix #1391 can be investigated with a sanitized reply and no GPU if there is evidence of missing calls. Long cold prefill chunk fix 1189d31a is also already in tested main.
- [Basalt experimental branch](https://github.com/andulv/basalt/tree/experiments/rtx5060-20261208): runtime knobs for batch round budget (`qfn_round_mul`), single-row IQ3_S (`iq3s_exact_single`), CPU worker partition (`cpu_tail_weight`), slot cap, and deferred CUDA warmup. No documented GPU validation as of this snapshot. Use a single build where possible. Round multiplier may help width-one concurrency; slot cap alone cannot overcome the round-wide clamp and is bypassed by the draft-cost branch. Warmup flags target load/first answer, not steady-state decode.
- Upstream already uses mapped int8 draft head rows for Qwen4 subset packs. Do not implement a duplicate based on stale documentation.

More detail and original source links: [Dec 8 research review](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/research-2026-12-08.md), [component porting review](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/23-subsystem-porting-opportunities.md), [code-gain candidates](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/31-basalt-code-gain-candidates-2026-12-08.md). These are reference material, not instructions.

## When to move on

If a cheap experiment shows no meaningful signal, park it and explore something else. Revisit a negative result if a new mechanism, model or workload changes the premise. Do not spend hours proving a negligible difference.
