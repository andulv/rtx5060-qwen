# Local inference research — RTX 5060 Ti

A research lab for practical local inference on one RTX 5060 Ti 16 GB, Xeon E-2378 and 96 GB RAM. We want significant improvements in speed, quality, latency, resource use and capability, not an ongoing regression-test campaign.

Both Qwen3.8-Flash-Next ISTA IQ3_S and Qwen4-35B-A3B NVFP4 remain useful. Basalt v0.7.0 is the last recorded production baseline, not a limit on research.

- [AGENTS.md](AGENTS.md) — research mandate.
- [SYSTEM.md](SYSTEM.md) — recorded hardware, models and configuration.
- [KNOWLEDGE.md](KNOWLEDGE.md) — measurements, limitations and lessons.
- [IDEAS.md](IDEAS.md) — optional hypotheses and research directions.
- [EXPERT-CACHE-DATA.md](EXPERT-CACHE-DATA.md) — targeted data request for offline expert-cache research.
- [RUNBOOK.md](RUNBOOK.md) — operate and test without disturbing production.
- [results/](results/) — dated evidence, not instructions.
- [DeepSeek-Review-20261208.md](DeepSeek-Review-20261208.md) — outside review: hypotheses and an estimated cost model, no new measurements.

**Current direction:** pursue larger gains through better model packs, reduced expert traffic and critical-path profiling, and investigate load/swap latency where it affects real use. See [the current research direction](IDEAS.md#current-research-direction--dec-8). The outside review is input, not a new test plan; its cost estimates are not measurements.

Engine experiments belong in [andulv/basalt](https://github.com/andulv/basalt). Use the experimental branch for prototypes; promote only after useful evidence and operator approval.

The [pre-cleanup archive](https://github.com/andulv/rtx5060-qwen/tree/archive/2026-12-08-pre-cleanup) preserves old plans, research notes, raw Pi sessions and visual test data. Consult it only for a specific question; do not execute old plans. Current findings take precedence.
