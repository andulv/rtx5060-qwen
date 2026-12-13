# Flash-Next expert trace 2026-12-12

Completed normal-workload trace from Basalt branch `experiments/expert-cache-trace-v072` at `751354bf2` (production 0.7.2 base `c696074a`).

- `trace.jsonl.gz`: schema-1 trace, 1,500 decode windows, 2,155,680 route entries.
- `summary.json`: branch validator output; no errors.
- `manifest.json`: build, pack identity, hashes, privacy and limitations.
- `SHA256SUMS.txt`: raw trace, compressed trace and binary hashes; pack hash provenance is the existing verified record.

The trace contains no prompt text, token IDs, completions, logits, tool arguments or weights. Keep private and do not publish. It captures target verify/decode demands, CPU/VRAM/PCIe classification, grouped rows, residency, prompt usage seeds and adaptive moves. It does not contain ordered prefill routes or individual MTP-drafter experts. Instrumented timings are not a production benchmark.
