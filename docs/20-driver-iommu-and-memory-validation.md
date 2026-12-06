# Controlled NVIDIA driver, IOMMU, and memory-bandwidth experiments

**Date:** 2026-12-06
**Status:** Planned. The server is development/staging; **planned reboots are acceptable**.
**Current observed state:** kernel 7.0.0-44-generic, NVIDIA 620.73.04, iommu=pt, RTX 5060 Ti PCIe gen4 x8.

## Why this test matters

The last upgrade changed **three independent variables** in one reboot:
1. NVIDIA driver 610.57.04 → 620.73.04 (including driver userspace and kernel module).
2. IOMMU command line: translated DMA mode → iommu=pt.
3. Kernel 7.0.0-43 → 7.0.0-44.

Observed in Basalt/Flash-Next:
- decode ~59.7 → 63.0–63.2 tok/s (**+5.5%**);
- 938-token fresh read 2.27 → 1.28–1.29 s;
- 4K fresh read 3.95 → 2.70 s;
- 120K cold TTFT 58.5 → 51.6 s.

Attribution to **driver** versus **IOMMU** versus **kernel** is currently **not justified**. The prior report conjectured driver DMA-path improvements, but that requires a controlled A/B.

Source: [local system tuning](13-system-and-driver-tuning.md).

## General preparation and safety

This is not a production-service restriction, but still prepare:
- Record disk space, installed driver packages, kernel images, bootloader and a known-good boot entry.
- Make a backup of the current GRUB settings and driver package inventory.
- Confirm a reliable out-of-band console or physical access to the server before changing boot/driver settings.
- Record Secure Boot state and module-signing status; an older driver may fail on the newer kernel.
- Keep Basalt binary, pack, fixtures, config and model digest **fixed** across trials.
- Use one engine at a time. Avoid running backup/indexing jobs during benchmarks.
- After every driver package install, **reboot before measuring**. A mixed 610 kernel module and 620 userspace caused NVML failures and ~35 tok/s in previous tests.
- Keep a rollback path to 620.73.04 + iommu=pt + 7.0.0-44; if one configuration fails to load the GPU, record failure and return to known-good state.

Do not change the system clock, turbo/EPP, GPU power limit, KV, model, CPU workers or service config during the experiment.

Suggested read-only inventory:

~~~bash
uname -r
cat /proc/cmdline
cat /proc/meminfo
lscpu
lspci -nn | grep -Ei 'nvidia|vga|3d controller'
nvidia-smi
nvidia-smi --query-gpu=name,driver_version,power.limit,memory.total,pcie.link.gen.current,pcie.link.width.current --format=csv
lsmod | grep -E '^nvidia'
apt-cache policy nvidia-driver-610-open nvidia-driver-620-open
dpkg -l | grep -E '^ii.*(nvidia|linux-image|linux-headers)'
mokutil --sb-state  # if installed
sudo dmesg | grep -Ei 'iommu|DMAR|nvidia' | tail -n 80
~~~

Do not commit full kernel logs before inspecting them for device identifiers or private information.

## Experiment S1 — Isolate IOMMU under a fixed driver/kernel (P1, recommended first)

Use **620.73.04** and **kernel 7.0.0-44** for both settings:

| Trial | Driver | Kernel | IOMMU mode | Purpose |
|---|---|---|---|---|
| A1 | 620.73.04 | 7.0.0-44 | iommu=pt (current) | Control |
| B | 620.73.04 | 7.0.0-44 | prior translated/default mode | Test IOMMU effect |
| A2 | 620.73.04 | 7.0.0-44 | iommu=pt | Verify reversal and baseline stability |

For each setting:
1. Change only the IOMMU boot option; save the previous GRUB state.
2. Regenerate bootloader configuration using the normal Ubuntu procedure and reboot.
3. Check actual **/proc/cmdline**, DMAR/IOMMU dmesg, GPU initialization, PCIe link, nvidia-smi, and kernel version.
4. Run the *same five* primary probes (short 938/1473, medium 4009, 120K cold, 10K decode), alternating fixture order and repeating at least five times. Capture warm/cold state.
5. Check the 65K retrieval and tool-call quality gates at each configuration.
6. Compare median and variance. The **A2** baseline should return near **A1**; if not, system drift or cache changes invalidate the comparison.

**Important:** absence of iommu=pt does **not** necessarily mean the same translated DMA mode as before. Confirm that the IOMMU actually uses the desired mode in the kernel logs and groups. Record BIOS virtualization/IOMMU settings. Don't draw conclusions from the boot argument alone.

A manual reboot and inspection is preferable to an unattended change. Avoid scripts that alter several boot settings at once.

## Experiment S2 — Isolate NVIDIA driver (P2, optional but practical here)

Because reboots are acceptable, consider a 2×2 comparison if **both 610 and 620 driver packages can be installed and booted reliably with the same kernel**.

| Driver | iommu=pt off / translated | iommu=pt on |
|---|---|---|
| 610.57.04 | C | D |
| 620.73.04 | B | A |

Suggested progression:
- Current A (620 + pt) → B (620 translated) → C (610 translated) → D (610 + pt) → final A (620 + pt).
- Reboot, verify module/userspace agreement and the **same kernel** after every driver change.
- If the older module cannot load with the current kernel, **do not change the kernel just to force this table**, unless a separate kernel-factor experiment is intentionally planned. Stop, record incompatibility, restore 620 and note that the driver effect is unmeasured.
- Record the kernel/version for each row; do not accidentally conflate a package-created kernel change.
- Restore the known-good driver, userspace libraries and iommu=pt after the full sequence.

For each cell, run the same fixed probes, verify actual PCIe gen4 x8 under load, and record power/memory clocks. Compare driver main effect, IOMMU main effect, and whether the changes interact. A single A/B pair cannot quantify an interaction.

**Caution:** changing IOMMU identity mapping can affect other DMA isolation and VFIO/virtualization uses. This development host may run KVM services. Confirm the expected virtualization behavior and device assignment before selecting a permanent mode. Do not treat iommu=pt as universally faster or universally safe.

## Experiment S3 — Validate physical DRAM bandwidth

The report states about **74 GB/s aggregate** from seven reader workers. The Xeon E-2378 has **two DDR4-3200 channels**, with **51.2 GB/s theoretical peak physical channel bandwidth** at 3200 MT/s. If installed DIMMs operate below 3200 MT/s the limit is lower.

Therefore 74 GB/s is **not established as bytes served from physical DDR4 memory**. Possible explanations include:
- each worker reporting apparent processed bytes that are partly reused in LLC;
- aggregation of rates from overlapping tests, timer error or process-level counting;
- a benchmark counting memory transfers differently from controller traffic;
- a working set that is too small to avoid cache reuse.

Investigate before using the 74 GB/s figure as a roofline.

### Measurement procedure

1. Record effective RAM frequency, number of channels/DIMMs and NUMA topology using suitable hardware tools.
2. Use **STREAM Copy/Scale/Add/Triad** or a transparent memory-streaming benchmark with total array size **much larger than LLC** (for example, >=1 GiB per independent buffer, with ample free RAM). Record exact compiled source and flags.
3. Warm the measurement outside the timed interval, but avoid cross-iteration cache reuse from a tiny footprint.
4. Run 1, 2, 4, 6, 7 and 8 physical-core worker configurations, with and without SMT if useful.
5. If available, read memory-controller traffic via Intel PCM or supported IMC uncore counters. Verify counter availability rather than assuming they exist in the VM/kernel.
6. Report **actual channel bytes/s** separately from **algorithm bytes/s**. STREAM Triad reads two arrays and writes one; its published GB/s convention is not a read-only DRAM counter.
7. Measure GPU host→device copy (~7.7 GB/s recorded) **while CPU bandwidth test runs** to see interference. Prefer a short safe benchmark with no real inference model loaded.
8. Re-run a real Basalt CPU-expert microbenchmark; compare useful expert rows/s and measured H→D copy time to see what matters.

Document actual RAM operating MT/s. Do not estimate the machine's available headroom by dividing 74 by 51.2.

Reference: Intel processor specifications, https://www.intel.com/content/www/us/en/products/sku/212261/intel-xeon-e2378-processor-16m-cache-2-60-ghz/specifications.html

## Experiment S4 — Confirm practical PCIe and DMA limits

- Confirm GPU negotiates **PCIe gen4 x8** under sustained active transfer, not only at idle.
- Measure pageable and pinned host→device transfers, large and small copy sizes, and overlap with CPU expert work.
- Time pinned-memory allocation and staging separately from DMA.
- Check whether CPU worker count changes H→D throughput and tail latency.
- Do not assume changing ReBAR, GPU clock or governor helps: local tests already found little or no headroom in those settings.

If current PCIe throughput is already close to what this platform can deliver, focus optimization on **avoiding or overlapping copies**, not making the same transfer magically faster.

## Data and decision

Produce:
- docs/results/YYYY-MM-DD-driver-iommu-matrix.md
- docs/results/YYYY-MM-DD-memory-pcie-roofline.md
- docs/evidence/system-boot-and-driver-manifest.md
- raw JSON/CSV of repeated timings, without secrets.

For each row include boot ID, driver/kernel, actual IOMMU mode, time, pack hash, CPU/GPU clocks, memory use, cache state, median/spread and test gates. A large one-off speedup is not sufficient.

A **repeatable >3% relevant end-to-end effect** is enough to retain a simple boot setting. The result may be no measurable IOMMU benefit, or may show interaction with driver 620.

If no benefit appears, prefer the security/virtualization mode appropriate for this host and keep the actual result in the knowledge base.

## Sources

- [Original system changes](13-system-and-driver-tuning.md)
- [Local engine results](results/2026-12-05-engine-comparison.md)
- Intel E-2378 specifications: https://www.intel.com/content/www/us/en/products/sku/212261/intel-xeon-e2378-processor-16m-cache-2-60-ghz/specifications.html
- Linux kernel IOMMU parameters: https://docs.kernel.org/admin-guide/kernel-parameters.html
