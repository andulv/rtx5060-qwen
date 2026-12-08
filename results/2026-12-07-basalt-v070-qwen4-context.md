# Qwen4 context capacity on Basalt v0.7.0

Qwen4 MTP 8, direct PLE, int8 KV, one active request. The prompt held three deterministic canaries at the beginning, middle and end and asked for all three values as compact JSON.

## 524,288 configured context

| Actual prompt tokens | Target | TTFT / average prefill | Decode | Retrieval |
| ---: | ---: | ---: | ---: | --- |
| 213,200 | 128K | 25.1 s / 8,498 tok/s | 107.4 tok/s | 3/3 |
| 379,739 | 384K | 52.1 s / 7,283 | 145.8 | 3/3 |
| 435,200 | 256K | 60.8 s / 7,153 | 115.7 | 3/3 |
| 487,601 | 490K | 71.7 s / 6,800 | 125.2 | 3/3 |

The first two probes used an overly token-efficient estimation formula and therefore overshot their nominal target, so prompt-token count is the authoritative x-axis. All 3 canaries were retrieved correctly at 487,601 tokens.

## 1,048,576 configured context

| Actual prompt tokens | TTFT / average prefill | Decode | Retrieval / result |
| ---: | ---: | ---: | --- |
| 509,978 | 74.4 s / 6,854 tok/s | 69.1 tok/s | 3/3 |
| 770,508 | 404.6 s / 1,905 tok/s | 55.9 | 3/3, severe prefill cliff |
| 986,232 | 500 | — | Refused: KV pool had no room and no running slot to preempt |

After the failed near-1M request, the status endpoint reported `elastic_kv_ceiling=821248`. The engine admitted roughly 770.5K and retrieved all three canaries, but prefill collapsed from about 6.9K tok/s at 510K to 1.9K tok/s at 770K. A 986K prompt was refused because the current one-GPU KV pool could not admit it.

## Operational conclusion

- Native 1,048,576 is advertised/configurable, but it is not a usable local ceiling with this 16 GiB, one-GPU setup and resident expert profile.
- **487,601 tokens** at a 524,288 configured ceiling was fully correct and useful.
- **770,508 tokens** is technically retrievable with a 1,048,576 config, but its 6.7-minute TTFT is too slow for normal use.
- The measured local elastic ceiling in this run was **821,248**, below the 986,232-token attempt.
- Keep production at 262,144 until there is a workload need for a larger validated profile. If extended context becomes important, 512,000 is the first reasonable operating point; 1M is not recommended.
