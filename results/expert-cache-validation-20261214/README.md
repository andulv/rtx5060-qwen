# Expert cache validation — 2026-12-14

## Status

The training sweep uses the original 0.85 trace. The frozen 48-layer profile and global policies have been evaluated on the separate complete 0.98 trace (1,500 windows), in commit 71e4d9c. The partial 1,184-window trace still needs replay. This note summarizes existing results; it does not claim a new replay.

## Complete holdout

| Decay | Margin | Row hit % | Group hit % | Planned GB | Reduction vs replay baseline |
|---|---|---:|---:|---:|---:|
| 0.98 | 1.5 | 67.146 | 62.947 | 76.307 | 0% |
| 0.99 | 1.5 | 67.186 | 62.975 | 71.279 | 6.6% |
| Per layer | Per layer | 66.957 | 62.700 | 64.988 | 14.8% |
| 0.98 | 3 | 66.878 | 62.632 | 62.791 | 17.7% |
| 0.99 | 3 | 66.871 | 62.608 | 57.531 | 24.6% |
| 0.98 | 4 | 66.645 | 62.348 | 53.144 | 30.4% |
| 0.99 | 4 | 66.633 | 62.331 | 48.790 | 36.1% |
| 0.99 | 6 | 66.237 | 61.871 | 35.922 | 52.9% |
| 0.99 | 8 | 65.789 | 61.396 | 27.460 | 64.0% |

Source: holdout-complete.json. GB means decimal GB. Planned bytes exclude cache resize and demand transfers. Simulated resize volume is 15.271 GB for each candidate. Do not convert these savings directly to decode throughput. The 0.99/3 and 0.99/4 policies also reduce planned bytes relative to the 0.98/1.5 baseline on the training trace, but lose 0.614 and 0.906 percentage points in group hit rate, respectively.

## Replay audit

Recorded residency reproduces observed row and group hits. The recorded-policy simulation differs from observed row hits by -0.063 percentage points and from observed planned volume by +7.52%. Usage checkpoint relative L1 errors reach 0.606, and there are 15,121 snapshot corrections. Thus aggregate hit agreement does not establish exact policy replay. The trace excludes ordered prefill and individual MTP drafter routes. Policy replay uses recorded protection, capacity and scheduling events; counterfactual timing and throughput are not measured.

## Remaining validation

Run from the repository root with Node.js. Keep the profile unchanged. Do not select a new profile from the holdout.

```sh
node tools/expert-cache-sim.cjs \
  results/expert-cache-decay098-2026-12-13/partial-1184.jsonl.gz \
  results/expert-cache-validation-20261214/holdout-partial.json \
  --allow-partial --validation-sweep \
  --profile=results/expert-cache-validation-20261214/layer-profile.json
```

Verify 1,184 complete windows, partial=true, trace SHA-256, zero classification mismatches and zero unknown event kinds. Report checkpoint errors, planned/ready/resize bytes, row/group hit rates, and first/second-half results. Check whether the two holdout captures overlap before treating them as independent samples. Do not describe the partial capture as a complete run.

## Server experiment priorities

Use a matched workload and identical model, context, cache budget, concurrency and sampling settings. Compare 0.98/1.5, 0.99/1.5, 0.99/3, 0.99/4 and optionally 0.99/6. Include existing 0.98/3 and 0.98/4 if matched data are available. Record decode throughput, TTFT, acceptance, draft length, cache hits, adaptive bytes and demand-transfer bytes separately. Repeat runs and distinguish warm and cold cache states. Prefer global settings before adding layer-specific configuration complexity. The frozen profile is not clearly superior to global alternatives on the complete holdout.

Investigate the usage checkpoint divergence before relying on finer-grained policy optimization. In particular, check prefill seeding, adaptation rounds with zero recorded planned moves, protection assumptions and snapshot reconciliation.


## Physical slot allocation comparison

Use `tools/expert-cache-physical-allocation.cjs` to compare fixed per-layer quotas, exact size classes,
ideal best-fit across physical slot capacities, and ideal free-byte allocation. Each policy receives the same
observed occupied physical slots and causal heat (decay 0.98 at recorded rounds). Compare the row/group hit rate,
newly loaded bytes, resident count, and unused capacity. Capacity or observed quota changes force an immediate
replan; report the number of replans as well as the requested interval.

```sh
node tools/expert-cache-physical-allocation.cjs --self-test
node tools/expert-cache-physical-allocation.cjs \
  results/expert-cache-decay098-2026-12-13/partial-1184.jsonl.gz \
  results/expert-cache-validation-20261214/physical-allocation-partial.json
```

This is an idealized target-selection experiment, not a replay of the v0.7.3 runtime's bounded one-for-one swap
policy. It does not simulate RAM spare capacity, relocation traffic, copy latency, protected experts, prompt seeding
or the adaptation pipeline. Best-fit's targets can rearrange retained experts without charging for relocation.
All policies charge only newly loaded blob bytes. Free-byte allocation includes 256-byte alignment.
Do not interpret a target hit-rate difference as a throughput prediction.
