# What we know

Local measurements unless stated otherwise. Figures describe the tested configuration, not universal engine properties. Keep observations separate from hypotheses. Update this file when new evidence changes a conclusion.

## Engine and models

- Basalt was selected for prompt latency, cache restoration and serving capabilities. Same-weight decode was broadly similar to Strata; capy-flash had interesting concurrency but different packs and tool limitations. [Engine comparison](results/2026-12-05-engine-comparison.md).
- Both Flash-Next and Qwen4 remain useful. Qwen4 is much faster locally on the tested workload; that does not establish equal quality on every task.
- The revised Qwen4 pack `09bc931b` replaced the previously installed `bf3508be` pack in production on 2026-12-08. On matched MTP8 tests it was +3.1% on a 10K prose decode (142.4 vs 138.1 tok/s) and +15.3% on strict structured output (218.2 vs 189.2 tok/s, 3/3 schema-valid in each arm). Production v0.7.0 validation returned valid JSON at 219.5 tok/s. The old pack and config are retained for rollback. [Result](results/2026-12-08-qwen4-revised-pack-promotion.md).
- Flash-Next speculative regression: v0.6.2 spec 4/8 = 60.86/61.24 tok/s; v0.7.0 = 56.58/53.27; tested upstream main `03e897d4` = 56.78/54.15. Plain decode remains ~49–51. Main improved acceptance and narrowed windows but throughput gains were within noise. Qwen4 MTP8 was 136.10 vs 134.88 tok/s; warm TTFT ~150–160 vs ~20–40 ms (whole-build observation). Both passed smoke checks. No rollout. [Regression](results/2026-12-07-basalt-v070-regression-and-build.md), [main validation](results/2026-12-08-basalt-main-quick-validation.md).
- Main already includes first-solo-graph admission (#1248, 8945de9c), separate MTP/DFlash2 acceptance tables, a prefill chunk cap fix and batch PCIe staging change. Do not recreate those patches. Local sampling logger is absent from tested upstream main.

## Workload, cache and prefill

- Most real turns add <=1K fresh tokens. Prefix reuse is critical: Flash-Next 120K cold TTFT ~53 s vs warm ~1.7 s. A 16 GiB / six-slot cache avoids expensive re-reads; historical RAM restore ~0.1–0.4 s vs disk ~6.5 s. Strata once lost a 146K picture conversation; Basalt restored picture histories in repeated tests. Check actual reuse before attributing a slow turn to kernels.
- Small prompt CPU/GPU hybrid prefill matters: historical Strata 4K read default CPU-share path was ~15.1 s vs 6.4 s. A threshold near 2K helped small fresh reads. Basalt's Flash-Next CPU share 0.6 is the current choice. Large cold reads can stream tens of GiB of expert weights per chunk; upstream chunk-cap fix is not priced by the warm 10K decode comparison.
- Vision: historical 1600x900 screenshot small-text probe improved from 2/4 at 300 image tokens to 4/4 at 2048; GPU encode ~0.1–0.3 s vs CPU ~2–6 s. Resident encoder competed for expert/prefill VRAM; dynamic vision avoids standing allocation. Results depend on model and encoder.
- Elastic expert/KV VRAM allocation is useful; historical Q4 KV degraded long-document quality, int8 is the known-good choice. Do not assume all max-context slots can fit simultaneously.

## Expert compute, transfers and host

- Flash-Next historical resident expert slots ~4200–4900 of 24576; 17–20% residency, warm hit rates ~72–81% (not all workloads). Higher hits correlated with faster decode; conversation-following residency helped soak throughput.
- Static frequency profiles beat an early coding-derived learned profile (cold hits ~67% to 59–61%, decode ~46 to 41 tok/s). Adaptive cache knob sweeps gave little benefit. Better prediction with new signals is still an open research question.
- Historical Strata PCIe miss fraction sweep favored 0.35 over auto 0.20 and 0.55; Basalt uses a different scheduler and fraction is not directly transferable. capy CPU-only prefill missed badly (~80 s for 8K); reducing worker count to seven was slower there.
- Driver 610→620 + IOMMU passthrough + kernel update together gave ~5.5% decode improvement and ~44% faster 938-token read; effects not isolated. Mixed kernel/userspace driver caused ~35 vs ~60 tok/s and NVML failure. GPU not power limited (~92/180 W during measured decode); governor already boosted ~4.1 GHz. No demonstrated benefit from reducing VRAM reserve, power tuning or extra compiler flags.
- PCIe measured ~7.7 GB/s. Historical aggregate RAM-read probe reported ~74 GB/s, above dual-channel DDR4-3200 theoretical 51.2 GB/s: do not interpret it as proven physical bandwidth. CPU compute, gather cost, memory traffic and GPU synchronization overlap; profile the critical path.
- [Historical component evidence](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/15-subcomponent-knowledge-base.md) and [host measurements](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/13-system-and-driver-tuning.md) contain the detailed older tests, not current settings.

## Speculation and concurrency

- Historical Strata fixed window cost table improved 10K decode 46.6→52.3 tok/s (+12%); DFlash2 improved 120K warm 57.9→63.3 and 65K 61.6→66.5. These are Strata results, not predicted Basalt gains. Draft vocabulary subset was non-repeatable; greater depth/acceptance alone does not imply faster completion.
- Qwen4 MTP8 won the general workload comparison over DFlash2/off. MTP4 sometimes helped fixed-length code. Direct PLE avoided ~10 GiB RAM for little latency cost; inflight 64/128/256/512 matched. [ABBA](results/2026-12-07-basalt-v070-focused-abba.md), [exploration](results/2026-12-07-basalt-v070-exploration.md).
- Four-client Flash-Next `qfn_round_mul=2` restored draft activity (69.6% acceptance versus zero offers in the control) but reduced short-prompt aggregate throughput from 59.4 to 54.6 tok/s. Recovered acceptance did not justify the added verifier work on this host. [Result](results/2026-12-08-qwen4-revised-pack-promotion.md).
- Qwen4 at 65K histories: 2/3/4 active ~190/197/204 aggregate tok/s; individual rate falls to ~53–58 at four. No observed preemption in that run. Three may suit interactive use better.
- Flash-Next 2–4 concurrent 65K histories ~45–47 aggregate tok/s, with width-one verify and sparse/no drafts in c=4 trace. Short synthetic c=3 reached 62.3 aggregate on v0.7.0; old v0.6.2 ~31.7 result is obsolete as a reason to port a scheduler. [Concurrency](results/2026-12-07-basalt-v070-long-history-concurrency.md).
- Qwen4 retrieved beginning/middle/end at ~488K tokens; 770K took ~405 s TTFT and ~986K was refused by KV pool. Flash-Next YaRN retrieved ~488K, TTFT ~477 s; not worth enabling for routine use. [Qwen4 context](results/2026-12-07-basalt-v070-qwen4-context.md), [YaRN](results/2026-12-07-basalt-v070-flash-yarn.md).

## Quality and client behavior

- IQ3_S remains Flash-Next reference: UD-IQ3_XXS did not repeat older speed advantage on v0.7.0; UD-IQ4_XS cost ~25–30% decode and ~10 GiB RSS with no demonstrated task-quality benefit in screening. [Quantization](results/2026-12-07-basalt-v070-flash-quantization.md).
- Pack defaults currently 1.0/0.95/20. Old Flash-Next Focused 0.3/0.9/20 worked well on some agent/visual tasks; applying it to Qwen4 caused a 138K-token loop. Do not generalize a preset across models. Historical declared-tool MAF suite 21/21 strict; Pi codemode 0–2/5 across sampling profiles. Sampling alone did not solve tool emission. [Sampling history](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/25-sampling-policy.md).
- Operator observed Flash-Next Focused visual/browser score 131, Qwen4 high up to 125 but often ~100; Qwen4 Focused+xhigh triggered compaction. Not a controlled quality ranking. Check reasoning effort propagation, actual emitted reasoning, parser, history and compaction before blaming weights. Preserve the autonomous visual task if using it for comparison. [Original observations](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/28-qwen4-reasoning-behavior-and-log-review.md).
- Upstream Qwen4 parser fix 650e475a (#1391) handles real calls opened within thinking; tested main includes it. A lost call can look like poor reasoning. No proof this caused the visual-score variation.
- Historical protocol checks: Basalt and Strata support required tool choice; tested capy refused it. Tool-call correctness and actual task completion matter more than token rate.

## Limits of the Dec 8 cost model

The [outside review](DeepSeek-Review-20261208.md) is useful for selecting hypotheses, but it contains no new measurements. Do not treat its estimates as established hardware limits.

- **Qwen4:** the reported ~273–285 tok/s retrieval rates use speculative decoding; the 10K essay measured 102.8 tok/s without drafting and 136.7 with MTP8. Verification reuses weights across rows, and the model has mixed precision, PLE and other costs. Dividing nominal VRAM bandwidth by 3B active parameters at 4.5 bits is not a valid universal bound on emitted tok/s. Further gains are possible; actual headroom is unknown.
- **Flash-Next:** host-side expert work is a strong candidate bottleneck, supported by the hit-rate/decode relationship and limited resident experts. The proposed 75–80% host share and 200 tok/s all-resident estimate are not measured. CPU, GPU and transfers overlap; low GPU power is not a measure of idle time. Use critical-path timings to establish the exposed cost.
- **Pruning:** GSQ-RCO Coder reduces total routed weights 46.8→23.42 GiB, but still selects ten experts per token. It does not halve per-expert weight bytes or active expert arithmetic. Improved residency and changed routing may reduce miss count and prefill union size; quality, actual RSS and speed must be measured. The proposed 30–60% gain is not an established prediction.
- **Warm TTFT:** the improvement on tested main is a whole-build result. It cannot be attributed to #1248 alone, nor is the -0.9% Qwen4 decode difference evidence of a real regression. Consider the actual task-latency benefit separately from throughput.
- **Model swaps:** the recorded load times (~85–90 s Flash-Next, ~44 s Qwen4) are real; frequency and stage costs are not established here. Basalt RAM parking retains process and model state plus suspended GPU state, subject to free-RAM guards; pack size alone cannot establish feasibility. A smaller pack could open this option.
- **PCIe miss split:** Strata's optimum is not transferable to Basalt; verify that the relevant path and control exist before trying it. No established Basalt optimal split or proof of unshared expert fetches across verify rows.

## Further evidence

[results/](results/) retains dated reports and numeric CSVs. For source details, see the [archived research index](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/README.md), [sources](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/09-sources.md) and [subsystem review](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/23-subsystem-porting-opportunities.md). These are evidence shelves, not active priorities. See [IDEAS.md](IDEAS.md) for open hypotheses.
