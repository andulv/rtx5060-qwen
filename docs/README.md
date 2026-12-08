# RTX 5060 Ti / Qwen inference research

**Research snapshot:** 2026-12-06  
**Status:** **Both Flash-Next IQ3_S and Qwen4-35B-A3B NVFP4 are retained in Basalt v0.7.0.** The current work is separate optimization of each, not choosing one model. Current sampling comes from pack defaults; the performance campaign begins after the existing Mensa/browser test runs have ended.  
**Target:** one NVIDIA RTX 5060 Ti 16 GB, Intel Xeon E-2378 (8C/16T), 96 GB DDR4, Linux/CUDA, principally Qwen3.8-Flash-Next IQ3-class inference.

This documentation collects the working context, source-code research, upstream engines, proposed single-machine engine fork, benchmark protocol, experiments, risks, and decision criteria. It is a **research and execution plan**, not a claim that a custom engine already outperforms upstream.

## Current agent handoff — read this first

**Current next action (2026-12-08):** The [latest-main quick validation](results/2026-12-08-basalt-main-quick-validation.md) built unmodified upstream `main` and completed the controlled smoke/performance checks. Result: **INCONCLUSIVE**, so the next action is a focused repeat or a separate issue #1248 branch, not a manual Pi handoff or production rollout. Follow [30](30-basalt-main-upgrade-quick-validation-and-pi-handoff.md) and preserve the unmodified-main evidence first.

**After the ongoing visual Mensa/browser tests finish**, follow [26 — two-model Basalt optimization campaign](26-two-model-basalt-optimization-campaign.md), [27 — concurrency and context capacity](27-concurrency-and-context-capacity.md), [28 — Qwen4 reasoning log review](28-qwen4-reasoning-behavior-and-log-review.md) and the [current execution brief](21-agent-execution-brief.md). Tune Qwen4 drafting/PLE and recover Flash-Next's v0.7.0 single-stream decode; then tune each model's prefill/cache/concurrency. **Not in scope:** selecting a single model, retesting the extreme nondefault-sampling incident, model-router swap cost. Historical plans below remain for reference only.

## Reading order

1. [Hardware, workloads, and constraints](01-hardware-and-workloads.md)
2. [Inference-engine landscape and current findings](02-engine-landscape.md)
3. [Code review: lessons from Qe versus Strata and Basalt](03-qe-code-review.md)
4. [Proposed custom engine fork and architecture](04-engine-architecture.md)
5. [Benchmark and profiling protocol](05-benchmark-plan.md)
6. [Prioritized experiment backlog](06-experiment-backlog.md)
7. [Model packaging, quantization, and quality](07-model-and-quality.md)
8. [Roadmap and local-agent handoff](08-roadmap-and-handoff.md)
9. [Research sources and provenance](09-sources.md)
10. [Benchmark result template](results/TEMPLATE.md)
11. [Additional web research: high-value findings (2026-12-05)](10-additional-research-2026-12-05.md)
12. **[Priority: Qwen4-35B-A3B day-one assessment (2026-12-05)](11-qwen4-day-one-assessment.md)**
13. [Qwen4-35B-A3B performance expectations on RTX 5060 Ti (2026-12-06)](12-qwen4-performance-expectations-2026-12-06.md)
14. [System and driver tuning — measured (2026-12-06)](13-system-and-driver-tuning.md)
15. **[Deployment runbook — current production state (2026-12-06)](14-deployment-runbook.md)**
16. [Decision record: upstream base selection](adr/0001-engine-base.md)
17. **[RESULTS: engine comparison, Strata vs Basalt vs capy-flash (2026-12-05/06)](results/2026-12-05-engine-comparison.md)**
18. **[Sub-component knowledge base — measured findings for porting (2026-12-06)](15-subcomponent-knowledge-base.md)**
19. **[Research priorities — what to test next (2026-12-06)](16-research-priorities.md)**
20. **[Basalt v0.7.0 upgrade — measured findings (2026-12-06)](24-basalt-v0.7.0-upgrade.md)**
21. **[Sampling policy — presets, defaults, and why (2026-12-06)](25-sampling-policy.md)**
22. **[Review, requested local evidence, and handoff](17-review-evidence-and-handoff.md)**
23. **[Qwen4-35B-A3B evaluation plan](18-qwen4-evaluation-plan.md)**
24. [Current Basalt Flash-Next IQ3_S tuning plan](19-basalt-flash-next-tuning-plan.md)
25. [Driver, IOMMU, and DRAM bandwidth validation](20-driver-iommu-and-memory-validation.md)
26. **[Local-agent execution brief](21-agent-execution-brief.md)**
27. **[Flash-Next quantization: IQ3 vs IQ4 and other alternatives](22-flash-next-quantization-options.md)**
28. **[Subsystem opportunities: which competing components performed better than Basalt?](23-subsystem-porting-opportunities.md)**
29. **[Current two-model Basalt optimization campaign — START AFTER MENSA](26-two-model-basalt-optimization-campaign.md)**
30. **[Concurrency and context capacity — Basalt v0.7.0](27-concurrency-and-context-capacity.md)**
31. **[Qwen4 autonomous reasoning behavior — operator log review](28-qwen4-reasoning-behavior-and-log-review.md)**
32. **[Production tuning profile applied 2026-12-07](29-production-tuning-profile-2026-12-07.md)**
33. **[Basalt latest-main quick validation and manual Pi handoff (2026-12-08)](30-basalt-main-upgrade-quick-validation-and-pi-handoff.md)**
34. **[Basalt code-gain candidates after latest-main validation](31-basalt-code-gain-candidates-2026-12-08.md)**

## Action documents (2026-12-06)

**Operator log-review handoff:** [28 — Qwen4 autonomous reasoning behavior](28-qwen4-reasoning-behavior-and-log-review.md) records the new browser/Mensa observations (Flash-Next Focused performs well; Qwen4 often finishes fast with ~100, but has reached 125 in 7–8 minutes; Qwen4 Focused/xhigh caused compaction). The operator will inspect existing reasoning/token/tool/compaction logs. **Do not change screenshots, the browser-agent's minimal instructions, or model settings in order to test this hypothesis.** A higher-precision Qwen4 pack and experimental recurrence adapter are possible *later* investigations, not established fixes.

**Campaign results (2026-12-07):** [initial exploration](results/2026-12-07-basalt-v070-exploration.md), [focused ABBA drafter testing](results/2026-12-07-basalt-v070-focused-abba.md), [long-history and task checks](results/2026-12-07-basalt-v070-long-history-and-quality.md), [long-history concurrency](results/2026-12-07-basalt-v070-long-history-concurrency.md), [Flash-Next quantization](results/2026-12-07-basalt-v070-flash-quantization.md), [Qwen4 context capacity](results/2026-12-07-basalt-v070-qwen4-context.md), [Flash-Next YaRN](results/2026-12-07-basalt-v070-flash-yarn.md), and [v0.6.2/v0.7.0 build regression](results/2026-12-07-basalt-v070-regression-and-build.md). Sanitized CSV data accompanies the [initial](results/2026-12-07-basalt-v070-exploration.csv) and [focused](results/2026-12-07-basalt-v070-focused-abba.csv) runs. These are measured data points, not a final acceptance decision.

The [concurrency and context study](27-concurrency-and-context-capacity.md) records the Basalt v0.7.0 Flash-Next c=2/3 throughput gains (56.8/62.3 aggregate tok/s), the unknown long-context saturation and unmeasured local Qwen4 multi-client throughput. It specifies 1–8 client load tests, shared KV-pool/preemption metrics, Qwen4's optional **512K/1M native** context trials and separate Flash-Next YaRN experiments. No extended-context test has been claimed complete.


The [subsystem porting opportunities assessment](23-subsystem-porting-opportunities.md) compares *measured* Strata, capy-flash and llama.cpp subsystem results against Basalt, separates confounded cross-engine benchmarks from isolated gains, and specifies which mechanisms to tune, profile or consider porting. In particular: Strata DFlash2 / fixed verify windows, Basalt short-prefill behavior, and capy-flash's c=3 concurrency.


The [quantization alternatives review](22-flash-next-quantization-options.md) records measured IQ3_S/UD-IQ3_XXS/UD-IQ4_XS performance, external fidelity evidence, Mugearite hybrid, NVFP4, GSQ-RCO Coder and Gyro-L, plus a staged test plan. Quality improvements over the current ISTA pack remain unverified.


Use the **[current local-agent execution brief](21-agent-execution-brief.md)** and **[26 — active two-model campaign](26-two-model-basalt-optimization-campaign.md)**, not the old model-selection sequence. It links the [evidence handoff](17-review-evidence-and-handoff.md), [Qwen4 trial](18-qwen4-evaluation-plan.md), [Basalt IQ3_S tuning](19-basalt-flash-next-tuning-plan.md), and [reboot-based driver/IOMMU and DRAM tests](20-driver-iommu-and-memory-validation.md). The host is development/staging; reboots are acceptable. None of these new experiments is claimed complete.

## Priority change (2026-12-05)

**Qwen4-35B-A3B was announced on 2026-12-04.** It has a single-RTX-5060-Ti deployment path via Strata Compact and Basalt NVFP4. **Compare model quality and agent wall time before selecting the custom-engine base.** See [Qwen4 assessment](11-qwen4-day-one-assessment.md).

## Current working position

**Update 2026-12-06: the local results have arrived.** See [RESULTS: engine comparison](results/2026-12-05-engine-comparison.md):

- **Basalt v0.6.2 with the locally converted ISTA-IQ3_S pack improved most measured cold-prompt latency cases relative to tuned Strata on the same source weights** (Class A: 4K TTFT −33 %, 120K cold −13 %, decode equal, same RAM/VRAM) and passed every quality gate plus a 40-minute agent soak with 0 errors. The conversation-resume failure observed on Strata did not reproduce. **Deployed as production** ([runbook](14-deployment-runbook.md)).
- **capy-flash increased aggregate throughput in concurrency tests** (1.26× over its own one-client run at 2 clients; only ~4% higher aggregate than Basalt c=2 in the recorded tests; 68 tok/s at 3) at a 20–30 % single-stream cost and a `tool_choice: required` incompatibility — kept as a reference install, not production.
- The combined driver/IOMMU/kernel round added a further **+5.5 % decode and −12 % 120K TTFT** (individual causes unisolated) ([measured](13-system-and-driver-tuning.md)).
- **Superseded:** Both Qwen4 and Flash-Next are retained. The current decision is the best **per-model performance configuration**, not which model survives. Follow [26](26-two-model-basalt-optimization-campaign.md).

Standing principles:

- **Do not start from scratch.** Prefer a narrow, measurable fork of whichever upstream engine wins the relevant tests. Preserve parity tests and upstream history; remove unsupported targets only after profiling establishes what is unnecessary.
- Prioritize **CPU-worker tuning, memory/PCIe behavior, expert placement, cache stability and 1–2 request scheduling** before rewriting kernels.
- Treat alternate quantization/model packs as a **separate quality/performance experiment**, not an apples-to-apples engine comparison.

## Evidence labels used throughout

- **Verified in source**: a cited implementation or first-party documentation states the feature.
- **Upstream-reported**: a benchmark claim by project authors or community members; not measured on this server.
- **Operator preliminary**: user/local-agent observation awaiting a controlled report.
- **Hypothesis**: a testable performance idea, *not* an established win.
- **Decision pending**: blocked on comparable benchmark or quality results.

Update these documents when local results arrive; record exact versions, model-file hashes, settings, and raw logs. Never silently replace preliminary observations with claims of measured gains.
