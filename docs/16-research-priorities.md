# Research priorities — what is worth testing next

**Snapshot:** 2026-12-06. Basalt v0.6.2 (ISTA-IQ3_S) is in production and has beaten tuned Strata on every measured axis; the system floor (driver 620, `iommu=pt`) is applied. What remains is ranked by expected value. Full context: [results](results/2026-12-05-engine-comparison.md), [knowledge base](15-subcomponent-knowledge-base.md), [runbook](14-deployment-runbook.md).

## P0 — open decisions

**R1. Qwen4-35B-A3B cross-model evaluation.** The largest open question ([11](11-qwen4-day-one-assessment.md), [12](12-qwen4-performance-expectations-2026-12-06.md)). All experts GPU-resident on this card → likely far higher throughput, possibly lower ceiling on hard reasoning. Run the existing gate suite + a real catherder agent trace A/B against Flash-Next IQ3_S; decide the production model, then revisit the fork-base ADR. *Method:* Basalt Qwen4 pack vs current, identical fixtures; measure quality (retrieval, coding verifier, agent task completion) and wall time. *Accept:* a quality-parity result with a wall-time win switches the model; otherwise close the question.

**R2. Quality A/B: ISTA IQ3_S vs UD-IQ4_XS on real tasks.** Speed is measured (−25 % for IQ4_XS); quality is not. Only IQ4_XS can run *above* IQ3_S quality in 96 GB. *Method:* same-day interleaved runs on catherder prompts, blind preference + the coding verifier; retrieval gates as floor. *Accept:* a visible quality gap justifies the speed cost or closes it.

**R3. Control-vector verification (just ported).** The Huihui refusal-direction steering is now in the Basalt config but unverified there. *Method:* startup-log confirmation, sanity + fresh-read probes (expect zero speed cost), a handful of boundary-prompt checks against a cvec-off run. *Accept:* parity with the Strata behaviour; no measurable latency change.

## P1 — cheap, measured wins still available

**R4. Attribution: driver 620 vs `iommu=pt`.** The +5.5 % decode / −12 % 120K TTFT round changed both at once. One controlled reboot each (revert grub only, then re-apply) separates them — matters for knowing what to keep on future driver upgrades. *Accept:* per-change deltas with the standard probe set.

**R5. Basalt-side sub-component sweeps** (the knowledge base §1–§4 findings were measured on Strata/capy; Basalt defaults were only *validated*, not *tuned*): `expert-cpu-threads` (4–8), its hybrid-prefill cost parameters (`gguf-hybrid-cost`) against the fresh-read curve, `vram-reserve` for slot margin, `spec`/`mtp-max-t` values. *Accept:* ≥3 % repeatable on the probe set; otherwise record defaults as optimal for this host and stop.

**R6. Two-agent concurrency, real traces.** Only synthetic concurrent essays were measured (capy 1.26×, Basalt level). Run the A2 two-agent-trace protocol from [05](05-benchmark-plan.md) on Basalt (queueing) vs capy-flash multi (parallel) with real tool-call histories. *Accept:* a per-agent wall-time win for capy under ≥2 sustained agents would justify a second production port for that mode.

## P2 — stability and watch items

**R7. Multi-day production soak.** The 40-minute soaks passed; collect 3–7 days of `/metrics` + engine logs under real catherder traffic (restarts, swap, VRAM-pressure lines, conversation-cache evictions, picture-conversation restores). This is also the real-world trial of the resume-after-idle class of bug. *Accept:* zero unexplained restarts; eviction/restore statistics recorded.

**R8. Basalt upgrade gate.** Basalt releases weekly. Freeze the procedure: pin version, run `engine_gates.sh` + one soak on a spare port before switching. (The v0.6.2 → future diff should be checked for conversation-cache and prefill-hybrid changes first.)

**R9. Vision depth on Basalt.** `dynamic` vision passed the 4-question screenshot test; run the fuller vision suite (the October test set) and one video case (NVDEC path) before relying on it for browser agents.

## Not worth testing (measured negative; see knowledge base §12)

Strata-style parallel slots on 16 GB, learned expert profiles, draft-vocabulary subsets, CPU-side `LimitMEMLOCK`, GPU overclocking (production), governor/power changes, greedy-only benchmarks. The "Speedy"-fork direction was already assessed as not for this hardware.

## Standing method

Every test: same-day control, the standard probe set (`engine_gates.sh`), quality gates before speed claims, versions + pack SHA256 recorded. Negative results go into the knowledge base — they are the porting knowledge.
