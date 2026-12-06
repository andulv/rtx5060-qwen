# System, driver, and kernel tuning — measured

**Date:** 2026-12-06. All numbers measured on this server unless noted. Companion to the [engine comparison results](results/2026-12-05-engine-comparison.md); applies to whichever engine serves.

## What was changed, and what it bought

Two changes went in together (one reboot), both prepared via `/home/herder/system-tweaks.sh`:

1. **NVIDIA driver 610.57.04 → 620.73.04** (Ubuntu `nvidia-driver-620-open`; the 620 branch ships with CUDA 13.5).
2. **Kernel command line `iommu=pt`** (was DMA-FQ full translation; every GPU DMA to the 47 GiB of page-locked host memory paid translation). Also a kernel update 7.0.0-43 → 7.0.0-44 came with the reboot.

| Probe (Basalt ISTA-IQ3_S) | before (610, DMA-FQ) | after (620, iommu=pt) | change |
| --- | ---: | ---: | --- |
| decode @10K, 3 × 1,000 tok | 59.7 tok/s (drafts 62 %) | 63.0–63.2 tok/s (63–65 %) | **+5.5 %** |
| fresh read 938 tok | 2.27 s | 1.28–1.29 s | **−44 %** |
| fresh read 1,473 tok | 2.64 s | 1.51 s | **−43 %** |
| fresh read 4,009 tok | 3.95 s (1,015 tok/s) | 2.70 s (1,485 tok/s) | **−32 %** |
| fresh read 8,185 tok | 5.94 s | 4.10 s | **−31 %** |
| 120K cold: TTFT / prefill | 58.5 s / 2,055 tok/s | 51.6 s / 2,327 tok/s | **−12 % / +13 %** |
| 120K warm follow-up TTFT | ~2.0 s | 1.47 s | −26 % |
| retrieval gates | 5/5 | 5/5 | intact |

**Attribution caveat:** driver and IOMMU mode changed in the same reboot, so the split is unknown. The magnitude (30–44 % on mid-size fresh reads) is larger than IOMMU passthrough usually explains; the 620 driver likely carries DMA-path improvements of its own. Separating them costs one controlled reboot each — not yet done.

## Incident: driver/library mismatch (worth remembering)

The 620 userspace was installed while the 610 kernel module was still loaded. In that state NVML fails (`Driver/library version mismatch`) **and the running engine degrades**: decode measured 35 tok/s vs 59.7 before. After reboot: consistent, fast. Never let a mixed state linger after a driver upgrade.

## No-reboot settings (apply after every reboot)

`sudo /home/herder/system-tweaks.sh --now`:
- `nvidia-smi -pm 1` — persistence mode. Resets on reboot (the `nvidia-persistenced.service` unit on this box is `static`: startable, not enablable). Matters for first-request-after-idle latency only; sustained clocks are unaffected.
- `vm.swappiness = 10` — persistent via `/etc/sysctl.d/99-llm.conf`. The box has 8 GB swap and swaps lightly under memory pressure; expert pages in swap collapse decode (a documented 50 → 2.4 tok/s failure mode in the wild).

## Measured and rejected (don't redo these)

| Candidate | Measurement / reasoning | Verdict |
| --- | --- | --- |
| CPU governor/EPP → performance | CPU already boosts to ~4.1 GHz all-core under load with `powersave` + `balance_performance` | no headroom |
| GPU power limit raise | 92 W of 180 W during decode; prefill a bit higher; never the constraint | pointless |
| Clock locking (`-lgc/-lmc`) | mem clock already ~99 % of max under load (13,801 of 14,001 MHz); SM self-downclocks because memory-bound | at most tail-latency; untested, expected ~nothing |
| GPU overclocking (memory offset) | only knob touching the real VRAM-bandwidth bottleneck, but needs X+Coolbits on this headless box and GDDR7 errors are silent corruption on a production inference server; expected +2–5 % | not on production; if tried, gate with the 5/5 retrieval probes before/after |
| Resizable BAR | experts stream from *host* memory over PCIe; ReBAR affects CPU mapping of VRAM | not applicable |
| CUDA 13.5 toolkit | engines run prebuilt binaries (Basalt release built against CUDA 13.1); toolkit only matters for local rebuilds | skip unless rebuilding |
| THP | `madvise` mode; engines use `MADV_HUGEPAGE` effectively (Strata: 48 GB AnonHugePages observed) | already effective |

## Hardware ceilings (measured, the actual constraints)

| Resource | Measured | Implication |
| --- | --- | --- |
| PCIe gen 4 × 8 | 7.7 GB/s effective host→device (engine probe + link state under load) | prefill streaming bound here |
| RAM bandwidth | ~74 GB/s aggregate (7 worker processes, sequential reads); ~19 GB/s single-thread | CPU expert compute is gather/compute-bound below this; Strata once measured ~23 GB/s of expert bytes through the pool |
| GPU | full clocks at 92 W; 15.2 GiB VRAM in use with ~4,700 expert slots resident | decode served from VRAM hits + CPU misses |

The next tier is hardware, not software: a second 16 GB card (Basalt peer tier / capy-flash TP2), or a platform with more memory channels. Everything software-side is within a few percent of done as of 2026-12-06.

## Verify state at any time

```sh
/home/herder/system-tweaks.sh --verify
# want: driver 620.73.04, IOMMU mode "identity", persistence Enabled (after --now), vm.swappiness 10
```
