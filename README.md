# Basalt on the RTX 5060 Ti

This is the lab notebook for one local inference server: RTX 5060 Ti 16 GB, Xeon E-2378, 96 GB RAM. We keep **both** Qwen3.8-Flash-Next ISTA IQ3_S and Qwen4-35B-A3B NVFP4. Plans and results live here; engine changes belong in [andulv/basalt](https://github.com/andulv/basalt).

- **Using the server?** The last recorded known-good setup is [Basalt v0.7.0 with these per-model settings](docs/29-production-tuning-profile-2026-12-07.md). Leave it alone during daily use. The [runbook](docs/14-deployment-runbook.md) covers service operation and recovery.
- **Trying an idea?** Start with the [experiment loop and next bets](docs/lab.md). One hypothesis, one affected workload, one cheap comparison. A trial is not a release.
- **Looking for evidence?** The [notebook index](docs/README.md) separates measured results from proposals and raw artifacts. The numbered plans are not a queue.
