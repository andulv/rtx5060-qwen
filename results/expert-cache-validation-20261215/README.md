# v0.7.3 bounded slot-swap simulation — 2026-12-15

## Run

The simulator uses the complete upstream-default trace in main commit
`033774e069d6683994e14216eac76659d53ecb31`. It contains 1,500 windows,
2,521,920 routes and 489 adaptation rounds. The trace gzip CRC32 and ISIZE
were verified. The nine synthetic tests passed. The C++ engine test still
requires a server run.

From the simulator branch, extract the trace from the recorded commit:

```sh
node tools/expert-cache-slot-swaps.cjs --self-test
git show 033774e069d6683994e14216eac76659d53ecb31:results/v073-cache-policies-2026-12-15/upstream-default/trace.jsonl.gz > /tmp/v073-trace.jsonl.gz
node tools/expert-cache-slot-swaps.cjs /tmp/v073-trace.jsonl.gz /tmp/v073-slot-swaps.json
```

The result is in [slot-swaps-v073.json](slot-swaps-v073.json). The simulator
keeps physical slot IDs and capacities. It compares local and equal-size
allocation with bounded best-fit swaps. The best-fit score is gain divided by
incoming bytes plus lambda times unused bytes in the destination slot. Lambda
is 0 for the current runtime; 1, 2 and 4 are experimental alternatives.

| Policy | Row hit % | Group hit % | Swaps | Load GB | Group-miss GB proxy | Mean unused MB |
|---|---:|---:|---:|---:|---:|---:|
| Observed upstream | 69.570 | 64.882 | 48,154 | 97.342 | 1277.182 | 0 |
| Simulated upstream | 70.808 | 66.039 | 48,150 | 97.332 | 1235.368 | 0 |
| Local margin 4 | 70.766 | 65.790 | 21,573 | 43.814 | 1244.421 | 0 |
| Equal-size | 71.564 | 66.773 | 22,503 | 45.711 | 1208.737 | 0 |
| Best-fit | 71.610 | 66.783 | 22,530 | 45.692 | 1221.734 | 113.911 |
| Best-fit lambda 1 | 71.641 | 66.829 | 22,796 | 46.181 | 1215.588 | 73.976 |
| Best-fit lambda 2 | 71.638 | 66.831 | 22,945 | 46.498 | 1215.157 | 70.849 |
| Best-fit lambda 4 | 71.643 | 66.834 | 22,952 | 46.510 | 1214.974 | 70.589 |

All non-default candidates use decay 0.98 and promotion margin 4. GB and MB
are decimal units. Group-miss bytes sum the blob size once per missed
expert per layer/window; they are not measured PCIe traffic.

## Interpretation

Best-fit improves row hit rate by only 0.045 percentage points over equal-size
and raises the group-miss byte proxy by 13.0 GB. It leaves about 114 MB of
occupied physical slot capacity unused on average. Penalizing that capacity
reduces fragmentation, but does not beat equal-size on the group-miss byte
proxy. Equal-size is the simpler next server reference.

The simulated upstream row hit rate exceeds observed by 1.24 percentage
points. Immediate placement, recorded scheduling/caps/protection, approximate
heat seeding and the lack of RAM spare constraints or copy delays limit
absolute accuracy. This is a controlled fixed-route model, not a runtime
speed estimate. The trace contains upstream traffic only; there is no
ordered best-fit trace in the new server snapshot. Validate findings on
independent traces and matched server runs before changing the runtime.

The original physical-allocation simulator remains an ideal target-selection
reference. This new simulator is a separate bounded policy experiment.
