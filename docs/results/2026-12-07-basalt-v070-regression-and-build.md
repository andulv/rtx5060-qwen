# Basalt v0.6.2/v0.7.0 regression and build comparison

Same ISTA IQ3_S pack, five warm 1K-token generations on the fixed 10K essay, source/prebuilt v0.7.0 where noted.

## v0.6.2 control

| v0.6.2 setting | Warm mean | Range | Draft acceptance |
| --- | ---: | ---: | ---: |
| spec 0 | 51.02 tok/s | 50.5–52.3 | 0% |
| spec 4 | 60.86 | 59.4–63.8 | 67.1% |
| spec 8 | **61.24** | 58.6–65.0 | 65.8% |

The plain target-only path remains about 51 tok/s, so the v0.6.2 to v0.7.0 change is in the speculative path rather than the base target decode.

## v0.7.0 repeated results

| v0.7.0 path | Setting | Warm mean / acceptance |
| --- | --- | ---: |
| source | spec 0 | 50.26 tok/s / 0% |
| source, initial matrix | spec 4 | 55.44 / 62.4% |
| source, focused ABBA essay | spec 4 | 55.20 / 60.2% |
| prebuilt | spec 4 | 53.88 / 62.4% |
| source, initial matrix | spec 8 | 51.98 / 55.8% |
| source, focused ABBA essay | spec 8 | 51.78 / 56.4% |

At equivalent fixed length, the regression remains real:

- Plain decode: v0.6.2 and v0.7.0 are effectively equal.
- v0.7.0 spec 4 is about 9.3% below v0.6.2 spec 4.
- v0.7.0 default/spec 8 is about 15.5% below v0.6.2 spec 8.
- The speed loss tracks lower acceptance and the new batch-round draft/verify path.

## Four-client diagnostic

A v0.7.0 source run with `max-running=4`, `spec 4`, `--decode-timing`, `--draft-log` and a flight-recorder window reproduced 14.8 tok/s/client, 4000 emitted tokens and zero draft counters for the final simultaneous phase. The draft log's `W 1 ...` records show one-token windows. The earlier sequential phase still used normal multi-token draft windows and reached 50.8–55.8 tok/s.

This isolates a concrete performance characteristic for code investigation: under the tested four-way batch, Flash-Next falls back to width-one verification. It explains the near-constant approximately 59 aggregate tok/s but not whether that policy is intentional or avoidable.

## Source versus prebuilt

Repeated short-prompt tests after the same load state were mixed:

- Qwen4 source and prebuilt medians were effectively equal: 338 actual 259-token prompt 0.214 vs 0.215 s; 512 fixture actual 379 tokens 0.241 vs 0.246 s; 1,040 tokens 0.338 vs 0.349 s; 1,430 tokens 0.386 vs 0.399 s.
- Flash-Next source was faster at the smallest actual 248-token prompt (0.865 vs 0.997 s), slightly faster at 368 tokens (0.936 vs 0.955 s), but slower at 668 tokens (1.302 vs 1.162 s) and 1,029 tokens (1.542 vs 1.380 s).

There is no consistent binary-build disadvantage to explain the engine-version results. There is also no evidence that adding global `-march=native`, LTO or fast-math is needed.

## Next code-level target

Profile and compare the v0.6.2 and v0.7.0 draft-policy/window-selection paths. A small patch should first aim to restore v0.7.0 spec-4 acceptance/throughput toward 60+ tok/s without changing the exact sampling path. The c=4 width-one behavior should be separately understood before changing it.
