# Flash-Next `adapt-decay: 0.98` traces

Two normal-workload captures from Basalt experimental branch `experiments/expert-cache-trace-v072` at `751354bf2`, using `adapt-decay: 0.98` on the Qwen3.8 Flash-Next IQ3_S model.

## Complete capture

- `complete-1500.jsonl.gz`
- 1,500/1,500 complete windows
- 2,301,600 route entries
- 67.2086% VRAM-hit fraction
- 487 adaptation rounds
- 34,918 planned / 34,891 ready moves
- valid `window_limit` footer and no validator errors

## Partial capture

- `partial-1184.jsonl.gz`
- 1,184 complete windows and 1,502,400 route entries
- 67.0364% VRAM-hit fraction
- 19,100 planned / 19,100 ready moves
- ended without an `end` footer; no incomplete open window is present, but this is not a complete configured run

The files contain no prompt text, token IDs, completions, logits, tool arguments or weights. They contain target verify/decode expert demands, CPU/VRAM/PCIe classification, grouped rows, residency changes, prompt seed histograms and adaptive moves. They do not contain ordered prefill routes or individual MTP-drafter expert accesses. These are different workloads from the 0.85 baseline capture, so hit-rate differences alone are not a controlled speed result.

See `manifest.json` for hashes and identities, and the two `*.summary.json` files for validator output.
