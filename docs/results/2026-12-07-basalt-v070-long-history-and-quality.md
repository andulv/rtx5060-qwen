# Basalt v0.7.0 long-history draft and task checks

Exploratory follow-up after the short-context ABBA campaign. Production was restored after testing. Sampling remained 1.0 / 0.95 / 20, KV was int8 and the pinned source build was used.

## Flash-Next spec 4 vs spec 8

The 65K and 120K retrieval fixtures passed 5/5 in every cold and warm run.

| Context / phase | spec 4 mean decode | spec 8 mean decode | TTFT 4 / 8 | Observation |
| --- | ---: | ---: | ---: | --- |
| 65K cold | 56.05 tok/s | 57.15 tok/s | 30.13 / 30.12 s | Flat; no long-context prefill difference |
| 65K warm | 54.55 | 53.00 | 1.42 / 1.46 s | Small spec 4 advantage |
| 120K cold | 51.80 | 50.40 | 53.27 / 53.30 s | Flat within this two-run sample |
| 120K warm | 56.30 | 49.45 | 1.68 / 1.65 s | Large mean difference, but spec 4 generated 326 and 453 tokens versus 348/348 |

The short-context 4–9% spec 4 gain is not conclusive at 65K and is highly output-length-sensitive at 120K. Spec 4 should remain a candidate, not a deployment default, until more paired 120K runs remove the path/output confound.

Task checks, two cold starts per depth:

- Python primality implementation: 2/2 passed for both spec 4 and 8.
- Required bash tool call: 2/2 parsed, and every command produced `alpha\nbeta\ngamma\n` for both depths.
- Flash-Next prime-task wall time: spec 4 8.17 s, spec 8 7.20 s; no quality loss, but spec 4 did not improve this short task's wall time.

## Qwen4 MTP 4 vs MTP 8

| Context / phase | MTP 4 mean decode | MTP 8 mean decode | TTFT 4 / 8 | Observation |
| --- | ---: | ---: | ---: | --- |
| 65K cold | 211.50 tok/s | 204.00 | 8.68 / 8.61 s | MTP 4 faster, but generated 510 vs 302 tokens |
| 65K warm | 233.75 | 272.95 | 0.75 / 0.75 s | MTP 8 faster, but generated 314 vs 167 tokens |
| 120K cold | 213.65 | 182.20 | 14.04 / 14.00 s | MTP 4 faster, 302 vs 144 generated |
| 120K warm | 230.50 | 284.75 | 1.00 / 0.96 s | MTP 8 faster, 176 vs 272 generated |

All retrieval checks were 5/5. The different output lengths make a universal tok/s winner misleading.

Task checks, two cold starts per depth:

- Python primality implementation: 2/2 passed for MTP 4 and 8.
- Required bash tool call: 2/2 passed for both; MTP 8 mean wall 0.52 s, MTP 4 0.58 s.
- Prime task: MTP 8 1.29 s, MTP 4 1.31 s.

## Interpretation

- No investigated speculative depth broke parsed tool calls or the deterministic code task.
- Qwen4 MTP preference is workload- and output-path-sensitive.
- Flash-Next spec 4's short-context decode advantage is not yet a safe generalization to 65K/120K.
- Future reports must include emitted token count and wall time, not tok/s alone.
