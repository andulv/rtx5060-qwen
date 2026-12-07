# Basalt v0.7.0 long-history concurrency

Four 65K-class sessions were warmed serially, then continued concurrently with roughly 1K-token output caps. Sampling was 1.0 / 0.95 / 20. The final status showed no queued requests or KV preemptions after each run.

## Flash-Next: spec 4

| Active | Aggregate tok/s | Wall time | Per-client tok/s | Draft behavior |
| ---: | ---: | ---: | ---: | --- |
| 2 | 47.37 | 22.65 s | 25.1–25.6 | Drafting active, 78–82% accepted in this tail |
| 3 | 47.05 | 33.39 s | 16.7–17.7 | Drafting active |
| 4 | 45.04 | 43.67 s | 12.1–13.2 | One client reported no drafts; the others had sparse drafting |

All continuations reused about 65,561 prompt tokens. Aggregate throughput stayed near 45–47 tok/s while each additional client substantially increased completion time. RAM use increased from 65.4 GiB at two active histories to 68.3 GiB at four; the GPU was near its full 15.1 GiB use. No preemptions occurred.

A diagnostic rerun with `--decode-timing --draft-log` at c=4 reproduced about 14.8 tok/s/client and zero draft counters in the final simultaneous phase. The draft log's final request records showed window size 1 (`W 1 ...`) rather than speculative windows, confirming that this path is not preserving the normal draft depth.

**Conclusion:** keep `max-running=1` for Flash-Next interactive one-agent traffic. `max-running=2/3` can move aggregate work modestly in short workloads, but with 65K histories it does not improve aggregate useful throughput and sharply worsens per-client latency.

## Qwen4: MTP 8, direct PLE

| Active | Aggregate tok/s | Wall time | Per-client tok/s | Status |
| ---: | ---: | ---: | ---: | --- |
| 2 | 189.98 | 10.19 s | 100.7–109.8 | 0 preemptions |
| 3 | 197.49 | 14.68 s | 70.3–73.1 | 0 preemptions |
| 4 | 204.00 | 19.45 s | 53.2–57.6 | 0 preemptions |

All continuations reused approximately 65,574–65,577 tokens. Aggregate useful throughput increased to c=4, but per-client time also rose. RAM stayed around 32–34 GiB and the GPU remained around 15.1 GiB. This confirms that Qwen4's batching benefit survives 65K histories on the measured hardware.

## Recommendation

- Flash-Next: preserve production `max-running=1`; investigate the c=4/one-token-window batch behavior before increasing concurrency.
- Qwen4: `max-running=2/3` can be useful when aggregate completion matters; 4 is the current short/65K throughput point, but should only be selected when 53–58 tok/s per client and 19 s completion are acceptable.
- Do not combine large simultaneous histories with longer context ceilings until the latter is validated independently.
