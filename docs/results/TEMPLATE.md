# Benchmark report template

Duplicate this file to `YYYY-MM-DD-ENGINE-COMPARISON.md`; do not edit the template in place.

## Executive result

- **Date / operator / trial IDs:**
- **Engine comparison class:** A identical weights / B optimized packs / C different models
- **Winner for 1 request:** pending / evidence:
- **Winner for 2 requests:** pending / evidence:
- **Quality or stability concerns:**
- **Confidence:** low / medium / high; justify.

## Reproducibility

| Field | Value |
|---|---|
| Host/OS/kernel | |
| CPU, active cores, governor | |
| DIMM speed/channels, free RAM | |
| GPU, driver, CUDA, power limit | |
| Negotiated PCIe gen/width | |
| Engines: release/commit and SHA256 | |
| Model source/revision/quantization and file hashes | |
| KV, context limit, MTP flags | |
| CPU workers, expert tier/profile | |
| Command lines/environment | |
| Fixture or conversation trace revision | |
| Raw logs URI / checksum | |

## One client: results

| Engine | Trial count | New prefill tok/s median [spread] | Emitted decode tok/s | TTFT p50/p95 ms | Total ms | Peak RAM/VRAM | Quality |
|---|---:|---:|---:|---:|---:|---|---|
| Strata | | | | | | | |
| Basalt | | | | | | | |
| capy-flash | | | | | | | |
| Other | | | | | | | |

## Two clients: results

| Engine | Total emitted tok/s | Client A tok/s | Client B tok/s | TTFT p95 | End-to-end p95 | OOM/errors | Notes |
|---|---:|---:|---:|---:|---:|---|---|
| Strata | | | | | | | |
| Basalt | | | | | | | |
| capy-flash | | | | | | | |

## Bottleneck profile

- CPU expert time / layer:
- GPU kernels and idle time:
- PCIe transfer time / bytes:
- DRAM bandwidth during execution:
- Expert cache hits and adaptation:
- MTP acceptance / verify cost:
- Prompt cache hits / dropped/recomputed tokens:
- NUMA/affinity/thermal behavior:

## Quality gates

- Same input model and exact weights?:
- Sampling settings and deterministic checks:
- Tool-call validity count:
- Coding-agent task count/pass rate:
- Long-context recall:
- Output/context correctness:
- Compared against reference?:
- Known numerical drift:

## A/B protocol

- Number of repetitions:
- Alternating order (ABBA, etc.):
- Cold versus warm state:
- Noise / run-to-run spread:
- Baseline before and after experiment:
- Results excluded and why:

## Decision

- **Keep / discard / retest:**
- Which original hypothesis was tested:
- Effect size and uncertainty:
- Regressions:
- Next experiment:
- Related source commit/PR/issue:
