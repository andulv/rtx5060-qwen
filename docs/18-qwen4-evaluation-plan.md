# Qwen4-35B-A3B evaluation on a single RTX 5060 Ti

**Scope update (2026-12-06):** This original document is retained as a *historical Qwen4 model-selection and initial acceptance plan*. That decision is **closed**: Qwen4 and Flash-Next will **both** be used. The current performance tuning tasks, including DFlash2/MTP, PLE and GPU resources, now live in [26 — two-model Basalt optimization campaign](26-two-model-basalt-optimization-campaign.md). Do not repeat the 20-task cross-model contest or sampling incident investigation as a prerequisite. Wait for the currently running visual Mensa/browser tests to finish before beginning any optimization runs.

**Date:** 2026-12-06
**Status:** Proposed executable test campaign; **no local Qwen4 results yet**.
**Objective:** decide whether Qwen4-35B-A3B offers higher **correct coding-agent work per wall-clock minute** than Qwen3.8-Flash-Next IQ3_S on one RTX 5060 Ti 16 GB with 96 GB host RAM.

## Key design constraint

A model comparison is not an engine comparison. Keep the Basalt version constant whenever practical. If a newer model pack requires a newer Basalt build, first re-run **Flash-Next IQ3_S on that newer Basalt build**. Preserve the present Basalt v0.6.2 + IQ3_S profile as the rollback/control. Otherwise, model improvement and engine improvement are confounded.

The published Qwen4 pack, build requirements, n-gram/PLE layout and draft contents have changed rapidly. **Inspect the current model card and engine release together before downloading.** Do not reuse an older pack size or speed claim as a fixed specification.

Primary references:
- Basalt Qwen4 model: https://github.com/jesdga95/basalt/blob/main/docs/models/qwen4-35b-a3b.md
- Published pack: https://huggingface.co/jesdga/Qwen4-35B-A3B-Basalt
- Strata supported models: https://github.com/Niko1221/Strata
- Local baseline: [engine comparison](results/2026-12-05-engine-comparison.md).

## Phase Q0 — Prepare reproducible artifacts

1. Record the current production baseline: Basalt v0.6.2 binary digest, ISTA-IQ3_S pack SHA256, launch config, 620 driver + kernel + IOMMU mode, test fixtures and existing Qwen3.8 output.
2. Read the current Qwen4 model card and select **one immutable revision** of the Basalt Qwen4 pack. Record source URL, revision, file size, SHA256 and declared quantization per tensor group.
3. Confirm the **minimum Basalt release compatible with that pack**. Build/pin a new engine if required, but leave the original installation unchanged.
4. Select a separate model directory, a separate service/config name and a non-production test port. Run **one inference engine at a time** on this 96 GB system; loading both large models together will distort tests or exhaust RAM.
5. Reserve sufficient free RAM for CatHerder, Keycloak, Caddy, page cache, KV and the host OS. Use the engine's RAM guard; do not solve startup failures by disabling it blindly.
6. Check that Qwen4 pack actually contains the expected **DFlash2 and MTP drafters, draft vocabulary and vision projector**, if the pack card claims them. Record loaded components from the startup log.
7. Inspect the engine's **actual** help and config options for this pinned release. Do not copy flags from an unrelated 0.6.x/0.7.x release without checking.

A source-documented download example (run only after checking revision and available disk space):

~~~bash
hf download jesdga/Qwen4-35B-A3B-Basalt \
  Qwen4-35B-A3B-NVFP4.basalt --local-dir /srv/basalt/models-qwen4
sha256sum /srv/basalt/models-qwen4/Qwen4-35B-A3B-NVFP4.basalt
~~~

For a reproducible artifact, add **--revision PINNED_COMMIT** to the Hugging Face command. Do not substitute a mutable branch when recording a benchmark. The quoted download is the upstream's advertised name as of this review; verify it on the model card.

The reference engine supports **basalt serve PACK**; local Python server and systemd launch commands are version/config dependent. Prefer a copy of the existing working runbook adapted to a second port, not an unverified shell recipe.

## Phase Q1 — Confirm the model works

Run the existing quality gates before speed measurements:

- 10 arithmetic/syntax smoke tasks and at least one forced tool call with **tool_choice: required**.
- 5/5 retrieval needles and a 65K conversation with stale-plan interference.
- 120K conversation: cold read, follow-up, interleaving a second conversation, and restore after the first was parked.
- Image reading: the four 1600x900 screenshot questions with a defined image token budget (test 2,048 if supported). Confirm that vision is **dynamic** and returns VRAM when idle.
- Check correct stop reasons, response/stream JSON, tool-call arguments, role rendering, and sampling settings.
- Context cancellation, request termination, and OOM error reporting.
- Confirm **reasoning effort** mapping: Qwen4 and Flash-Next may render or interpret effort parameters differently.

Gate: **no invalid tool calls, no corrupt restore, no unexpected abort**. If a basic gate fails, record the trace and stop performance conclusions until it is explained.

### Control-vector and prompt-contract parity

The local 16-research-priorities document records a recently ported Huihui refusal-direction **control vector** whose Basalt behavior has not yet been verified. Use **control vectors OFF** for the initial cross-model quality/performance baseline unless equivalent, validated vectors exist for both models. Keep any control-vector-on trial explicitly separate, log the vector digest and confirm startup logs. This avoids confusing an output-steering experiment with a model-quality comparison.

## Phase Q2 — Real coding-agent benchmark (the primary decision)

Build a fixed **20-task minimum** bank from real coding workflows. Prefer task traces previously completed by the incumbent model, with deterministic verifiers. Suggested strata:

| Task family | Minimum cases | Verifier |
|---|---:|---|
| Small C#/.NET bugfix | 4 | Compilation and focused unit tests |
| Medium .NET multi-file changes | 4 | Build plus integration/acceptance tests |
| TypeScript/browser/API changes | 3 | Type-check + test suite |
| Repo search / architecture exploration | 3 | Named facts and direct source references |
| Tool-heavy structured workflow | 3 | Valid tool IDs/names/JSON and state correctness |
| Long-context or stale-plan recovery | 3 | Correct referenced code and targeted tests |

For each task:
- Same starting repository commit, task text, tool catalog, tool permissions, agent harness version and context budget.
- Run the **declared-tool path first**. The existing Flash-Next model fails Pi codemode discovery in some tests; do not bias a Qwen4 comparison by giving it a different tool interface.
- Measure complete task wall time from the first model request until verified outcome, not only generation speed. Capture TTFT, generated tokens, tool calls, retries, false edits and model self-corrections.
- Use the same **reasoning effort intent**, and log any different interpretation in each model's template. Do not force incompatible sampling modes and label them equivalent.
- Repeat failed/ambiguous cases at least three times with controlled sampling or seeds where supported; report variance.
- Record outputs and verifiers privately. Commit only task IDs, hashes, timings, test exit codes and sanitized notes to this public repository.

**Core score:** solved tasks / attempted tasks; also report median and p90/p95 **time to a correct verified solution** and tool-call validity.

A faster model that uses 2x tokens and more broken tool calls can lose despite higher tok/s.

## Phase Q3 — Inference matrix

Reuse existing scripts under **/home/herder/inference-tests/** after sanitizing and versioning them. Use the exact same fixtures for each model.

| Case | Clients | Context/new prompt | Response | Cache |
|---|---:|---|---|---|
| Interactive tool continuation | 1 | 50–146K history, 338–1,473 new tokens | 1–1.5K | Warm, parked |
| Long cold context | 1 | 65K and 120K fresh | 256–512 | Cold |
| Short new prompt | 1 | 338, 938, 1,473, 4,009 tokens | 256–512 | Cold |
| Draft policy | 1 | 10K / short and structured outputs | 1K | Warm |
| Two-agent interleaving | 2 | 4K+4K and 4K+64K | 1K each | Both warm |
| Multi-history retention | 5–6 alternating | 30K–150K histories | 0.5–1.5K | Park/restore |
| Vision tool loop | 1–2 | screen + follow-up | task dependent | Mixed |
| Large context stress | 1 then 2 | 262K; above only if useful | 256 | Warm and cold |

For each case, capture accepted emitted tok/s, new-token prefill rate, TTFT, full task wall time, cache-hit/reuse %, p95, per-user fairness, peak VRAM/RAM, OOM, GPU expert-hit %, CPU time, PCIe volume and storage traffic.

Use paired runs with at least five repetitions when affordable. Alternate order to control thermal and cache drift. Keep warm and cold data separate.

## Phase Q4 — Configuration experiments (only after Q1/Q2)

These are Qwen4-specific; do not copy Flash-Next tuning values blindly.

1. **Drafting:** compare **--spec 0**, MTP and DFlash2 when the selected pack supports them. Use fixed context and count **accepted** tokens, not draft proposals. Structured tool JSON and code may favor different drafters.
2. **Concurrent sessions:** baseline **--max-running 1**, then **2**; test 4 only as a secondary pressure case. Unlike older Flash-Next configurations, Qwen4 uses a shared KV pool and may accept many slots by default; pin the count to prevent unrelated capacity from changing performance.
3. **KV:** start **--kv int8**, then test capacity/pressure at 32K, 120K and 262K. Do not reduce KV precision unless the quality suite passes.
4. **Expert tier:** use the default adaptive placement first. Record the actual GPU expert-hit rate. Published ~99.5% on a 5060 Ti is **not** a guarantee or full residency; multi-slot KV can evict experts.
5. **PLE n-gram table:** compare default SSD-backed access with **--ple-io ram** if the pinned release supports it **and** memory remains available. Record page-cache residency, memory pressure and SSD read IOPS. The table can be a major prefill cost.
6. **Vision:** dynamic on demand. Quantify the expert slots borrowed while images are processed and returned after idle.
7. **Pack variants:** start with one pack. Only compare Strata Compact, Basalt NVFP4 and higher-precision variants as a separate **model/quantization** experiment after the engine baseline is established.

All flags above come from current Basalt docs; validate against the exact binary before use.

## Phase Q5 — Decision gates

Recommended adoption conditions:

- **Reliability:** zero malformed tool calls / broken context restores in the fixed smoke suite. Any repeatable serious failure blocks deployment.
- **Task quality:** 20+ paired tasks, with **no convincing loss in solve rate** relative to the incumbent. Operational rule: one additional failure is a review trigger; two or more extra failures are a rejection until investigated. This is a practical gate, not a statistical proof of parity.
- **Task time:** at least **25% lower median time to a correct solution** on matched tasks, or a compelling improvement in capacity/quality that justifies smaller gains. Do not require this on every task.
- **Responsiveness:** warm follow-up TTFT, 1–2 client p95 and cache reuse should be no worse than current Basalt in a material way.
- **Memory/stability:** fits 96 GB host/16 GB GPU under sustained 5–6 history workload; no swap thrashing or repeated eviction.
- **Quality drift:** keep a record of any model quantization change, refusal behavior and Norwegian/English coding accuracy.

If Qwen4 fails quality but outperforms on speed, retain Flash-Next as the heavy reasoning model and consider Qwen4 as a **fast sub-agent**. A model router is an orchestration feature, not necessarily an engine fork.

## Expected outcome and uncertainty

The previously documented **100–125 accepted tok/s** Qwen4-on-5060-Ti estimate is a **planning hypothesis**, not a local result. The external pack has been revised; do not use this number as a release gate. The valid objective is **higher verified agent tasks per hour**.

## Result files to create

- docs/results/YYYY-MM-DD-qwen4-vs-flash-next.md
- docs/results/YYYY-MM-DD-qwen4-per-task.csv (no private content)
- docs/evidence/qwen4-model-and-build-manifest.md
- docs/adr/0002-selected-model.md (**after results**, with commit/pack hashes)

Source details: https://github.com/jesdga95/basalt/blob/main/docs/models/qwen4-35b-a3b.md and https://github.com/jesdga95/basalt/blob/main/docs/configuration/index.md.
