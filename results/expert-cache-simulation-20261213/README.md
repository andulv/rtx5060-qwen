# Expert cache simulation — 2026-12-13

## Decision

Test `--adapt-decay 0.98` first, with the existing Basalt 0.7.2 code and all other settings unchanged. This is the lowest-cost live test. The fixed-route model predicts fewer copies and more GPU hits. Do not change the production service without operator approval.

If the result is useful, make the per-layer promotion margin in `src/models/qwen4exp/serve/tier_rank.hpp` configurable (existing value 1.5). Test margin 3.0 and then 4.0 with decay 0.98. These are candidates, not proven production settings. Obtain a separate normal-workload trace before selecting final defaults.

## Input and validation

Input: [schema-1 capture](../expert-cache-trace-20261213/README.md), Git blob `86737e71294ef01a289d885614291b1badb36a44`, capture build `751354bf2` (Basalt 0.7.2). Gzip CRC and uncompressed length verified. The raw SHA-256 is in the capture manifest; the Node CLI computes it on each run. The in-chat replay used the same simulator core in a JavaScript runtime, not the Node CLI.

- 80,036 ordered events; 1,500 complete windows, 48 layers, 512 experts/layer, 2,155,680 routed rows, 1,571,494 distinct (window, layer, expert) groups.
- 1,373,794 measured GPU hits, 781,886 CPU activations. Replayed residency agrees with every execution kind. Observed row/group hit rates: 63.7290% / 60.0820%.
- 50,233 planned moves (101.307776 GB), 50,171 ready. Capture ends with the last round in flight. 9,892 of 45,781 tracked admissions that were subsequently adaptively evicted had no recorded GPU use (21.6%).
- Physical slot counts: 4,346–4,779; cache bytes: 8.946–9.830 GB. During prompt chunks some slots are loaned; logical expert ownership can be temporarily lower (minimum 1,353). There are 41 changes to inferred per-layer logical allocations, including loan changes.
- The approximate baseline predicts 63.7673% row hits, 60.0282% group hits and 49,277 planned swaps (99.3607424 GB). This is close to the observed aggregate, but it does not reproduce all swap decisions. Usage checkpoint relative L1 differences are approximately 13.29%, 11.83%, 0.005%, and 0.86%. The exact recorded-residency audit is separate from the policy replay.

## Main results

Adaptive traffic only; decimal GB. Group hit = all routed rows for an expert within one window/layer execute in VRAM. Candidate groups use a resident/nonresident decision at that boundary. Planned traffic counts a move once, not once per phase. Resize admissions are counted separately.

| Policy | Row hit % | Group hit % | Planned moves | Adaptive H2D GB |
|---|---:|---:|---:|---:|
| Observed | 63.729 | 60.082 | 50,233 | 101.308 |
| Approximate baseline (.85, 1.5) | 63.767 | 60.028 | 49,277 | 99.361 |
| .90, 1.5 | 64.029 | 60.281 | 48,300 | 97.652 |
| .95, 1.5 | 64.386 | 60.610 | 43,596 | 88.372 |
| **.98, 1.5 (configuration only)** | **64.411** | **60.600** | **36,963** | **75.006** |
| .99, 1.5 | 64.269 | 60.465 | 33,460 | 67.905 |
| .95, 3.0 | 64.093 | 60.200 | 34,068 | 68.963 |
| .98, 2.0 | 64.274 | 60.435 | 33,786 | 68.509 |
| **.98, 3.0** | **63.986** | **60.106** | **28,293** | **57.338** |
| .98, 4.0 | 63.727 | 59.802 | 23,903 | 48.422 |
| .99, 4.0 | 63.584 | 59.694 | 21,633 | 43.845 |
| .95, 3.0, cap 54 | 63.171 | 59.368 | 24,134 | 48.738 |
| .85, 1.5, cap 27 | 61.707 | 57.578 | 13,106 | 26.312 |

Relative to the approximate baseline, decay .98 alone reduces planned adaptive bytes by 24.5%, improves row hits by 0.64 percentage points, and improves group hits by 0.57 points. It is better on both halves of this trace. Decay .98 with margin 3 cuts bytes by 42.3% with a small positive row/group hit change. Margin 4 saves 51.3%, with a 0.04-point row hit loss and a 0.23-point group hit loss. Prefer the configuration-only test first. The saturation limit and cadence are held to the observed trace; a real change may affect both.

At 13.9 GB/s, saved adaptive H2D bytes for .98/1.5, .98/3 and .98/4 correspond to 1.17, 2.02 and 2.44 ms per window respectively if fully serialized. Actual exposed copy time can be much less; overlap, CPU jobs and contention are not modeled. This is a traffic-based bound on serialized transfer time, not a predicted latency or tok/s gain. Resize loads are estimated at 17.476 GB for each dynamic candidate; actual loan/resize traffic is not known, so do not add candidate resize bytes to observed adaptive bytes as if measured.

Sensitivity: repeat a subset with the recorded protected expert IDs ignored. The approximate baseline gives 63.746% / 99.408 GB, .95/3 gives 64.107% / 69.240 GB, and .98/4 gives 63.774% / 48.644 GB. The large traffic reductions remain. Protection is an approximation because a different policy can change which experts own loaned slots.

## Static placement and future-aware reference

| Reference | Evaluation windows | Row hit % | Group hit % |
|---|---|---:|---:|
| Observed | 751–1500 | 64.888 | 60.987 |
| Static per-layer, trained on windows 1–750 | 751–1500 | 57.345 | 54.070 |
| Static global byte-density, trained on windows 1–750 | 751–1500 | 57.942 | 54.768 |
| Static per-layer, full-trace hindsight | 1–1500 | 64.069 | 60.011 |
| Static global byte-density, full-trace hindsight | 1–1500 | 64.994 | 60.983 |
| Future-group-bypass | 1–1500 | 85.415 | 83.047 |

Global static reference sorts experts by activation count / blob bytes and fills the recorded logical byte budget. It does not model slot fragmentation, setup or resize copy costs. It is a hypothetical allocation, not a deployable policy. The held-out profile shifts more capacity to e.g. layers 1, 8, 10, 12 and 13, but the benefit over per-layer static is only 0.60 points. It is not a test of dynamic cross-layer reallocation.

The future-aware reference keeps the experts with the earliest next group use at each layer/window boundary, with CPU bypass. It can load a demanded expert after the group completes, without copy delay or an adaptive-round limit. It plans 187,947 moves (380.578 GB). This shows substantial theoretical hit-rate headroom, but the extra traffic and impossible foresight make it unsuitable as a real latency policy. It is not a mathematical upper bound for batched, variable-size, asynchronous execution.

## Reproduce

Use Node.js 20 or later. No packages or GPU are required. Run these commands from the repository root. The result JSON has aggregate counters, per-layer counters and first/second-half counters. Keep the input trace private. Do not publish new raw traces.

```sh
node tools/expert-cache-sim.test.cjs
trace=results/expert-cache-trace-20261213/trace.jsonl.gz
node tools/expert-cache-sim.cjs "$trace" /tmp/replay-dynamic.json
node tools/expert-cache-sim.cjs "$trace" /tmp/sweep.json --sweep
node tools/expert-cache-sim.cjs "$trace" /tmp/config-sweep.json --config-sweep
node tools/expert-cache-sim.cjs "$trace" /tmp/sensitivity.json --sensitivity
node tools/expert-cache-sim.cjs "$trace" /tmp/references.json --reference-only
```

The synthetic core test passed in the JavaScript execution environment; the Node CLI wrapper and checked-in test have not been executed under Node on the server. The full trace was run through the checked-in simulator core. The first fixed-budget run (`replay.json`) is retained for comparison only; it overestimates the available cache and is superseded by the dynamic replay. The current default also includes the new global reference policies, which are stored separately in `references.json`.

Result files: [dynamic](replay-dynamic.json), [sweep](sweep.json), [config-only and nearby settings](config-sweep.json), [protection sensitivity](sensitivity-no-protection.json), [reference algorithms](references.json).

## Model limitations and next test

The replay uses all executed target route rows, including rejected speculative rows. It uses the actual initial residency, observed capacity changes and move-phase timestamps. Each candidate maintains its own heat and residency, ranks same-layer swaps by gain, uses observed adaptation opportunities and caps, and applies prompt histogram seeding (64-token scale, 0.3 carry, top 32 nonresident experts). It uses deterministic tie-breaking rather than the C++ sort's exact tie order. Candidate capacity changes evict colder experts or admit hotter experts immediately; they do not reconstruct Basalt's physical loan/return scheduling. Recorded protected IDs are reused by default. No ordered prefill or MTP trace is available. The input is one continuous workload, not an independent validation set. Counterfactual placement can change numerical rounding, emitted tokens and later routes. All adaptive results are exploratory, not observed server speedups.

Run a small live comparison on a separate test installation with the same pack, current context, spec depth, CPU affinity and other configuration. First test 0.85 vs 0.98 decay, with the original binary. Record actual route hit rate, adaptive ready/planned copies, normal uninstrumented decode and useful task completion time, as well as output quality. Use a second capture or repeated representative task if useful. Only if the configuration-only result is promising, add a configurable promotion margin and test 0.98/3.0 and 0.98/4.0. Do not promote a policy based on this trace alone.
