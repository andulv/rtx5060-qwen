# Historical execution brief — two-model Basalt campaign

**For new sessions use [the lab workflow](lab.md).** The sequence and authority below applied to the Dec 6 campaign, not to each new experiment. See the [resulting profile](29-production-tuning-profile-2026-12-07.md).

**Updated:** 2026-12-06. **Scope supersedes the original model-selection brief** in this file's earlier revisions.

**START CONDITION:** only after the ongoing Mensa/visual/browser tests are finished and results saved. The local operator/agent owns the test session; do not interrupt it. Once idle, start this campaign using the staging/test profile. The server is dev/staging and controlled restarts are allowed.

**AUTHORITATIVE PLANS:** [26 — optimize Qwen4 and Flash-Next independently](26-two-model-basalt-optimization-campaign.md) and [27 — concurrent requests/context capacity](27-concurrency-and-context-capacity.md).

## New operator evidence review (2026-12-06)

The user reports that **Flash-Next Focused** performs particularly well on autonomous visual/browser Mensa runs, whereas **Qwen4** is very fast and has scored 125 at `high` (~7–8 minutes) but often ~100. A Qwen4 `Focused + xhigh` run required context compaction. **Before attributing this to quantization, inspect the EXISTING logs** for actual reasoning effort propagation, reasoning-token allocation per puzzle, timing of answer/click, `preserve_reasoning`, and compaction. The operator is reviewing logs; do not start a new experiment or interfere with active tests. See [28 — Qwen4 reasoning behavior / log-review handoff](28-qwen4-reasoning-behavior-and-log-review.md).

**Out of scope for the investigation:** prescribing problem-solving steps in the prompt, changing vision/screenshot tools, or substituting text puzzles. Preserve minimal instructions and the complete visual browser workflow. Do not conflate this investigation with the separate engine-speed campaign.

## Decisions already made

- **Both Qwen4-35B-A3B NVFP4 and Qwen3.8-Flash-Next ISTA IQ3_S are retained.** We are optimizing each model's speed, latency, resource use and performance under useful load. This is **not** another model-comparison or model-selection campaign.
- Keep model-pack default sampling: **1.0 / 0.95 / 20** currently, with no legacy per-model override. Do not investigate the old Qwen4 loop caused by nondefault sampling unless it also appears with the current defaults.
- Do **not** investigate router/model-switch cost or dual model residency. Only one engine/model needs to run during measurements.
- No major rewrite or engine fork until a specific, independently profiled bottleneck justifies a small patch.

## Run in this order

1. **After Mensa completes:** preserve results, record current v0.7.0 binaries/configs, pack hashes, sampler, actual loaded drafter, system and baseline on **each** model.
2. **Qwen4:** compare drafting off vs DFlash2 vs MTP with small `spec` sweep; compare PLE `direct` versus `ram` (then `ple-inflight` only if needed); verify expert hit rates and single/multi-client performance.
3. **Flash-Next:** reproduce v0.6.2 → 0.7.0 single-stream decode regression with **comparable actual token counts**, `spec 0` and MTP; profile draft/verify before patching. Then tune **338–8K fresh-read hybrid prefill** and CPU/GPU share with the new driver.
4. **Both:** follow [27](27-concurrency-and-context-capacity.md): test `max-running 1/2/3/4`, then 6/8 only if useful, under short and long active histories. Compare parallel execution against queueing; capture KV preemption, expert-cache behavior, tool/vision validity and task completion. Flash-Next v0.7.0 has reached 62.3 aggregate tok/s at c=3 short synthetic decode. Qwen4's local parallel limit is unknown.
5. **Context:** Qwen4 has native 1,048,576 support; test 524288 and then 1048576 at **one active request first**, with retrieval and memory gates. Flash-Next's 262144 remains native control; optional >262K requires a separate YaRN experiment after other speed tuning.
6. **Only if justified:** prototype a **small** targeted Basalt patch (for example, Flash-Next draft verify path, DFlash2 compatibility or better fixed-window policy), benchmark unchanged upstream vs patch and report maintenance cost.

Use the test instance and recovery methods in [deployment runbook](14-deployment-runbook.md). Keep production settings intact as control. Leave any unrelated system driver/IOMMU project separate.

**Report separately for BOTH models:** baseline; successful and failed configurations; accepted tok/s; TTFT; task completion time; draft acceptance; RAM/VRAM/PCIe/PLE behavior; actual tools/images/cache results; suggested final profile and exact version/pack hashes. Write sanitized results under `docs/results/`.

Read [the full 26 plan](26-two-model-basalt-optimization-campaign.md) before changing system configuration. Earlier plan documents [16](16-research-priorities.md), [18](18-qwen4-evaluation-plan.md), [19](19-basalt-flash-next-tuning-plan.md) and [23](23-subsystem-porting-opportunities.md) remain as **historical experiments or narrower references**. In case of conflicting priorities, **26 governs**.
