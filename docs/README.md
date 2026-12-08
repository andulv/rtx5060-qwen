# Notebook index

**Working instructions:** [Experiment loop and next bets](lab.md). **Stable reference:** [applied per-model profile](29-production-tuning-profile-2026-12-07.md), [service and recovery](14-deployment-runbook.md), [sampling policy](25-sampling-policy.md). Use the applied profile over older settings in dated plans.

**Research lead (Dec 8):** [revised Qwen4 MTP pack, tool parsing, Flash-Next expert traffic and which fork switches are worth trying](research-2026-12-08.md). Source review, not new measurements.

## Evidence worth keeping close

| Question | Where to look |
| --- | --- |
| Why Basalt? | [Engine comparison](results/2026-12-05-engine-comparison.md) and [base decision](adr/0001-engine-base.md). Both models are retained. |
| Did switching to upstream main help? | [Dec 8 matched runs](results/2026-12-08-basalt-main-quick-validation.md): functional checks passed; no clear decode win. No promotion. |
| Where did Flash-Next lose speed? | [v0.6.2 vs v0.7.0, same pack](results/2026-12-07-basalt-v070-regression-and-build.md); [drafter comparisons](results/2026-12-07-basalt-v070-focused-abba.md). |
| Will it help a real session? | [Long-history latency and task checks](results/2026-12-07-basalt-v070-long-history-and-quality.md), [per-client vs aggregate throughput](results/2026-12-07-basalt-v070-long-history-concurrency.md). |
| What else has already been tried? | [PLE, prefill and other knobs](results/2026-12-07-basalt-v070-exploration.md), [Flash-Next packs](results/2026-12-07-basalt-v070-flash-quantization.md), [Flash-Next YaRN](results/2026-12-07-basalt-v070-flash-yarn.md), [Qwen4 context limits](results/2026-12-07-basalt-v070-qwen4-context.md), [host tuning](13-system-and-driver-tuning.md). |

## Reference shelf, not assignments

- **Server-agent follow-up:** [Basalt code-gain candidates after latest-main validation](31-basalt-code-gain-candidates-2026-12-08.md), including the existing cost-aware MTP diagnostic.
- **Background:** [hardware/workload](01-hardware-and-workloads.md), [sources](09-sources.md), [subsystems](15-subcomponent-knowledge-base.md) and [porting ideas](23-subsystem-porting-opportunities.md). A design or an upstream number is not a local result.
- **Old plans:** the original engine/model-selection roadmap (08, 11–12, 16–19) predates the two-model decision. The [Dec 6 campaign](26-two-model-basalt-optimization-campaign.md), [capacity plan](27-concurrency-and-context-capacity.md) and [Dec 8 main validation procedure](30-basalt-main-upgrade-quick-validation-and-pi-handoff.md) explain the experiments in [results/](results/); do not restart them from step one. The [full benchmark protocol](05-benchmark-plan.md) is available for comparisons that need that level of confidence.
- **Quality investigation:** [Qwen4 reasoning/log review](28-qwen4-reasoning-behavior-and-log-review.md) describes an operator observation and how to check it; it is not a mandatory visual test.
- **Raw evidence:** [mensatest/](../mensatest/) is the visual record (~16 MiB across 1,202 tracked files); [pi-sessions/](../pi-sessions/) is 22 raw transcripts (~38 MiB). Those counts are tracked file contents at review time, not Git history or server disk usage. Neither directory is a routine test suite. Keep existing evidence at its cited path. For new trials prefer a sanitized result and a run ID/path to bulky local logs or screenshots; add raw material here only when it explains a decision.
