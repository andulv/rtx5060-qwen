# Recorded system and stable profile

Last recorded production state: December 7–8, 2026. Verify actual state on the host before a test; this is not a live inventory.

| Resource | Configuration |
| --- | --- |
| Host | Dell PowerEdge T350, Ubuntu 26.04, kernel 7.0.0-44, `iommu=pt` |
| CPU | Xeon E-2378, 8 cores / 16 threads, AVX-512 F/BW/VL/VNNI |
| RAM | 96 GB DDR4, two memory channels (51.2 GB/s theoretical at DDR4-3200; actual DIMM speed not established here) |
| GPU | RTX 5060 Ti 16 GB, SM120, driver 620.73.04, 180 W limit |
| PCIe | Gen4 x8, measured host-to-device ~7.7 GB/s |
| Storage | SSD; verify free space before staging new model packs |
| Engine | Basalt v0.7.0; router with one loaded model at a time |

## Per-model production settings

| Setting | Flash-Next | Qwen4 |
| --- | --- | --- |
| Alias | qwen3.8-flash-next-iq3_s | qwen4-35b-a3b-nvfp4 |
| Pack | Qwen3.8-FN-ISTA-IQ3_S.basalt (35c70816…) | Qwen4-35B-A3B-NVFP4-09bc931b.basalt (`09bc931b…`; old `bf3508be…` retained) |
| Context | 262144 | 524288 |
| max-running | 1 | 4 |
| spec | 4 | 8 |
| Drafter | existing pack/default MTP path | mtp |
| KV | int8 | int8 |
| prefill-cpu-share | 0.6 | — |
| ple-io / ple-inflight | — | direct / 256 |
| Control vector | existing, on | none |

Shared: resident experts, grammar, dynamic vision, fit-max-tokens, conversation cache 16 GiB / 6 slots / minimum 1024 tokens, disk tier 32768 MiB. Pack defaults: temperature 1.0, top_p 0.95, top_k 20; request overrides are permitted. Explicit output caps still matter. Qwen4 context and four-way concurrency were validated separately, not as four full 512K contexts. Router swaps unload the current model.

Production configuration and recovery: [RUNBOOK.md](RUNBOOK.md). [Original profile](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/29-production-tuning-profile-2026-12-07.md). [Sampling history](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/25-sampling-policy.md).

## Typical workload

Interactive coding and tool/vision agents; multiple parked conversations, often 50–146K history; historically 78% of turns add <=1K fresh tokens, 97–98% prefix reuse, generations of ~1–1.5K tokens. Optimize the latency of real resumed turns and useful completion, not only cold prefill or synthetic maximum throughput. Workload measurements are historical, not constraints on future experiments.
