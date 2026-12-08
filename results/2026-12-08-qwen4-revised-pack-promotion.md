# Qwen4 revised pack: measured and promoted

Date: 2026-12-08

## Decision

Promoted the revised Qwen4 NVFP4 pack to the production router config:

- New: `/srv/basalt/models-qwen4/Qwen4-35B-A3B-NVFP4-09bc931b.basalt`
- SHA-256: `09bc931b1a7b8e2544fcc2b9d8c567f72e778fd4b4cbad0d7c21f7a74e3d07c0`
- Old pack retained: `/srv/basalt/models-qwen4/Qwen4-35B-A3B-NVFP4.basalt` (`bf3508be…`)
- Old config retained: `/srv/basalt/basalt_config.json.pre-09bc931b-20261208`
- Engine unchanged: Basalt v0.7.0
- Qwen4 settings unchanged: MTP 8, int8 KV, direct PLE, 256 in-flight, 524,288 context, four serving slots

This was a pack-only promotion. No experimental CPU, drafting-policy or batch-round flag was enabled.

## Matched A/B

Hardware was the RTX 5060 Ti 16 GB / Xeon E-2378 host. The comparison used the same locally built Basalt `1c07d9be` experiment binary (based on `03e897d4`) and the same model settings. Requests used the same prompt, seed and fixed 1,000-token cap.

| Test | Old pack `bf3508be` | Revised pack `09bc931b` | Result |
| --- | ---: | ---: | ---: |
| 10K essay, warm decode | 138.1 tok/s | 142.4 tok/s | +3.1% |
| Essay draft acceptance | 64.4% | 57.9% | lower, but end rate improved |
| Strict JSON, three runs | 189.2 tok/s, 3/3 valid | 218.2 tok/s, 3/3 valid | +15.3% |
| Structured draft acceptance | 70.8% | 78.1% | +7.3 points |
| Cold 10K TTFT | 2.04 s | 1.86 s | not isolated from file-cache state |
| Warm 10K TTFT | 0.02 s | 0.02 s | unchanged |

Production was then switched to the revised file with the unmodified v0.7.0 engine. One strict schema request completed successfully at **219.5 tok/s**, 632 generated tokens, valid JSON, and 463/612 accepted drafts.

## Negative screens (not promoted)

- Flash-Next `qfn_round_mul=2` restored nonzero speculation under four simultaneous requests (69.6% acceptance), but aggregate throughput fell from 59.4 to 54.6 tok/s. The control had zero offered drafts. This route is not useful on the tested short, four-client workload.
- `mtp_rule=1` reduced Flash-Next warm decode from the 57.6 tok/s control to 54.2 tok/s.
- `cum_scale=0.8` and `1.2` measured 52.3 and 56.8 tok/s respectively; neither beat 1.0.
- `iq3s_exact_single=1` and `cpu_tail_weight=2` showed only about 3% first-screen gains in four-run samples, within the run-to-run variation seen during the campaign. They were not repeated or promoted. `cpu_tail_weight=8` was neutral/slightly worse.

## Storage cleanup

To keep a rollback pack without leaving the filesystem below Basalt's 4 GiB free-space floor, the inactive Hugging Face cache for unrelated Qwen3.8-27B downloads and a dated duplicate `/home/herder/catherder-dev.tar.gz` archive were removed. The corresponding working trees and all serving packs remain intact. About 6.1 GiB was free after promotion.

## Rollback

1. Point the Qwen4 `model` entry in `/srv/basalt/basalt_config.json` back to `/srv/basalt/models-qwen4/Qwen4-35B-A3B-NVFP4.basalt`, or restore `/srv/basalt/basalt_config.json.pre-09bc931b-20261208`.
2. Restart `basalt-qwen38.service` and validate Qwen4 plus one normal request.

After promotion and validation, Flash-Next was restored as the currently loaded production model. Port 9932 is stopped; no experimental engine remains active.
