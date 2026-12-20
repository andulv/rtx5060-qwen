# Local inference research — RTX 5060 Ti

A research lab for practical local inference on one RTX 5060 Ti 16 GB, Xeon E-2378 and 96 GB RAM. We want significant improvements in speed, quality, latency, resource use and capability, not an ongoing regression-test campaign.

Production is **upstream Basalt main `58c86883e`** (Dec 20, 2026) serving seven models: Qwen3.8-Flash-Next IQ3_S, Qwen4-35B-A3B (stock, abliterated, Swift), Inkling-2-Mini, Mistral-5-Nano and Gemma-4-26B-A4B.

- [SYSTEM.md](SYSTEM.md) — what is installed and running, per-model settings, measured rates.
- [KNOWLEDGE.md](KNOWLEDGE.md) — what worked, what we learned, what not to repeat.
- [IDEAS.md](IDEAS.md) — backlog: what to investigate next and the cheapest useful test.
- [RUNBOOK.md](RUNBOOK.md) — operate, test and roll back without disturbing production.
- [results/](results/README.md) — dated evidence (reports, CSVs, traces, simulations).
- [tools/](tools/) — expert-cache simulator and a sanitized request-stats collector.
- [AGENTS.md](AGENTS.md) — research mandate.

Engine work belongs in [andulv/basalt](https://github.com/andulv/basalt). We now run **unpatched upstream builds**; the 2026-12 research branches are kept as `archive/experiments-*` tags. Build the tag or commit you want, install beside the current one, and promote only after a real-workload check and operator approval.

The [pre-cleanup archive](https://github.com/andulv/rtx5060-qwen/tree/archive/2026-12-08-pre-cleanup) holds the Strata-era plans, research notes and raw sessions. Consult it for a specific question only; current findings take precedence.
