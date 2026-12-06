# Subsystem opportunities: what has beaten Basalt, and what is worth borrowing?

**Current priority (2026-12-06):** Basalt **v0.7.0** has now reached **62.3 aggregate tok/s** at three concurrent clients on Flash-Next, against the old v0.6.2 figure of 31.7 and capy-flash's 68.0 (different pack/conditions). **Do not port capy-flash's scheduler based on the v0.6.2 gap.** The two retained models have independent optimization tracks in [26](26-two-model-basalt-optimization-campaign.md); Flash-Next speculative regression and Qwen4's built-in DFlash2/PLE options take priority.

**Concurrency follow-up:** The comparison table below is **historic** and its 31.7 tok/s Basalt c=3 entry refers to **v0.6.2**. In **v0.7.0**, Basalt reached **62.3 tok/s** aggregate at three active synthetic requests; no current large scheduler gap has been isolated. Qwen4's parallel ceiling and both models' behavior with long simultaneous contexts remain unmeasured. See [27](27-concurrency-and-context-capacity.md).

**Review date:** 2026-12-06  
**Hardware:** Dell PowerEdge T350; Xeon E-2378, 96 GB DDR4, RTX 5060 Ti 16 GB, PCIe Gen4 x8.  
**Baseline:** Basalt v0.6.2, Qwen3.8-Flash-Next ISTA IQ3_S; the original engine comparison was measured before driver 620, while later Basalt reference results used driver 620 + `iommu=pt` + a kernel update.  
**Status:** Engineering assessment and proposed tests. **No port or new local benchmark has been executed for this document.**

## Executive assessment

**Yes:** some engine subsystems and settings performed better on this host than the corresponding *measured* Basalt configuration, or demonstrated a capability that Basalt has not yet matched under a comparable test. The most useful candidates are:

1. **Strata's DFlash2 and verification-window policy**, for higher one-client decode speed at warm long context.
2. **Strata's short-prompt CPU/GPU hybrid policy**, for sub-2K fresh tokens; first test whether Basalt's existing prefill policy already does as well with the new driver.
3. **capy-flash's concurrent verification/scheduling**, especially with **three active requests**, where the measured aggregate throughput gap is large.
4. **llama.cpp's warm resume latency** is a small observational lead, **not** an actionable port candidate yet.

**Do not assume that an entire engine must be forked to get these benefits.** First profile and tune current Basalt; only then port one isolated mechanism against the same model, weights and workload.

### Evidence classification

- **Local measured, comparable:** same model-source weights on the same host, with the documented date and environment.
- **Local measured, not isolated:** real measurement, but engine, pack, driver, scheduling or cache conditions differ.
- **Candidate mechanism:** a possible transfer; its improvement **has not been demonstrated in Basalt**.
- **Upstream available:** a named feature verified in an upstream release; installed v0.6.2 may differ.

## 1. Measured comparative evidence

| Subsystem / fixture | Other engine or implementation | Basalt measured reference | What it proves | Confidence for porting |
| --- | --- | --- | --- | --- |
| **Three concurrent decodes** | capy-flash v0.17.0: **68.0 tok/s aggregate** | Basalt v0.6.2: **31.7 tok/s aggregate** | capy best-system setup performed much better at c=3 on this host | **Promising, not same-pack / same-drafter comparison** |
| **Two concurrent decodes** | capy-flash: **58.7 tok/s aggregate** | Basalt: **56.5 tok/s aggregate** | Only **~4%** absolute aggregate improvement, despite capy's 1.26x gain relative to itself | **Weak evidence for port at c=2** |
| **338 new tokens, cold** | Strata tuned: **1.6 s** TTFT | Basalt: **2.2 s** TTFT | Strata won this pre-driver short-prompt case | **Outdated Basalt baseline; recheck after driver 620** |
| **938 new tokens, cold** | Strata tuned: **2.5 s** | Basalt pre-driver: **2.4 s**; post-upgrade: **1.28–1.29 s** | Basalt already faster under the current system | **Do not port without a new regression** |
| **Strata verify-window selection, 10K** | Fixed cost table: **46.6 → 52.3 tok/s**, +12% vs Strata adaptive | Basalt's verify-window policy not separately A/B tested | Fixed-cost decision was substantially better than measured-time adaptation *inside Strata* | **Implementation hypothesis, not +12% for Basalt** |
| **Strata DFlash2, 120K warm** | MTP **57.9 → 63.3 tok/s**, +9.3% | Basalt alternatives not tested with same drafter | DFlash2 helps Strata on long-context follow-ups | **Candidate if compatible drafter can be loaded/ported** |
| **Strata DFlash2, 65K warm** | MTP **61.6 → 66.5 tok/s**, +8% | No isolated Basalt comparison | Warm follow-up gains may persist | **Candidate, not transferable percentage** |
| **Warm 120K follow-up TTFT** | llama.cpp (Oct test) **1.00 s** | Basalt **1.11–1.47 s** in tested fixtures | A small latency lead in one historic test | **Too small / inconsistent to justify porting** |
| **Single-stream short decode** | llama.cpp (Oct) **62.4 tok/s** vs Strata **50.4** | Current Basalt after driver 620 measured about **63 tok/s** at 10K | llama.cpp's old win was against Strata, not current Basalt | **No established current advantage** |

**Important confounds:**
- capy-flash used a **different model distribution/pack**, drafting method, KV strategy and server behavior. Absolute c=3 improvement is real for *those systems*, not a controlled proof of scheduler-only improvement.
- The 338-token Strata/Basalt comparison predates the combined NVIDIA 620, IOMMU and kernel upgrade. Basalt's fresh-read times improved markedly afterward.
- DFlash2 and fixed speculative window are **two Strata-internal experiments**. Their speedups cannot be added together or promised for Basalt.
- The local agent's “Basalt wins every prompt shape” phrasing was too broad; the short 338-token case is a counterexample.
- A concurrency throughput result is not **per-agent time to correct answer**. Tool and vision incompatibilities can dominate actual usefulness.

Sources: [local engine comparison](results/2026-12-05-engine-comparison.md), [subcomponent knowledge base](15-subcomponent-knowledge-base.md), [system upgrade measurements](13-system-and-driver-tuning.md).

## 2. Candidate A — Port or reproduce speculative decoding improvements (P1, first code-level candidate)

### A1. DFlash2 versus MTP

Strata's local agent found that a smaller DFlash2 drafter improved warm 120K and 65K decode while using less VRAM; the 10K essay case was about equal. A separate capy-flash result showed that a poorer re-distilled MTP head could underperform despite having a comparable speculative mechanism.

**Basalt v0.6.2 limitation:** Its *Flash-Next model guide at tag v0.6.2* describes **MTP** and suffix drafting, and does **not** document a DFlash2 selection path for Flash-Next. This does **not** prove there is no code capable of accepting a DFlash2 pack, nor that all later Basalt releases lack it. Verify by inspecting the **installed binary's help, pack section inventory and source code at the exact tested commit**.

First collect:
- exact identity/version/hash and source of Strata's DFlash2 sidecar;
- Basalt IQ3_S pack's drafter section and loaded drafter according to startup log;
- acceptance by output type: **code, prose, structured tool arguments**, with long/short context;
- drafter compute time, verify compute time, rejected drafts, emitted tokens per window, peak VRAM, and expert slots displaced.

**Test sequence:** 
1. Measure Basalt `--spec 0` versus its supported MTP variants (window/depth and suffix drafting). Use *exactly the same* target weights and sampler; capture load-time headroom.
2. Test whether the DFlash2 artifacts can be packaged and executed on the selected Basalt release without code modifications. If not, characterize architecture and required conversion before choosing a port.
3. If portable, isolate a single DFlash2 loader/execution change in a branch. Keep an unchanged upstream build alongside it.
4. Run A/B/A or ABBA pairs over 10K, 65K and 120K warm code/tool traces and 1-client/2-client loads. Require exact or acceptable output distribution parity; standard speculative verification should not change the target model's sampling distribution.

**Potential benefit:** higher accepted tokens per verify step and/or lower drafter VRAM overhead. **Estimated local gain: unknown until measured.**

### A2. Verification-window policy

Strata's `STRATA_SPEC_FIXED=1` gave ~12% on one 10K decode fixture because noisy round-time measurements made the adaptive policy choose inefficient verify lengths when CPU/PCIe misses fluctuated.

Before porting this heuristic:
1. Find and instrument Basalt's window-selection implementation at the installed exact SHA.
2. Log requested depth, accepted length, window size, per-window verification time, draft time, and CPU miss/copy behavior.
3. Replay a set of captured window and acceptance traces *offline* under alternative fixed-length, table-driven and adaptive policies. Replay is only a **screening model**, not a full speed measurement.
4. Test the best two policies in Basalt with the same IQ3_S pack and no lossy routing settings. Measure token/s **and total agent time**.
5. Reject a fixed policy if its win is limited to one synthetic case or if it is worse with tool-call JSON, 120K context or two agents.

**Potential advantage:** localized scheduler change without changing the forward path. No assumption that the Strata environment variable maps to a Basalt option.

### A3. Do not conflate with approximate decoding

Basalt and Strata also expose output-changing features such as relaxed drafting, route prior or tail skipping. These are **not** equivalent to correct speculative verification, and must be tested as separate approximate-model conditions (or kept off entirely).

Upstream Basalt v0.6.2 reference:
- https://github.com/jesdga95/basalt/blob/v0.6.2/docs/models/qwen38-flash-next.md
- https://github.com/jesdga95/basalt/blob/v0.6.2/docs/configuration/index.md

## 3. Candidate B — Short-prompt CPU/GPU hybrid prefill (P0, tune before port)

Strata's CPU-share threshold study found a sharp **~2,048-new-token** transition on this Xeon: short chunks could avoid a fixed per-chunk PCIe streaming cost when more expert work stayed on CPU, whereas larger chunks favored GPU streaming.

Basalt already has a hybrid prompt path and a Flash-Next `prefill-cpu-share` option, and the local defaults were quite good. The post-driver result of **1.28 s for 938 tokens** is already better than Strata's earlier 2.5 s.

**Next measurements:** 338 / 512 / 938 / 1,473 / 1,767 / 2,047 / 2,465 / 4,009 tokens, both on cold prompts and attached to **50–146K cached histories**. Keep the model, driver, KV and conversation cache fixed. Report median/p95 TTFT and CPU/PCIe traffic.

**Investigate in order:**
1. Tune *supported* Basalt flags and cost-model parameters (see [Basalt tuning plan](19-basalt-flash-next-tuning-plan.md)); verify any `gguf-hybrid-cost` option against installed help and source before using it.
2. Check whether Basalt accounts for the **per-chunk fixed cost** of streaming all experts touched by a prompt, rather than treating copy cost as proportional only to fresh token count.
3. If the profiler shows a 1–2K transition cliff **still present on Basalt**, consider a minimal threshold/cost-model patch.
4. Reject a port if tuning reaches the same latency or if improvements are below repeatability noise.

**Decision bar:** >5% repeatable reduction in weighted TTFT over the observed real production distribution, and no significant 4K/120K regression. Since **78%** of turns have at most 1K new tokens, weight short turns heavily rather than optimizing one cold 16K case.

## 4. Candidate C — capy-flash concurrency scheduler (P1 conditional; high implementation cost)

**Evidence:** capy-flash scored **68.0 aggregate tok/s at c=3** versus Basalt **31.7**, but only **58.7 versus 56.5 at c=2**. capy-flash also ran **20–30% slower on one client** and refused `tool_choice: "required"` (HTTP 400); its expert-cache occupancy fell as context histories grew, with a 25-minute soak losing decode speed (40.2 → 35.1 tok/s).

**Hypothesis:** capy-flash's per-request draft windows, small depth under concurrency (`--draft-tokens 1`), and verifier scheduling can pack concurrent work more effectively than Basalt's c=3 implementation in this constrained 16 GB VRAM budget.

**Do not port a scheduler yet.** First:
1. Capture CatHerder's *actual* overlap histogram (fraction of wall time with 0/1/2/3+ decode requests, excluding tool and compile time). Sanitize client identifiers and prompts.
2. Replay the same timed arrival traces in current Basalt, current capy-flash and **updated Basalt** using each engine's best valid pack. Provide a separate same-weights comparison if possible.
3. Record **task finish time per agent**, aggregate accepted tokens/s, p95 queue wait, GPU expert residency, KV displacement, tool-call protocol failures, and long-session drift.
4. Determine whether the bottleneck is **per-slot KV allocation**, **verify-window batch packing**, **drafter depth**, **queued admission**, or **cache thrashing**. These require different code changes.
5. Only if a real 3+ simultaneous decode duty cycle exists and capy materially improves verified task completion should we implement an isolated batch scheduler or verifier packing change in Basalt.

**Gate:** target at least **15–20% gain in verified task completions per wall-clock hour** under representative 3+ client load, with no serious protocol/quality regression. This is a proposed decision threshold, *not* a measured expectation.

**Risk:** a high-effort port that loses Basalt's effective elastic expert/KV budget, parked conversation resume and strict `tool_choice: required` support is not acceptable.

## 5. Minor observation — llama.cpp cache and short decode

Historic llama.cpp results include **~1.00 s warm 120K resume**, slightly faster than Basalt's 1.11–1.47 s, and **62.4 tok/s short decode** versus **50.4 for Strata** in October.

The short-decode comparison was **not against the present post-upgrade Basalt**, which has subsequently reached ~63 tok/s. The resume difference is small, not a controlled isolated cache benchmark, and Basalt has stronger evidence for interleaved 5–6-history/picture restoration.

**Action:** preserve as background. Investigate only if Basalt shows a recurrent restore regression or a measurable p95 latency problem. Avoid copying llama.cpp's entire cache or KV implementation.

## 6. Current Basalt capabilities that should not be replaced

Already supported and locally successful:
- **Elastic GPU memory allocation between expert cache and KV**; fixed partitions can starve one side.
- **Parked conversation cache** explicitly configured at **16 GiB / six slots**; default-off was a tested regression (long history reread).
- **Dynamic GPU vision encoder** with no resident idle VRAM cost; 2,048 image-token budget passed the local screenshot suite.
- **Grammar-enforced tool calls** including `tool_choice: required`; keep the declared-tool contract for local code agents.
- **Conversation-following expert residency**; Basalt soak improved from ~50 to ~60 tok/s as caches warmed.
- **Fast large cold prompt prefill** versus tuned Strata; Basalt won 4K, 65K and 120K tested cold fixtures.
- **Int8 KV** as the established quality/capacity compromise; changed precision needs a new quality check.

Do **not** port Strata's learned expert-profile policy as a presumed optimization: two local attempts found worse cold hits/throughput or an incomplete activation. Do not borrow route-tail skipping for a like-for-like quality baseline. Do not set GPU memory reserve aggressively for <noise improvements.

## 7. Prioritized implementation and test backlog

| Order | Experiment | What to do now | Main success metric | Coding scope |
| --- | --- | --- | --- | --- |
| **P0** | **Current post-driver short-prefill curve** | Re-run 338–4K cold/warm and tune Basalt-supported hybrid controls | Weighted median and p95 TTFT | None or tiny |
| **P0** | **Speculative decode instrumentation** | Pin current Basalt version, identify loaded drafter and collect accept/time/VRAM logs | Time spent in draft and verify; avoidable waste | Instrumentation only |
| **P1** | **MTP/depth/suffix tuning** | Compare `--spec 0`, supported MTP depths and suffix behavior | Accepted tok/s + code/tool task completion | None |
| **P1** | **DFlash2 feasibility study** | Inspect Strata artifact and Basalt engine/pack format; make an isolated prototype only if compatible | Identical-weight warm context ABBA | Small-to-medium |
| **P1** | **Verify-window policy** | Record adaptive decisions and compare table/fixed offline and in engine | Repeated >5% relevant decode gain | Small |
| **P1** | **Real concurrency arrival trace** | Identify actual 3+ active decode fraction; rerun capy/Basalt with matched workload | Verified task finish time, p95 | None |
| **P2** | **Batch-scheduler patch** | Only after c=3 real agent win and identification of bottleneck | >15–20% useful throughput at c=3 | Large |
| **P3** | **llama.cpp cache borrowing** | Only if current Basalt restore p95 regresses | Warm restore p95 | Unclear |

**Parallel major decision:** the [Qwen4 cross-model test](18-qwen4-evaluation-plan.md) may remove the need for Flash-Next CPU-offload optimization. Do not freeze a model-specific fork until Qwen4 is evaluated. First compare current IQ3_S on the same newer Basalt build.

## 8. Required evidence from local agent

Refer to [evidence handoff](17-review-evidence-and-handoff.md). The following local files are especially useful for a port feasibility decision:

1. `/srv/strata/deploy/ENGINE-ALTERNATIVES-20261203.md` and `/srv/strata/deploy/UPGRADE-20261202.md`, sanitized, including exact benchmark commands and elapsed timing boundaries.
2. `/srv/strata/config/qwen38-iq3s.json`, `/srv/basalt/basalt_config.json` and Basalt launch script, sanitized; record exact effective flags and any lossy option.
3. `/home/herder/inference-tests/`: `decode_probe.py`, `prefill_probe.py`, `concurrent_probe.py`, `pair120k.py`, `soak_agent.py`, `engine_gates.sh`, and fixture metadata/hashes.
4. Exact **Strata DFlash2 pack/header/version**, hash and compatibility data; Basalt IQ3_S pack sections and active MTP drafter.
5. Basalt speculative-window and CPU/PCIe profiling: window size, accepted drafts, time in draft/verify, miss/transfer latency; prefer a short sanitized CSV of many turns rather than logs containing prompt text.
6. Captured **arrival and overlap histogram** from agent sessions, plus tool-call validity and pass/fail verifier results. Never commit private task inputs or API keys to the public repository.

## 9. Decision rules

A proposed port should meet all of:
- same target weights and engine build between changed and control paths, unless clearly labeled a **best-system** comparison;
- no regression in functional smoke, declared-tool calls, images and parked-conversation restoration;
- repeated benefit exceeding noise on **real** warm agent turns and at least one long-context test;
- no hidden quality-changing routing/sampling modifications;
- manageable maintenance burden relative to tracking current upstream.

If a small supported configuration change reaches the same speed as a custom fork, **prefer the supported configuration**.

## Sources

- Local: [engine comparison](results/2026-12-05-engine-comparison.md)
- Local: [subcomponent knowledge base](15-subcomponent-knowledge-base.md)
- Local: [system/driver tuning](13-system-and-driver-tuning.md)
- Local: [Basalt IQ3_S tuning plan](19-basalt-flash-next-tuning-plan.md)
- Upstream, pinned Basalt v0.6.2: https://github.com/jesdga95/basalt/blob/v0.6.2/docs/models/qwen38-flash-next.md
- Upstream, pinned Basalt v0.6.2 config: https://github.com/jesdga95/basalt/blob/v0.6.2/docs/configuration/index.md
- Upstream: https://github.com/Niko1221/Strata
- Upstream: https://github.com/ValerioDolci/capy-flash
- Upstream: https://github.com/ggml-org/llama.cpp
