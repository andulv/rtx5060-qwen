# Execution brief for the server agent

**Date:** 2026-12-06
**Goal:** turn the written findings into reproducible tests and return a small number of evidence-based decisions. This file is an **execution specification**, not an instruction to start uncontrolled changes.

The server is development/staging; reboots are permitted. Preserve a known-good inference path, engine/pack hashes, and a recovery plan.

## Phase 0 — Freeze baseline and provide evidence (P0)

Read [evidence request](17-review-evidence-and-handoff.md) and [runbook](14-deployment-runbook.md).

1. Record the working Basalt v0.6.2 + ISTA-IQ3_S config, binary, pack SHA256, current driver/kernel/IOMMU state.
2. Export sanitized main journal, benchmark scripts and sampled raw timings. **Do not publish secret tokens, internal credentials, private prompts or confidential source files.** Repo is public.
3. Fix or explicitly mark the stale /srv/basalt/srv-basalt.sh paths so a new runner knows how to launch a separate test instance.
4. Record the three big confounds: cache state, Qwen4 pack revision and the combined driver/IOMMU/kernel change.
5. Run the original smoke/tool/retrieval tests on the untouched current Basalt installation.

**Deliverable:** docs/evidence baseline manifest plus sanitized scripts under bench/, and one summary report.
**Gate:** the baseline can be reproduced without relying on an undocumented local agent memory.

## Phase 1 — Evaluate Qwen4 as a model (P0, highest expected value)

Read [Qwen4 test plan](18-qwen4-evaluation-plan.md).

1. Select an immutable published Basalt Qwen4 pack and **compatible engine build**. Record hashes and model-specific options.
2. If Basalt upgrade is needed, test the **current Flash-Next IQ3_S pack on that same upgraded Basalt build** before cross-model comparison.
3. Run all existing smoke, mandatory-tool, retrieval, conversation-restore and image gates.
4. Run at least 20 coding-agent tasks (C#/.NET, TypeScript, tool-heavy, long-context) with the **same declared-tool contract** as the baseline.
5. Only after these pass, compare 1 and 2 active requests, long context, DFlash2/MTP/off, and optional PLE RAM/SSD mode.
6. Report task solve rate, time to a verified solution, TTFT, accepted token rates, cache behavior, CPU/GPU use and resource pressure.
7. Confirm how the recently ported **control vector** is handled. For a fair initial comparison, test both models **with control vectors disabled**, unless an equivalent validated vector exists for each model. Record the separate cvec-on experiment; do not silently include it in the baseline.

**Deliverable:** docs/results YYYY-MM-DD-qwen4-vs-flash-next.md and a sanitised per-task CSV.
**Decision:** select model and pack by real task outcome; do not select by tok/s alone. If Qwen4 wins on easy tasks but loses hard tasks, propose two model roles rather than an engine rewrite.

## Phase 2 — Tune current Basalt IQ3_S without changing weights (P1)

Read [Basalt tuning plan](19-basalt-flash-next-tuning-plan.md).

1. Capture post-driver 620 baseline.
2. Sweep --pool-workers around default; then focus on the 338–2,000-new-token prefill region.
3. Verify the binary's actual **GGUF-bank hybrid** cost options before testing any local/undocumented flags. Keep --prefill-cpu-share experiments on the correct model path.
4. Test drafter variants **only if present in the converted pack**; use the actual emitted-token and tool-task metrics.
5. Test expert-tier/KV budget with the existing 16 GiB/six-slot conversation cache intact.
6. Retest two-client queue versus concurrent decoding on real tool traces.
7. Keep only reliable >3–5% end-to-end wins with parity tests; save negative results.

**Deliverable:** two focused tuning reports, exact optimized config and an untouched control config. If no win, state **defaults are already good on this host**.

## Phase 3 — Isolate system changes (P1/P2, reboot permitted)

Read [driver/IOMMU/memory plan](20-driver-iommu-and-memory-validation.md).

1. Hold kernel and driver fixed, compare 620 + iommu=pt against 620 + translated/default IOMMU and back to 620 + pt. Confirm active mode in dmesg; one reboot per transition.
2. If old driver modules are known to boot with the same kernel and recovery is straightforward, complete the 610/620 × IOMMU 2×2 matrix. Otherwise stop after IOMMU.
3. Restore the known-good 620 + pt state.
4. Re-measure the claimed ~74 GB/s “RAM bandwidth” with STREAM-sized arrays and IMC counters where available. Distinguish physical DRAM bytes from summed algorithm bytes. Xeon dual-channel DDR4-3200 theoretical peak is 51.2 GB/s.
5. Save boot IDs, exact hashes, metrics and negative trials.

**Deliverable:** driver/IOMMU attribution report and corrected physical DRAM/PCIe roofline.

## Phase 4 — Decide whether to fork (P2)

Update [ADR 0001](adr/0001-engine-base.md) **only after** the Qwen4 and current-engine trials. Select the **model first**, then engine base and source commit.

A specialized fork is justified only when:
- a precise bottleneck is repeatedly measured,
- a small reversible patch can address it,
- the same pack on an untouched upstream build is a valid control,
- quality and tool protocols pass,
- the measured win exceeds maintenance burden.

Do **not** write a new forward path, delete upstream backends, or port speculative Qe kernels before profiling proves that the current engine is deficient.

## Quality and comparison rules

- Preserve separate **same-weights engine comparisons**, **best deployable pack comparisons**, and **different model comparisons**.
- No route-prior/tail-skip or other approximate behavior in the identical-model control unless explicitly documented as a quality-changing condition.
- No model switch while unrelated system settings change in the same trial.
- At least five paired repetitions for common performance probes where practical. Alternate order to control cache/thermal drift.
- Report p50/p95 TTFT and total time. For paired clients, report both individual completion times and aggregate useful work.
- Keep persistent errors, discarded experiments and unclear measurements in the knowledge base.

## Expected output for review

The local agent's final summary should provide:

| Decision | Report |
|---|---|
| Keep or change serving model | Qwen4 vs Flash-Next task quality/time matrix |
| Keep or change Basalt tuning | 338–2K prompt curve + decode + cache stability |
| Keep or change IOMMU configuration | Controlled driver/IOMMU matrix and recovery status |
| Is DRAM bandwidth near the physical roofline? | STREAM/IMC methodology and measured traffic |
| Is a specialized fork justified? | One candidate patch with source path, profile and estimated gain or “not yet” |

Link all source scripts, sanitized result files, SHA256 manifests and exact build commits. Make no performance claim based only on a community benchmark from different hardware.
