# Flash-Next quantization follow-up on Basalt v0.7.0

Compared the three packs already on disk with the same source-built engine, spec 4, int8 KV, 262K context and pack-default sampling. This is a practical screening pass, not a broad quality conclusion.

## Results

| Pack | 10K warm decode | 4K TTFT / retrieval | 120K cold TTFT / decode | 120K warm TTFT / decode | Peak process RSS observed |
| --- | ---: | ---: | ---: | ---: | ---: |
| ISTA IQ3_S | **54.4 tok/s** | 3.38 s / 5-5 | 53.1 s / 53.8 tok/s | 1.81 s / 53.0 | 58.3 GiB 4K; 60.2 GiB warm 120K |
| Unsloth UD-IQ3_XXS | 51.1 | 3.40 / 5-5 | 53.1 / **60.3** | **1.76 / 45.9** | 58.1; 60.3 warm |
| Unsloth UD-IQ4_XS | 38.1 | 4.10 / 5-5 | 56.2 / 46.1 | 1.91 / 37.8 | 68.0; 70.2 warm |

Short fresh-read TTFT (median intent, one curve per pack):

| Approx fresh tokens | IQ3_S | IQ3_XXS | IQ4_XS |
| ---: | ---: | ---: | ---: |
| 338 | 1.83 s | 1.81 s | 2.24 s |
| 510 | 1.14 | 1.16 | 1.43 |
| 938 | 1.35 | 1.35 | 1.61 |
| 1,473 actual 1,452 | 1.57 | 1.58 | 1.83 |
| 2,047 actual 2,001 | 1.85 | 1.83 | 2.17 |
| 4,009 actual 3,964 | 3.08 | 3.08 | 3.79 |
| 8,185 | 4.17 | 4.16 | 4.61 |

## Task screening

Every pack passed the deterministic Python primality implementation and the required shell tool-command semantics once:

- ISTA IQ3_S: 6.31 s code, 3.13 s tool
- UD-IQ3_XXS: 6.26 s code, 3.03 s tool
- UD-IQ4_XS: 10.43 s code, 4.10 s tool

This task set is too small to claim a quality advantage for any pack.

## Findings

- UD-IQ3_XXS did **not** reproduce the older 11% 10K decode advantage on this v0.7.0/spec-4 run; it was 6% behind ISTA on that fixture.
- UD-IQ3_XXS had one strong 120K cold decode sample but a much weaker warm follow-up. More paired runs are required.
- UD-IQ4_XS consistently cost 25–30% decode speed and additional host RAM without a demonstrated task-quality gain.
- Current evidence does not justify replacing ISTA IQ3_S.

## Next step

Use 20–30 real coding-agent tasks if pack quality is still in question. The existing tiny quality checks establish compatibility and basic tool semantics only; they cannot justify IQ4's measured speed and RAM cost.
