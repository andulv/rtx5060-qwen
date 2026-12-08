# Concurrent requests and context capacity — Basalt v0.7.0

**Date:** 2026-12-06  
**Status:** Historical capacity plan, not a standing load test. The [applied profile](29-production-tuning-profile-2026-12-07.md) records which limits were actually tested. Use [the lab workflow](lab.md) for new experiments.

**Scope:** Optimize **both retained models independently**: Qwen3.8-Flash-Next ISTA IQ3_S and Qwen4-35B-A3B NVFP4. This is not a model-selection or model-switch-cost study.  
**Start gate:** Do not begin performance experiments until the ongoing Mensa/browser tests have completed and their outputs are saved. Preserve the current default sampling from each pack. Use [26 — active campaign](26-two-model-basalt-optimization-campaign.md) and [21 — agent brief](21-agent-execution-brief.md).

## 1. Local concurrency measurements

Decode throughput below is **aggregate emitted tokens/s** for the stated synthetic essay workloads, not verified agent tasks/hour. Pack, drafter and engine differences prevent attributing cross-engine results to one scheduler component.

| Engine / profile | 1 active request | 2 active | 3 active | Interpretation |
| --- | ---: | ---: | ---: | --- |
| Basalt **v0.6.2** (historical) | ~63 | ~56.5 | **31.7** | Old three-request regression; not current Basalt behavior |
| Basalt **v0.7.0**, `max-running=1` | **55–58** | ~52 **queued** | Not measured | Current production single-stream-oriented configuration |
| Basalt **v0.7.0**, `max-running=3` | ~52 | **56.8** (28.1 + 28.7) | **62.3** (~21–22 each) | Genuine parallel decode, no aggregate collapse in this test |
| capy-flash v0.17.0, tuned multi | ~46 | **58.7** | **68.0** | Different model pack and KV/drafting approach; not scheduler-isolated |

- **Basalt v0.7.0 handles 2–3 simultaneous short decodes without catastrophic aggregate throughput loss** in the observed fixtures. At three clients it produces 62.3 tok/s, around **8–9% more aggregate work** than the best separate v0.7.0 `max-running=1` solo run (~57–58 tok/s).
- The same three-way profile gives **less performance per request** (~21–22 tok/s) than a solo request. For short jobs, sequential queueing may complete the first task sooner even when parallel work completes all tasks closer together.
- The old **31.7 tok/s** three-way value belongs to **v0.6.2**. Do not use it to justify a capy-flash scheduler port.
- These short synthetic requests **do not establish** that 2–3 active agent conversations of **100–200K tokens each** avoid KV preemption, expert cache displacement or queue latency.
- **Qwen4: no local concurrent-request throughput matrix is documented yet.** Basalt supports its shared KV-pool slots, but its useful limit on this RTX 5060 Ti is **unknown**. Do not replace this uncertainty with estimated slot ceilings.

Sources: [local 0.7.0 upgrade](24-basalt-v0.7.0-upgrade.md), [historical 0.6.2 matrix](results/2026-12-05-engine-comparison.md).

## 2. What happens when memory becomes constrained

Basalt **v0.7.0** documents a default **shared KV pool** for multiple running slots:

1. `max-running=N` caps **actively running requests**; further requests wait in the queue.
2. Each slot can in principle reach the model's configured `max-context`, but admission depends on shared KV capacity, GPU space and host memory. `max-running=8` does **not** guarantee eight full-length histories fit.
3. With insufficient KV pool capacity, Basalt parks **idle** conversations first; new requests then wait; a running slot that cannot grow may be **preempted**, with KV cells moved to RAM and restored later. This avoids immediate OOM in supported cases but can create severe latency spikes.
4. The present **conversation-cache-slots=6** describes **parked conversation histories**; it is not six simultaneous decoders.
5. Keep **`kv-pool` enabled**. Disabling it allocates a complete maximum-context KV for each running slot and can multiply memory requirements.
6. When KV requires more GPU space, the **expert cache can shrink**, increasing CPU/PCIe expert work and reducing decode speed before hard admission failure.

For Flash-Next on Basalt v0.7.0, **elastic KV** is available when `max-context >32768` and incompatible modes are off. It starts with roughly **32768 cells per active session** and borrows more cells from expert-cache memory as necessary. The startup log and **`GET /v1/status` -> `context.elastic_kv_ceiling`** report an estimated capacity; inspect it instead of inferring capacity from VRAM size alone. The limit is configuration-dependent.

**Important:** Flash-Next `int8` KV supports shared-window attention; the documented `q4_0`, `k8v4` and `k8v5` formats do not yet have the same shared-window batching at v0.7.0. Do **not** assume more aggressive KV compression improves concurrent throughput. Keep the validated `int8` baseline.

Capture `GET /metrics` (JSON/Prometheus), `GET /slots`, `GET /v1/status`, start logs, and engine logs. Record queue and preemption/restore events **only if actually observable**, plus KV occupancy, CPU/GPU expert-hit split, accepted draft rate, p95 TTFT/completion, PCIe traffic, RAM, VRAM and disk.

Sources: [Basalt v0.7.0 concurrent requests](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/running.md), [Flash-Next KV and slots](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/models/qwen38-flash-next.md).

## 3. Context length: current limits and planned increases

| Model | Current configured `max-context` | Upstream model / runtime capability | Proposed next experiment |
| --- | ---: | --- | --- |
| **Qwen4-35B-A3B NVFP4** | **262,144** | **Native 1,048,576 tokens** documented by Basalt v0.7.0 | **524,288**, then **1,048,576** with **one active request first** |
| **Qwen3.8-Flash-Next IQ3_S** | **262,144** | **262,144 base context**; Basalt supports experimental extension with **RoPE/YaRN** settings | Retain 262K as production baseline; optional 512K/1M with explicit YaRN in a separate later experiment |

**Qwen4 1M is a documented native ceiling, not a locally demonstrated capacity.** A 96 GB host and 16 GB GPU might not admit, retain, or efficiently decode a 1M context with this exact pack; measure startup, host pinned/checkpoint buffers, expert residency, PLE I/O, prefill and long-context correctness. Raising the configured maximum is **not automatically free**, even when the shared KV pool allocates cells as needed.

**Flash-Next past 262K changes positional processing.** YaRN/RoPE settings can affect even short prompts. Do not silently increase the production context. First complete the existing single-stream decode/prefill tuning, then create a separate experimental configuration with a recorded `rope-scale`, `rope-scaling` and `yarn-*` set after verifying the installed binary/pack. Pass short-context regression and long-context retrieval gates.

**Do not extrapolate total RAM linearly from a single past KV measurement.** Active KV, checkpoints, page-locked buffers, suffix-draft indexing and expert-cache displacement have different scaling. Capture incremental actual bytes for each context step.

Sources: [Qwen4 native 1M](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/models/qwen4-35b-a3b.md), [v0.7.0 context and YaRN settings](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/configuration/index.md).

## 4. Step-by-step test plan

Use one pinned Basalt v0.7.0 engine, one model loaded at a time, original model pack hashes and default sampling. Record exact `max-context`, `max-running`, `kv=int8`, KV-pool state, conversation-cache budget and effective drafter settings. Do not change the current production configuration for tests. Use the established staging/test port after the Mensa runs end.

### C0 — Establish controls

Capture single-stream baselines for **both models separately** under `max-running=1`, `max-context=262144`. Reuse the local tool/vision/cache gates without a new model selection exercise. Prepare fixed **8–16K**, **64–128K** and **200–240K** conversation-history fixtures and 1–1.5K generated-token tasks. Use distinct session IDs and explicit cold/warm cases.

**Metric definition:** Aggregate emitted tok/s must use **the sum of actual tokens generated divided by the common elapsed interval from first dispatch to final completion**. This can differ from summing API per-request decode rates. Report both and do not mistake shorter output/EOS for faster processing.

### C1 — Concurrency at the current 262K maximum (P1)

For each model, vary **`max-running = 1, 2, 3, 4`**, with up to the same number of simultaneous requests; at a fixed offered load, also compare parallel admission against the **`max-running=1` queued control**. If 4 remains stable and useful, test **6**, then **8**; otherwise stop.

Use **two workloads**:
- **Short histories:** 8–16K tokens each, to isolate batching/scheduler/drafter behavior.
- **Long histories:** 64–128K tokens each; extend to 200–240K **only after stable smaller-history results**.

Test both synchronized arrivals and real staggered agent/tool arrival traces, with parked histories restored across turns.

**For each configuration report:** total tok/s, per-client tok/s and completion time, p50/p95 TTFT, queue wait, GPU expert hits, draft acceptance, KV pool use, RAM/VRAM, swap/disk, parked/restored/preempted state, tool validity and number of completed tasks.

**Stop increasing concurrency** when useful work stops increasing, p95 completion deteriorates substantially, GPU experts get displaced to RAM/SSD, KV preemptions become frequent, or resource floors are reached. The useful number of active requests is a **measurement to be discovered**, not “3–5” or “64” from marketing/support limits.

### C2 — Qwen4 context increase at one active request (P1)

Hold `max-running=1`, `kv=int8`, sampler/drafter and resource settings fixed.

1. Control at `max-context=262144`.
2. Set **524288** and run identical short/medium prompts to check whether the *higher configured maximum alone* changes latency or memory; then fill 128K, 256K, 384K and ~500K as allowed.
3. Only if 512K is stable, set **1048576**. Test 128K/256K/512K/768K and near-1M histories, reserving room for output.
4. For every length, measure cold prefill/TTFT, cached follow-up decode, host pinned RAM, VRAM/expert hits, KV occupancy, PLE SSD/RAM I/O and **early/middle/late context retrieval** plus normal agent correctness.
5. If 1M is admitted but not useful due to latency, memory or retrieval failure, keep the smaller validated maximum.

**Do not disable the RAM guard, disable KV pool or sacrifice long-history cache integrity to force the advertised limit.**

### C3 — Context × concurrency (P2)

Only after C1 and Qwen4 C2 have useful results, test **two** long active histories (64/128K, then optionally 256/384K and 2×512K) with Qwen4. Try three long histories only if two fit without damaging GPU expert residency and useful completion times.

For Flash-Next, first repeat c=2/3 with **64–128K** at native 262K. Test 200–240K per client only after the memory-budget and preemption metrics remain healthy. Track `context.elastic_kv_ceiling` and whether the hardware has started trading expert cache for active KV.

**Do not start with 6–8 concurrent 512K/1M contexts**; first find the independent axis limits.

### C4 — Optional extended Flash-Next context (P2/P3)

After existing decode/prefill recovery:
- Pin native 262K as unmodified control.
- Create a separately named YaRN 524288 experimental profile and verify flags/source/metadata.
- Check old short-context tool/image/coding tasks, 262K retrieval, and >262K early/middle/late retrieval; compare TTFT, decode, RAM and GPU expert hits.
- Consider 1M only if 512K maintains adequate correctness and speed. **This is not an obligation** or a promised reachable limit.

## 5. Accept, stop and report

**Accept a configuration** if it provides a repeatable improvement in useful task throughput or target p95 completion while maintaining all tool/vision/cache gates and resource reserves. Use >=5 paired runs where practical; record exact engine and pack SHA/config diffs. A nominally higher slot count or context maximum is **not itself an improvement**.

**Hard stop:** CUDA OOM/paging, RAM safety-floor breach, severe SSD expert fallback, repeated KV preemption, corrupt conversation restore, persistent request errors, or large unexplained p95 slowdown. Distinguish expected longer cold prefill from stalls.

Write sanitized artifacts:
- `docs/results/YYYY-MM-DD-flash-next-concurrency-context.md`
- `docs/results/YYYY-MM-DD-qwen4-concurrency-context.md`
- `docs/results/YYYY-MM-DD-concurrency-context-summary.md`

The summary must contain separate, measured recommendations for **Qwen4** and **Flash-Next**: best `max-running` by workload, best **validated** `max-context`, and the first observed degradation threshold (or **not reached**). Do not mix different model packs or claim full simultaneous 1M availability from native context support.

## Sources

- [Local v0.7.0 upgrade and concurrency metrics](24-basalt-v0.7.0-upgrade.md)
- [Local old v0.6.2/capy-flash measurements](results/2026-12-05-engine-comparison.md)
- [Current deployment runbook](14-deployment-runbook.md)
- [Basalt v0.7.0 running and KV pool](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/running.md)
- [Basalt v0.7.0 Flash-Next memory/elastic KV](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/models/qwen38-flash-next.md)
- [Basalt v0.7.0 Qwen4 native context](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/models/qwen4-35b-a3b.md)
- [Basalt v0.7.0 configuration and YaRN](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/configuration/index.md)
