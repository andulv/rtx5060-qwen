# Low-risk Basalt tuning plan for the current Flash-Next IQ3_S

**Current work order (2026-12-06):** This page records the *older v0.6.2-oriented Flash-Next tuning plan*. Basalt **v0.7.0** is installed, with a measured single-stream decode regression that must be isolated first. Both Flash-Next and Qwen4 are retained. Use [26 — two-model performance campaign](26-two-model-basalt-optimization-campaign.md) and [current execution brief](21-agent-execution-brief.md) for priorities, baselines, default-sampling policy and the condition to start only after the Mensa/browser tests finish. Do not run old v0.6.2 flags or profiles blindly on v0.7.0.

**Date:** 2026-12-06
**Status:** Proposed experiment campaign. The settings below have not all been tested on Basalt.
**Baseline:** Basalt v0.6.2, converted Qwen3.8-Flash-Next ISTA GSQ-RCO IQ3_S, one RTX 5060 Ti, Xeon E-2378, 96 GB RAM, driver 620.73.04, kernel 7.0.0-44-generic, iommu=pt.

## Goal and practical priority

Improve **warm interactive coding-agent latency** and reliability without changing model weights. Local workload data show:
- 78% of turns add **at most 1K** prompt tokens;
- 97–98% of prompt tokens are usually reused;
- 5–6 interleaved conversations can reach 50–146K tokens;
- common output length is 1–1.5K tokens;
- vision screenshots and tool calls occur regularly.

A +10% greedy decode result that worsens parked conversation recall, tool calling, or sub-1K prompt TTFT is not a useful optimization.

**Do not create a new engine fork for these experiments.** Start with supported flags and a separate run profile. Keep the current service's config and binary unchanged as the control.

Reference results: [2026-12-05 engine comparison](results/2026-12-05-engine-comparison.md), [system tuning](13-system-and-driver-tuning.md), [subcomponent review](15-subcomponent-knowledge-base.md).

## Establish a new post-upgrade baseline

Existing before/after measurements were not always run under exactly the same cache state. Collect a new balanced baseline under the current 620 driver before any tuning.

| Fixed fixture | Existing approximate post-upgrade reference | Re-measure |
|---|---:|---|
| 938 new tokens, cold | 1.28–1.29 s | TTFT, prefill, CPU/GPU utilization |
| 1,473 new tokens, cold | 1.51 s | TTFT, prefill |
| 4,009 new tokens, cold | 2.70 s | TTFT, prefill |
| 8,185 new tokens, cold | 4.10 s | TTFT, prefill |
| 120K cold history | 51.6 s TTFT; 2,327 new tokens/s | TTFT, cache traffic, prefill |
| 10K warm, three 1K outputs | 63.0–63.2 tok/s | Decode, drafting acceptance |
| 120K warm follow-up | 1.47 s TTFT | Parking/restoration |
| Soak, 5–6 histories | Current 40-minute test: zero errors | p50/p95 TTFT and restore/eviction counts |

The values are **reference observations**, not thresholds that every subsequent run must reproduce exactly. If current baseline differs materially, explain it before drawing conclusions.

Use the existing local harness (paths from the runbook):
- /home/herder/inference-tests/engine_gates.sh
- decode_probe.py, prefill_probe.py, req4k.py, pair120k.py
- concurrent_probe.py, soak_agent.py and vision_read_test.py

Copy sanitized versions and a usage guide into this repository first. Keep private fixture text off GitHub.

## Experiment B0 — Confirm no quality-changing shortcuts are enabled

Before any performance tuning, capture:
- exact Basalt binary and model pack hashes;
- tool-call grammar mode and reasoning/sampling settings;
- DFlash2/MTP selected and **actually loaded** (not just requested);
- draft depth, adaptive tier, expert cache size and hit rate;
- route-prior, route-tail-skip, relaxed-drafting or equivalent approximate flags, if supported;
- max-running / KV pool, conversation cache budget;
- CPU workers and CPU/GPU prompt share.

**Gate:** 10/10 smoke, forced tool_choice required valid, 5/5 retrieval, 4/4 screenshot tests, no poisoned conversation restore.

Do not enable lossy routing changes to claim a pure same-weight speedup. If the incumbent uses any such flag, document it and compare quality separately.

## Experiment B1 — CPU worker and affinity sweep (P0, config only)

The server has eight physical cores and 16 logical threads. Basalt auto-selects a worker count using physical-core topology and host reservation. An optimum under simultaneous GPU/PCIe traffic may differ from CPU-only peak throughput.

Configurations:
1. Current auto/default (control).
2. --pool-workers 4.
3. --pool-workers 6.
4. --pool-workers 7.
5. --pool-workers 8.
6. --pool-workers 10 or 12, **only if** oversubscribed/SMT operation is supported and worth checking.

Hold other flags constant. Use the same short-prefill, long-prefill and 10K/120K decode fixtures. Test the best two settings with **two active clients**, and measure host CPU contention with Caddy/Keycloak/CatHerder service threads.

Record CPU expert ms/window, GPU idle time, DDR4 bandwidth, TTFT, emitted tok/s, p95 and worker frequency. If the best value is within ~2–3% of auto, **keep auto**.

Basalt supports --pool-workers and its own hardware probe:
https://github.com/jesdga95/basalt/blob/main/docs/probe.md

## Experiment B2 — Hybrid prompt treatment near the 1K–2K boundary (P0)

Strata's prior tuning showed a sharp threshold effect around **2,048 new tokens** on this host. Basalt performed well at its own default, but the equivalent Basalt-specific cost model has **not** been systematically swept on this machine after the 620 driver upgrade.

Test:
- 338, 938, 1,473, 1,767, 2,047, 2,465, 4,009, 8,185 and 16K **new** tokens;
- cold new conversations and warm short additions to a 120K parked conversation;
- record CPU expert cost versus GPU stream cost for each chunk.

The local knowledge base cites a **GGUF-bank** cost setting, gguf-hybrid-cost, with a three-number reference of **35,3.6,100**. This flag was described in the local agent's journal, but was **not found in the currently indexed upstream configuration reference**. Inspect the pinned Basalt v0.6.2 binary help/source and its actual startup log before using it. If it exists, vary only one parameter at a time around the local reference; record units exactly. Do **not** fabricate a CLI spelling, or apply this to an incompatible model pack.

The documented **--prefill-cpu-share** setting is Flash-Next-specific and applies to streamed prompt experts. Use it as a second axis only if the current model path actually selects that implementation. Probe its 0/0.6/1 modes or use basalt-probe recommendations.

Keep the default if changes produce no reliable reduction in time for common sub-1K turns. A speedup only on 16K cold prefill is lower priority than a regression in common follow-up turns.

Official reference: https://github.com/jesdga95/basalt/blob/main/docs/models/qwen38-flash-next.md and https://github.com/jesdga95/basalt/blob/main/docs/configuration/index.md.

## Experiment B3 — Drafter cost and window policy (P1)

Previous Strata tests found:
- DFlash2 won some long follow-ups versus MTP, with lower drafter VRAM.
- A fixed speculative verify-window cost table gave +12% decode on one 10K fixture.
- More draft depth was not necessarily better.
- Reduced draft-vocabulary experiments were inconclusive.

**These results are not automatically portable to Basalt.** First inspect whether the converted IQ3_S Basalt pack includes a valid DFlash2 path or only MTP; confirm support via --help/start logs. Then compare, if supported:

| Mode | Measurement |
|---|---|
| Speculative decoding off | Plain target-model speed / VRAM |
| Default drafter and depth | Accepted drafts/window, passes/s, CPU/GPU overlap |
| Lower draft depth | Can reduce verification waste or improve two-client fairness |
| Alternate MTP/DFlash2 | Only if installed/compatible, quality gate first |
| Alternate fixed/adaptive policy | Only if Basalt version has a documented control |

Use code edits, structured tool calls and copied-context responses, not essays alone. The optimum may differ by workload. Always report **accepted** tokens and task wall time.

Do not revisit draft-vocabulary subsets by default: they were already measured as non-repeatable on this host in the Strata-era runs.

## Experiment B4 — Expert tier, PCIe and KV budget (P1)

The measured PCIe link is gen4 x8, about 7.7 GB/s H→D. The CPU handles nonresident experts in the host RAM tier. Strata's best miss-copy fraction on this machine was about 0.35, but Basalt's cost model and scheduling are different. **Do not copy 0.35 as a Basalt optimum.**

Measure for identical fixture and cache state:
- VRAM resident experts and cache-hit ratio at start and after 10/50/200 windows;
- CPU-expert compute time, PCIe copy count and bytes, queue/overlap duration;
- KV resident cells and GPU memory headroom for 1 and 2 active sessions;
- initial expert profile versus warmed adaptive profile;
- misses per layer and long-tail completion time.

Try only **supported** tier-reserve and placement knobs, varying one variable. Hold KV format and maximum context fixed. A change that raises cache hit rate but increases transfer time or evicts KV is **not a win**.

The current 16 GiB / six-slot parked conversation cache is a baseline requirement, not a tuning knob to switch off casually. Basalt's default conversation-cache-mib=0 caused one 120K history to be reread in the local tests.

## Experiment B5 — Real interleaved-agent concurrency (P1)

The synthetic comparison showed:
- Basalt two clients ~56.5 aggregate tok/s.
- capy-flash two clients ~58.7 aggregate tok/s (**only ~4% apart**).
- capy-flash three clients 68 aggregate tok/s versus Basalt ~31.7, with important differences in pack, draft settings and API.

This does not prove that capy finishes two agent tasks faster. Test:
- serial queue (max-running 1) versus **max-running 2** on Basalt where the pinned model supports it;
- two 4K contexts, then a short 4K plus a 64K session;
- two long 32K–120K histories with alternating tool calls and pictures;
- per-agent **time to verified completion**, not only combined decode.

Run capy-flash only as a separate best-system comparison; document its tool_choice required limitation. Prefer serial queue unless two active clients improve useful throughput **and** latency fairness under real traces.

The newer Basalt serving API uses --max-running rather than generic --batch/--parallel in some model paths. Check the **v0.6.2** help/log for exact behavior.

## Experiment B6 — Restore, image cache and long-term stability (P1)

The current model often spends far more time re-reading history than generating the next response when conversation caching breaks.

Test:
- 5–6 histories (50K, 65K, 120K, 146K), alternating at a realistic cadence.
- Image turn with the same picture bytes, then a changed picture at the same position; confirm correct cache identity and no silent stale reuse.
- Warm continuation after new unrelated requests; parked RAM and SSD-tier restore paths.
- Engine restart/reload when possible, expected cache invalidation and model-source hash behavior.
- Kill/cancel a client request mid-stream; then resume the correct conversation.
- Monitor 3–7 days of development/staging traffic if the server is used regularly; record log events rather than claiming background work here.

Keep **--vision dynamic** and at least the locally validated 2,048-image-token budget (where compatible). Measure encoder VRAM borrowing and return.

## Acceptance and stopping rules

- **Mandatory quality:** all original smoke/retrieval/tool/vision gates remain green. No silent loss of a parked conversation.
- **Performance:** target at least **3% reproducible improvement** on a primary, relevant metric after five or more paired runs, with spread smaller than effect size. Prefer **5%+** for a persistent code change.
- **End-to-end:** no material reduction in task solve rate; no p95 increase beyond experimental noise.
- **Risk:** no OOM, swap, uncontrolled expert/KV eviction or hidden quantization/routing change.
- **Simplicity:** reject results requiring more complex operation if within noise of a supported default.

**Recommended order:** B0 → B1 → B2 → B3 → B4 → B5 → B6. Re-run the most important B0 gates after any upgrade.

## Suggested artifact names

- docs/results/YYYY-MM-DD-basalt-worker-sweep.md
- docs/results/YYYY-MM-DD-basalt-hybrid-prefill.md
- docs/results/YYYY-MM-DD-basalt-draft-policy.md
- docs/results/YYYY-MM-DD-basalt-conversation-restore.md
- docs/evidence/basalt-profile-and-flags-YYYY-MM-DD.md

Do not edit the stable production config while a benchmark is in progress; use a copy and record SHA256.

## Sources

- Basalt probe: https://github.com/jesdga95/basalt/blob/main/docs/probe.md
- Basalt Qwen3.8 model: https://github.com/jesdga95/basalt/blob/main/docs/models/qwen38-flash-next.md
- Basalt configuration: https://github.com/jesdga95/basalt/blob/main/docs/configuration/index.md
- Local results: [result report](results/2026-12-05-engine-comparison.md), [subcomponent review](15-subcomponent-knowledge-base.md).
