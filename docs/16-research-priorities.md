# Research priorities — what is worth testing next

**Scope update (2026-12-06):** **Both Qwen4-35B-A3B and Flash-Next IQ3_S are retained.** The current objective is **independent speed and latency optimization for each**. Do not resume cross-model selection, nondefault-sampling loop investigation or model-switch cost analysis. Start only after the current Mensa/browser tests finish. Follow [the current execution brief](21-agent-execution-brief.md) and [26 — two-model performance campaign](26-two-model-basalt-optimization-campaign.md). The priorities below are a historical snapshot and are superseded where they conflict.

**Snapshot:** 2026-12-06. Basalt v0.6.2 (ISTA-IQ3_S) is in production and has improved most cold-prompt latency measurements versus tuned Strata while matching its decode speed; the system floor (driver 620, `iommu=pt`) is applied. What remains is ranked by expected value. Full context: [results](results/2026-12-05-engine-comparison.md), [knowledge base](15-subcomponent-knowledge-base.md), [runbook](14-deployment-runbook.md).

## P0 — open decisions

**R1. Qwen4-35B-A3B cross-model evaluation.** The largest open question ([11](11-qwen4-day-one-assessment.md), [12](12-qwen4-performance-expectations-2026-12-06.md)). Published single-5060-Ti Basalt profiles report high GPU expert-hit rates but not total expert residency → potentially much higher throughput, possibly lower ceiling on hard reasoning. Run the existing gate suite + a real catherder agent trace A/B against Flash-Next IQ3_S; decide the production model, then revisit the fork-base ADR. *Method:* Basalt Qwen4 pack vs current, identical fixtures; measure quality (retrieval, coding verifier, agent task completion) and wall time. *Accept:* a quality-parity result with a wall-time win switches the model; otherwise close the question.

**R2. Quality A/B: ISTA IQ3_S vs UD-IQ4_XS on real tasks.** Speed is measured (−25 % for IQ4_XS); quality is not. Only IQ4_XS can run *above* IQ3_S quality in 96 GB. *Method:* same-day interleaved runs on catherder prompts, blind preference + the coding verifier; retrieval gates as floor. *Accept:* a visible quality gap justifies the speed cost or closes it.

**R3. Control-vector verification — DONE (2026-12-06).** Ported to Basalt (identical flag set), startup line confirmed (`layers 4..44, 41 steered`), exercised in the v0.7.0 soak (0 errors); isolated as *not* the cause of the v0.7.0 decode delta (no-cvec run identical). Boundary-prompt spot-checks still worth a pass when convenient.

## P1 — cheap, measured wins still available

**R4. Attribution: driver 620 vs `iommu=pt`.** The +5.5 % decode / −12 % 120K TTFT round changed both at once. One controlled reboot each (revert grub only, then re-apply) separates them — matters for knowing what to keep on future driver upgrades. *Accept:* per-change deltas with the standard probe set.

**R5. Basalt-side sub-component sweeps — partly done (2026-12-06, v0.7.0):** pool-workers 6/7/8 within noise (default kept), `spec`/`mtp-max-t` fixed windows no effect, `max-running` trade measured (see [24](24-basalt-v0.7.0-upgrade.md)). Remaining (the knowledge base §1–§4 findings were measured on Strata/capy; Basalt defaults were only *validated*, not *tuned*): `pool-workers` (documented; e.g. 4/6/7/8), its hybrid-prefill cost parameters (the local journal names `gguf-hybrid-cost`; verify that the pinned binary supports the option) against the fresh-read curve, `vram-reserve` for slot margin, `spec`/`mtp-max-t` values. *Accept:* ≥3 % repeatable on the probe set; otherwise record defaults as optimal for this host and stop.

**R6. Two-agent concurrency, real traces.** Only synthetic concurrent essays were measured (capy 1.26×, Basalt level). Run the A2 two-agent-trace protocol from [05](05-benchmark-plan.md) on Basalt (queueing) vs capy-flash multi (parallel) with real tool-call histories. *Accept:* a per-agent wall-time win for capy under ≥2 sustained agents would justify a second production port for that mode.

## P2 — stability and watch items

**R7. Multi-day production soak.** The 40-minute soaks passed; collect 3–7 days of `/metrics` + engine logs under real catherder traffic (restarts, swap, VRAM-pressure lines, conversation-cache evictions, picture-conversation restores). This is also the real-world trial of the resume-after-idle class of bug. *Accept:* zero unexplained restarts; eviction/restore statistics recorded.

**R8. Basalt upgrade gate.** Basalt releases weekly. Freeze the procedure: pin version, run `engine_gates.sh` + one soak on a spare port before switching. (The v0.6.2 → future diff should be checked for conversation-cache and prefill-hybrid changes first.)

**R9. Vision depth on Basalt.** `dynamic` vision passed the 4-question screenshot test; run the fuller vision suite (the October test set) and one video case (NVDEC path) before relying on it for browser agents.

## Not worth testing (measured negative; see knowledge base §12)

Strata-style parallel slots on 16 GB, learned expert profiles, draft-vocabulary subsets, CPU-side `LimitMEMLOCK`, GPU overclocking (production), governor/power changes, greedy-only benchmarks. The "Speedy"-fork direction was already assessed as not for this hardware.

## Standing method

Every test: same-day control, the standard probe set (`engine_gates.sh`), quality gates before speed claims, versions + pack SHA256 recorded. Negative results go into the knowledge base — they are the porting knowledge.

## Detailed execution update — 2026-12-06

The local agent can now use an explicit [execution brief](21-agent-execution-brief.md) and four step-by-step plans:

- [Review and required local files](17-review-evidence-and-handoff.md): sanitize the journal, harness and exact configuration; do not add private conversation content to this public repo.
- [Qwen4 model evaluation](18-qwen4-evaluation-plan.md): same-engine-version control if possible; >=20 verified coding-agent tasks, mandatory tool calls, conversation resume, 1/2 clients, MTP/DFlash2 and PLE placement.
- [Basalt IQ3_S tuning](19-basalt-flash-next-tuning-plan.md): new post-driver baseline, worker sweep, 338–2,000-token hybrid prefill, cache and drafter policy. Require a measured real-workload gain.
- [Reboot-based driver/IOMMU + DRAM validation](20-driver-iommu-and-memory-validation.md): A/B/A with fixed kernel and driver, optional 2x2 driver matrix, verify the implausible 74 GB/s physical DDR4 reading.

Since reboot is acceptable on this development/staging server, the IOMMU study is now a practical P1 task rather than an operational risk that should be skipped. Still require a known-good boot/driver recovery path.

**Corrections to earlier phrasing:** “every measured axis” overstated the cold-prompt results; the two-client aggregate advantage of capy-flash over Basalt is only ~4% in the recorded synthetic case; ~99.5% Qwen4 GPU expert hits do not mean full GPU residency; and the reported ~74 GB/s from seven processes is not proven physical DDR4 bandwidth (dual-channel DDR4-3200 ceiling 51.2 GB/s). Existing measurements stay in their original reports, with methodology caveats.
