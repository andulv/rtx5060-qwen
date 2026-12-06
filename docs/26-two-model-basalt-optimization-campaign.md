# Basalt performance campaign: optimize BOTH Qwen4 and Flash-Next

**Date:** 2026-12-06  
**Status:** READY FOR LOCAL AGENT. **Begin only after the ongoing visual Mensa/browser tests have completed and their results are saved.** Documentation preparation does not start any server tests.  
**Execution authority:** this document and [current execution brief](21-agent-execution-brief.md) supersede older *model-selection* phases in [18](18-qwen4-evaluation-plan.md), [16](16-research-priorities.md) and the older baseline of [19](19-basalt-flash-next-tuning-plan.md). Preserve historical measurements, but do not treat their stale priorities as new tasks.

## Mission and explicit exclusions

**Goal:** Make **each of the two retained models** faster and more efficient on this single RTX 5060 Ti 16 GB, Xeon E-2378, 96 GB RAM server, using **Basalt v0.7.0** as the current operational starting point:

- `qwen4-35b-a3b-nvfp4` — improve accepted decode speed, TTFT, image/tool workload wall time and useful concurrency.
- `qwen3.8-flash-next-iq3_s` — restore lost single-stream performance and optimize CPU/GPU prefill/verification while preserving long-history responsiveness.

**Explicitly OUT OF SCOPE:**
- Choosing a winning model or proving one should replace the other. **Both stay.**
- More Mensa or cross-model quality benchmarking as a prerequisite for performance work; existing real-use/visual testing established that both are worth using. Keep the existing results as background, not a blocking acceptance gate.
- Reinvestigating the Qwen4 repetition incident produced with an aggressive legacy sampling override. Current pack-default sampling appears stable; do not launch a sampling search or change global defaults during performance tests.
- Model router/swap time, dual-model RAM residency, routing policy or cost of switching between models.
- New agent orchestration design, arbitrary rewrite of Basalt, or porting a competitor's entire scheduler.
- Re-tuning the NVIDIA driver, IOMMU or OS in the **first** optimization rounds. Treat [20](20-driver-iommu-and-memory-validation.md) as an optional separate infrastructure study, not a dependency.

**Keep sampling at each model's own metadata defaults** (currently `temperature=1.0, top_p=0.95, top_k=20` for both, per [25](25-sampling-policy.md)), unless a specific deterministic microprobe requires its own explicitly labeled sampler. Do not silently revert to Flash-Next Focused 0.3 when running the main performance suite. Keep reasoning effort fixed **within each model's A/B**; high and low effort can later be separately optimized, not conflated with engine changes.

**No unattended takeover of the current Mensa session.** First confirm tests finished via the local operator/agent's normal status and saved report; do not terminate the browser or active model. Then proceed with the plans below on an isolated test instance / agreed maintenance slot. Server is dev/staging; controlled restarts are allowed after this gate.

## Current known baseline (not new findings)

| Item | Flash-Next IQ3_S | Qwen4-35B-A3B NVFP4 |
| --- | --- | --- |
| Engine / current route | Basalt v0.7.0, `max-running 1` | Basalt v0.7.0, `max-running 1` |
| Model path | Existing converted ISTA IQ3_S pack (SHA256 `35c70816...`) | Existing v0.7.0-compatible NVFP4 pack (SHA256 `bf3508be...`) |
| KV / vision | `int8`, `dynamic` | `int8`, `dynamic` |
| Default sampling | Pack metadata, 1.0 / 0.95 / 20 | Pack metadata, 1.0 / 0.95 / 20 |
| Local speed evidence | v0.6.2 approx. **63 tok/s** vs v0.7.0 **55–58 tok/s** at 10K essay, same source weights | **No complete local standalone decode/prefill baseline committed yet**; do not use the external 100–145 tok/s estimates as measured |
| Important path | CPU/DDR4/PCIe expert misses; MTP drafter, short hybrid prefill, long parked histories | Mostly GPU expert hits expected; DFlash2 + MTP present upstream, SSD-backed PLE n-gram table |
| Known functionality | 10/10 smoke, 5/5 retrieval, picture reads, cached-history restore | Visual Mensa/browser runs in progress; user reports **125 with high reasoning in 7–8 minutes** |
| Report reference | [24 – engine upgrade](24-basalt-v0.7.0-upgrade.md) | [25 – sampling policy](25-sampling-policy.md), [Qwen4 plan](18-qwen4-evaluation-plan.md) |

Flash-Next's historical **131** visual-test result was at an older sampler; a new default-sampling run is underway. **Do not delay the performance program to run yet more cross-model comparison once that run is saved.**

A note on v0.7.0: the Flash-Next decode regression coincides with draft acceptance moving ~63–65% → ~56–59% and output lengths changing in some tests (~1,000 → ~500 tokens). This suggests the new batch/draft path, but **the exact cause has not yet been isolated with output-length- and sampler-controlled traces**. Avoid declaring the regression fixed or fully explained.

Upstream pinned documentation: [Basalt v0.7.0 Qwen4 guide](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/models/qwen4-35b-a3b.md), [Basalt v0.7.0 configuration](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/configuration/index.md).

## Parallel operator log review (no change to performance work order)

[28 — Qwen4 autonomous reasoning behavior](28-qwen4-reasoning-behavior-and-log-review.md) records user observations of quick Qwen4 choices (~100 points in many runs; up to 125 at `high`) and a `Focused + xhigh` context-compaction case. This is an **evidence review of existing logs**, not authorization to modify agent instructions, screenshot methods, Basalt sampling defaults, model-selection policy or the performance experiment order. The operator will check real effort propagation and reasoning history before deciding whether higher-precision weights or altered checkpoint computation merit testing.

## Phase 0 — Finish existing work, freeze per-model controls (P0)

1. Wait for the ongoing Mensa/browser run to complete; preserve its output and summarize the *already-collected* results separately. Do not interfere with or extend this testing.
2. Record exact Basalt binary release/commit/checksum, Qwen4 and Flash-Next pack revisions/SHA256, effective engine flags, sampling metadata, draft sections actually loaded, NVIDIA driver, kernel, IOMMU, GPU PCIe negotiated link state, RAM/VRAM/storage.
3. Capture baseline with **one model running at a time**. Other model's presence in the router is fine; no need to measure or optimize transitions. Keep host services (Caddy, Keycloak, CatHerder) in their normal state.
4. Use the existing harness and include **default-sampling representative tasks**, separately per model. Run smoke, forced tool-call, image/vision, 65K retrieval and 120K park/restore gates. The existing fixtures may be reused; no need for another broad model acceptance campaign.
5. Capture **per-model**: TTFT, fresh tokens, reused tokens, emitted output tokens, reasoning effort, accepted tok/s, drafter acceptance, draft/verify/CPU/GPU times where exposed, GPU expert cache hits, CPU/PCIe traffic, PLE I/O, RAM/VRAM, SSD I/O, and end-to-end time on a handful of real agent turns.

**Measurement protocol:** use 5 or more paired A/B iterations on key fixtures, preferably ABBA order, identical prompt/context/pack/sampling within each comparison. Warm up each configuration consistently; report median and p95 or the observed range. **Separate time-to-first-token, decode time and agent wall time**. Models can use different task samples for optimization; there is **no requirement to decide which model is better**.

**Do not contaminate a baseline:** one setting per experiment; show cold cache versus warm separately; no unrecorded background GPU tasks. If the model emits EOS early, report token count and comparable token windows rather than claiming a speed gain from shorter responses.

**Deliverable:** `docs/results/YYYY-MM-DD-basalt-v070-two-model-baselines.md` plus sanitized CSVs/run manifest with exact settings and hashes.

## Phase 1 — Qwen4: tuning before engine code (P0)

### Q4-A. Drafter and speculative-depth matrix

Basalt v0.7.0 Qwen4 model guide documents one-card DFlash2 (default when the pack contains it), MTP, and off (`--spec 0`). **Inspect pack sections and startup logs** before claiming a drafter was used.

Try this small ordered matrix on the **existing Qwen4 NVFP4 pack**:

| Setting group | Profiles to compare | Isolate |
| --- | --- | --- |
| Control | drafting off, `--spec 0` | Baseline full-target decode cost |
| DFlash2 | `--drafter dflash2` and `--spec 4/8/12` (only supported combinations) | Block drafter efficiency |
| MTP | `--drafter mtp` and `--spec 4/8/12` | Autoregressive draft efficiency |
| Refine | test 2 best configurations at different context lengths | Long-context vs short-context sensitivity |

At least three fixed request types: **code generation**, **structured tool/JSON output**, and **visual reasoning / screenshot continuation**. Include one long warm history. Record draft proposals, acceptance, verifies/s, emitted tok/s, token count, TTFT, GPU headroom and useful task time. Drafting may affect output rounding/replay; do not infer quality parity from speed alone.

**Decision:** select the fastest stable profile for actual Qwen4 traffic; consider *separate workload-specific profiles* only if the gain is large enough to justify configuration complexity. Do not copy Flash-Next draft-policy values into Qwen4.

### Q4-B. PLE n-gram table access

Compare `--ple-io direct` (SSD-backed default) versus `--ple-io ram` **only if RAM and the 16 GiB/six-slot conversation cache remain viable**. Test:

- cold 1K/4K/16K prompt, 65K and 120K cold and cached follow-up;
- single-client decode and a mixed tool + image turn;
- page-cache residency, direct I/O latency, IOPS, CPU/SSD throughput, p50/p95 TTFT, host memory pressure, swap and cache evictions.

If direct I/O shows a bottleneck, **then** sweep supported `--ple-inflight` around the v0.7.0 default (256) with bounded values (e.g. 64/128/256/512). Inspect actual `--help` and config schema for this pinned build first. Don't run the extra sweep if PLE is not on the critical path.

**Decision:** keep RAM mode only if the gained prompt/decode time justifies its memory footprint without losing cached histories or causing host pressure; otherwise keep direct.

### Q4-C. Expert/VRAM and concurrency (P1)

Capture actual **GPU expert-hit rate**, not upstream's ~99.5% proxy as a local fact. Observe hits and GPU-resident experts with cold versus warm history; DFlash2 MTP/off; `max-running 1/2/3`; int8 KV constant. Record expert displacement, TTFT and throughput per client. Only tune `expert-cache`, `vram-reserve-mib` or slot limit once a constrained resource is demonstrated.

**Decision:** prefer the simplest profile that improves useful one-client and realistic two-client throughput; do not pursue 8/64 slots just because the new engine supports them.

**Qwen4 phase deliverable:** `docs/results/YYYY-MM-DD-qwen4-basalt-v070-optimizations.md`, selected model-specific profile, rejected configurations, actual loaded drafter + PLE behavior.

## Phase 2 — Flash-Next: recover decode, then optimize prefill (P0)

### FN-A. Reproduce v0.6.2 → v0.7.0 decode regression fairly

**Observed:** v0.6.2 ~63.0 tok/s vs v0.7.0 ~55–58 at 10K essay, with draft acceptance ~63–65% vs ~56–59%. In the old fixture, **v0.7.0 sometimes generated ~500 tokens whereas v0.6.2 generated ~1,000**. This is a confound, not proof of a fully isolated draft regression.

1. Re-run the **identical current ISTA pack** on pinned v0.6.2 and v0.7.0 binaries, using one engine at a time; identical KV, worker count, cache budget, `max-running 1`, sampler/effort and batch conditions.
2. Test decoding with **`--spec 0`** (plain) and with the **same supported MTP configuration** on both. In v0.7.0 sweep a few supported depths (e.g. 4/6/8); note previous `spec 8` / `mtp-max-t 8` fixed attempt showed no gain.
3. Select output prompts that actually produce at least ~1K tokens, or compare equivalent token windows and separately report early-EOS trials. Capture actual emitted output, not requested `max_tokens`.
4. Instrument per-window draft/verify time, acceptance, speculative depth, accepted emitted tokens/round and waiting on CPU/PCIe/expert cache. Separate **lower acceptance** from **more expensive verification** and CPU scheduling changes.
5. Compare 10K, 65K and 120K warm history, code/tool JSON, plus a 5–6 interleaved-history soak. New batching path should not regress cache behavior.

**Decision:** if a concrete regression is reproduced at stable output length, investigate a **small upstream-targeted Basalt patch** to the draft/verify path, benchmark patched vs untouched v0.7.0. Target recovery towards v0.6.2 ~63 tok/s without losing continuous batching features. No speculative code rewrite without a profiler-supported mechanism.

### FN-B. Short-prompt CPU/GPU hybrid prefill

Re-run on the **current driver 620 + `iommu=pt`** and v0.7.0:

- **338 / 512 / 938 / 1,473 / 1,767 / 2,047 / 2,465 / 4,009 / 8,185** fresh-token increments;
- both cold and attached to 50–146K cached conversations;
- record TTFT p50/p95, CPU expert time, PCIe bytes and batch size; keep `max-running 1`, `kv int8`.

Compare Basalt defaults first. Only then sweep supported `prefill-cpu-share` (for the Flash-Next path) at 0 / default 0.6 / 1, plus one intermediate value if evidence suggests benefit. Verify whether the local journal's `gguf-hybrid-cost` option exists **in the installed binary** before using it; do not apply imagined flags or Strata's `pcie-frac 0.35` as a Basalt optimum.

**Why:** 78% of actual agent turns add <=1K fresh tokens; 97–98% of prompt tokens are normally reused. Optimize **weighted real-turn TTFT**, not only huge cold prompts. Recent 0.7.0 short-prefill data show 338-tok TTFT **1.65 s** versus **1.27 s** in 0.6.2, while 8K is slightly faster. Treat prompt size as a separate axis.

### FN-C. Expert placement, cache and speculative mechanism (P1/P2)

Measure actual H→D PCIe bandwidth independently. Local Basalt probe moved **7.7 → 13.9 GB/s**, but changes in driver, IOMMU, kernel and probe implementation are confounded; do not attribute the delta to one cause without a separate CUDA pinned-memory test.

Then tune existing expert-cache/VRAM reserve only if GPU hit/miss, CPU pool or PCIe shows a bottleneck. Keep 16 GiB conversation cache, six parked slots and `vision dynamic` intact.

Strata previously improved warm long-history speed with **DFlash2** and achieved a synthetic **+12%** from a fixed verify-window cost table. These are **not proven Basalt wins**: check that the current Basalt Flash-Next pack supports a compatible drafter before considering a port. Profile existing MTP/depth first. A **small isolated fork or upstream PR** is justified only by repeated evidence.

**Flash-Next phase deliverable:** `docs/results/YYYY-MM-DD-flash-next-v070-recovery-and-prefill.md`, per-window trace, most efficient settings, any isolated patch with upstream-vs-patched comparison.

## Additional required track: concurrent requests and context capacity (P1/P2)

Read [27 — concurrency and context capacity](27-concurrency-and-context-capacity.md) before modifying `max-running` or `max-context`. This supplements, rather than replaces, the earlier separate Qwen4 drafter/PLE and Flash-Next regression/prefill steps.

- **Measured on Flash-Next in Basalt v0.7.0:** `max-running=3` yields **56.8 tok/s** at 2 active and **62.3 tok/s** at 3 active decodes (short synthetic essay). The older **31.7 tok/s** c=3 result is from v0.6.2; **not** evidence that current batching stalls. Three long 100–200K agent histories are untested.
- **Qwen4 concurrency:** no local c>=2 matrix. Do not claim a numeric saturation threshold.
- **Current configured context on both models:** 262,144 tokens, int8 KV and `max-running=1`. **Qwen4 supports native 1,048,576** in pinned upstream v0.7.0 docs, but has no local >262K measurement. First test 524,288 with **one** request, then 1,048,576 if safe. **Flash-Next stays at native 262K** unless an optional YaRN extension passes fresh short-context and long-context quality/speed gates.
- Test **max-running 1/2/3/4** for each model, then 6/8 only if useful, with short (8–16K) and long (64–128K, later 200–240K) active histories. Compare queued versus parallel useful completion time. Keep the shared KV pool enabled; capture GPU expert-cache displacement, KV preemption, RAM/VRAM, TTFT p95 and task completion.
- Only combine longer context and multiple simultaneous requests **after each axis is stable separately**. Preserve the 16 GiB / six parked-slot conversation cache and safety reserves. An increased context ceiling or slot count alone is not an improvement.

## Phase 3 — Validate gains for each model (P1)

With the same engine version and pack per model, test selected profiles against its **own** untouched baseline:

- single request: 1–1.5K generated code tokens, short fresh read, long warm follow-up;
- two and three active agents: aggregate useful tok/s, individual completion times, p95 queue wait, and 5–6 parked histories;
- vision screenshot + tools (same image token budget and tool grammar as baseline);
- memory stability, swaps/OOM, cache eviction and restoration, correctly completed structured tool calls.

**Acceptance:** >=3% repeatable on the relevant metric for a supported flag change, **prefer >=5%** for source-code patches; a larger gain should be demanded for complex maintenance. Do not accept a faster decode that causes worse real agent wall time, material quality/tool errors, SSD thrashing or lost long history. Record negative runs.

If Qwen4's DFlash2 and Flash-Next's MTP prefer different tunings, **keep two independent model profiles**. Their tuning choices need not match; neither model is replaced.

## Agent execution order and stop rules

| Order | Work | First action | Stop/next decision |
| --- | --- | --- | --- |
| **0** | Wait for Mensa/browser tests to finish | Confirm run completed, results saved, GPU idle and testing port available | Only then begin engine performance work |
| **1** | Baseline both models | Snapshot current v0.7.0 effective flags, hashes, perf/quality gates | Do not use unpublished assumptions |
| **2** | Qwen4 drafting | `spec 0`, DFlash2 vs MTP, small depth sweep | Keep highest useful speed with valid output |
| **3** | Qwen4 PLE | `direct` vs `ram`, then inflight only if direct path matters | Reject RAM mode if it starves cache |
| **4** | Flash-Next regression | Same-pack v0.6.2 vs v0.7.0, `spec 0` + MTP, fixed output-length protocol | Small patch only if isolated |
| **5** | Flash-Next prefill | 338–8K short-read curve; controlled CPU/GPU share | Keep measured weighted TTFT win |
| **6** | Both model resources/concurrency | [27](27-concurrency-and-context-capacity.md): KV, max-running 1/2/3/4 (optional 6/8), short and long histories; Qwen4 512K/1M solo before combined tests | Choose **per-model** context and slot profile |
| **7** | Conditional patches | DFlash2 FN port, fixed verify-window or targeted scheduler changes | Do not start absent a measured bottleneck |

**No part of this plan requires changing model defaults, choosing a single winner, solving the outlier repetition issue or optimizing model swaps.** Preserve restarts and rollbacks, use the existing test port `9932`, and keep operator-owned browser testing untouched.

## Artifacts and reporting contract

Keep the detailed `docs/results/YYYY-MM-DD-*.md` files and a short top-level `docs/results/YYYY-MM-DD-two-model-optimization-summary.md` answering **separately** for Qwen4 and Flash-Next:

| Model | Baseline profile + hash | Best config/patch | Output tok/s before/after | TTFT before/after | Tool/vision gates | Resource impact | Adopt? |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Qwen4 | | | | | | | |
| Flash-Next | | | | | | | |

Each experiment row must include: date; Basalt binary SHA; pack SHA; config diff; cold/warm state; sampler and effort; exact prompt/fixture hashes; attempted and actual emitted tokens; accepted drafts; GPU/CPU, PCIe, disk and memory evidence; repeats and uncertainty; operator decision. Use **sanitized data only** in this public GitHub repository.

**Primary local references:** [deployment runbook](14-deployment-runbook.md), [upgrade measurements](24-basalt-v0.7.0-upgrade.md), [sampling policy](25-sampling-policy.md), [subsystem port opportunities](23-subsystem-porting-opportunities.md), [evidence handoff](17-review-evidence-and-handoff.md).

**Upstream references (pinned to v0.7.0):**
- https://github.com/jesdga95/basalt/blob/v0.7.0/docs/models/qwen4-35b-a3b.md
- https://github.com/jesdga95/basalt/blob/v0.7.0/docs/models/qwen38-flash-next.md
- https://github.com/jesdga95/basalt/blob/v0.7.0/docs/configuration/index.md
