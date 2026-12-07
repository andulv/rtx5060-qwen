# Flash-Next YaRN context extension screening

Experimental Basalt v0.7.0 profile: `max-context=524288`, `--rope-scaling yarn --rope-scale 2 --yarn-orig-ctx 262144`, spec 4, int8 KV, one request. Native 262,144 remains the production control.

## Retrieval and latency

| Actual prompt tokens | TTFT | Average prefill | Decode | Result |
| ---: | ---: | ---: | ---: | --- |
| 124,025 | 54.7 s | 2,266 tok/s | 37.6 tok/s | 3/3 canaries |
| 249,451 | 115.2 s | 2,165 | 42.1 | 3/3 |
| 379,728 | 203.0 s | 1,870 | 47.5 | 3/3 |
| 487,590 | 477.4 s | 1,021 | 41.9 | 3/3 |

The first 128K and 384K attempts used a 32-token output cap and produced truncated pretty JSON; canaries were present but the late value was cut. Re-running with a 64-token cap returned complete 3/3 JSON.

## Findings

- YaRN retrieval remained correct through 487,590 tokens in this deterministic canary test.
- The context extension is very slow. TTFT rose from 55 s at 124K to 477 s at 487K.
- Prefill collapsed from 2.27K tok/s to 1.02K tok/s as the context grew.
- This run establishes a correctness point, not practical production usability.
- No 1M Flash-Next trial was justified: 524K already takes nearly eight minutes at the top of the tested range.

Keep native 262,144 for production. Investigate YaRN only if the prefill cliff can be profiled or if an application has an explicit overnight/offline large-context use case.
