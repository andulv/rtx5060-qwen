# Basalt latest-main upgrade: quick validation and manual Pi handoff

**Created:** 2026-12-08  
**Status:** Historical procedure. The [Dec 8 result](results/2026-12-08-basalt-main-quick-validation.md) records the completed build/checks and inconclusive performance comparison; no Pi handoff or rollout occurred. Use [the lab workflow](lab.md) rather than repeating this matrix for each change.

**Scope:** Build unmodified upstream Basalt `main`, run short checks on the existing RTX 5060 Ti host, then hand off to the operator for a **manual local Pi agent test**. Do not start the Pi test automatically.

## Goal and constraints

Determine whether upstream fixes recover Qwen3.8-Flash-Next decode performance without breaking Qwen4 or normal serving. Keep both models, their packs, and the existing production settings.

1. Test **upstream latest `main`**, not a release tag and not a local patch. Record and pin the exact commit SHA before the build.
2. Keep the existing Basalt v0.7.0 binary and configuration available for immediate rollback. Build into a separate directory. Do not replace `/srv/basalt/current` during the quick-validation phase.
3. Do not change model packs, sampling defaults, control vector, KV format, context size, speculative depth, worker settings, CPU/GPU driver state, or cache policy during this comparison. Use the applied settings in [29](29-production-tuning-profile-2026-12-07.md).
4. Run only one loaded inference engine at a time. Use the existing isolated test endpoint on port 9932 when practical. Park the production model with the documented `POST /unload` workflow if resources require it. Restore it after testing. Do not disrupt active agent requests.
5. Keep test data and logs outside Git until sanitized. Never commit credentials, private prompts, or full conversation content.

## Why test latest main first?

Basalt v0.7.0 regressed in Flash-Next speculative decoding, although plain decode was almost unchanged. Controlled local measurements are in [the regression report](results/2026-12-07-basalt-v070-regression-and-build.md).

Upstream has made relevant fixes after v0.7.0:

- [`c30aefe1d`](https://github.com/jesdga95/basalt/commit/c30aefe1d): separate acceptance-bin tables for MTP and DFlash2.
- [`1189d31a5`](https://github.com/jesdga95/basalt/commit/1189d31a5): correct the prefill chunk cap when experts stream from RAM.
- [`6137925e7`](https://github.com/jesdga95/basalt/commit/6137925e7): remove the costly staged PCIe expert-share path in batch verification.

**Follow-up after execution:** the tested `03e897d4` includes all three fixes and [`8945de9c`, the first-solo-graph fix for #1248](https://github.com/jesdga95/basalt/commit/8945de9ca81828431dc7736573442c8f339448d2). It is not a separate patch to apply. See the [recorded build comparison](results/2026-12-08-basalt-main-quick-validation.md).

## Phase 1 — Build and fast checks (local agent)

### Step 1. Capture the baseline and prepare the build

- Record UTC time, `git rev-parse HEAD` for the existing local tree (if present), `git ls-remote` for upstream `main`, the build flags, the GPU driver, and the effective model configuration.
- Save a copy of `/srv/basalt/basalt_config.json` and the current `/srv/basalt/current` link target. Do not publish secrets.
- Fetch upstream Basalt; check out the pinned `main` SHA in a separate source/build directory. Do not change the existing installation or systemd service.
- Use the working CUDA build procedure from the earlier v0.7.0 source build. Do not add new compiler optimizations or experimental flags.
- Record build success, warnings, binary version, commit SHA, and full build command. If the build fails, record the error and **stop**; do not change production.

### Step 2. Start a separate test instance and run smoke checks

Use the current configuration in [29](29-production-tuning-profile-2026-12-07.md), preferably through the existing test controller on port 9932. Verify that the process actually runs the **new binary** and that the expected model loads.

For **Flash-Next ISTA IQ3_S**, keep:

- `max-context=262144`, `max-running=1`, `kv=int8`, `prefill-cpu-share=0.6`, existing control vector, `spec=4` for the production-profile comparison.
- Pack sampling defaults `temperature=1.0`, `top_p=0.95`, `top_k=20`. Send these values **explicitly in benchmark requests** and log effective values, not just client intent.

For **Qwen4 NVFP4**, keep:

- `max-context=524288`, `max-running=4`, `kv=int8`, `drafter=mtp`, `spec=8`, `ple-io=direct`, `ple-inflight=256`, and the same explicit sampling values.

Quick functional gates on each model:

1. Health/model identification: correct binary, model id, and successful response.
2. Short deterministic math sanity check, e.g. `17 * 23 = 391` at temperature 0.
3. One valid tool-call interaction through the existing smoke fixture. Check schema and arguments, not only HTTP 200.
4. One short multi-turn conversation that preserves earlier information and uses the cache/resume path.

If any gate fails, save logs, restore the old service if needed, and **stop before Pi handoff**.

### Step 3. Run only the short, controlled performance matrix

**Primary target: Flash-Next.** Use the existing fixed ~10K prompt and a fixed output budget of 500–1,000 tokens, with an output length that is genuinely comparable. Use the existing `decode_probe.py` fixture if it supports these controls. Do not replace this fixture with a new prompt.

- Run **v0.7.0 baseline and pinned `main`**, preferably in ABBA order to reduce host/load drift. If swapping binaries is expensive, do at least one baseline-before and baseline-after check with the same conditions; label the reduced protocol.
- On each build measure `spec=0`, `spec=4`, and `spec=8`. Run one warm-up and **three measured generations** for each setting. Do not introduce the old Focused preset.
- Record median and range for decode tok/s, elapsed wall time, generated token count, draft acceptance, draft tokens per window, and mean verify-window width. Use `--draft-log` and `--decode-timing` if supported by the pinned build.
- **Compare spec 4 with spec 4** as the current production test, spec 8 with spec 8 as the historical regression control, and spec 0 with spec 0 as the non-speculative control. Do not mix them.
- Avoid broad context/concurrency sweeps. Stop if a load fails, errors occur, or RAM/VRAM pressure becomes unsafe.

**Secondary target: Qwen4.** With the same old/new build control, run one warm-up and **three short measured generations** on the existing 10K fixture with MTP spec 8. Repeat the tool-call smoke gate. This phase does **not** require a 512K prefill or four concurrent 512K contexts.

Local historical Flash-Next warm decode references (not an acceptance threshold by themselves):

| Build | Spec 0 | Spec 4 | Spec 8 |
|---|---:|---:|---:|
| v0.6.2 | 51.02 | 60.86 | 61.24 |
| v0.7.0 source | 50.26 | 55.20 | 51.78 |

These values used the earlier 10K/1K essay fixture. Repeat a direct **same-host/same-fixture** comparison before claiming recovery. Use generated-token counts and run-to-run spread to avoid misleading tok/s comparisons.

### Step 4. Record results and decide whether to hand off

Create `docs/results/2026-12-08-basalt-main-quick-validation.md` (or use the actual test date) with:

- Old and new build SHA/version, complete commands, relevant hardware/config, exact sampling values, model pack hashes, and raw-log paths.
- A result table for each matched spec setting; median, min/max, emitted tokens, acceptance and window size; any changes to request path or model output.
- Smoke/test outcome and any errors, memory pressure, retries, or model-load failures.
- The **decision:** `PASS — READY FOR MANUAL PI`, `INCONCLUSIVE — REPEAT SHORT TEST`, or `FAIL — KEEP v0.7.0`.
- Reference upstream fix commits and issues [#1587](https://github.com/jesdga95/basalt/issues/1587) and [#1248](https://github.com/jesdga95/basalt/issues/1248).

**PASS gate:** Build succeeds; both models pass smoke/tool/cache checks; no crash, unexpected OOM, or obvious functional regression; Flash-Next performance is not materially worse than the matched v0.7.0 baseline; Qwen4 is not materially worse. Prefer a clear Flash-Next improvement outside the measured run-to-run spread. If results are close or noisy, mark `INCONCLUSIVE`; do not claim a gain.

**Fail/stop:** On failure, preserve logs and old binary, restore the existing instance, and report the smallest failing test. Do not try custom patches or further tuning as part of this plan.

## Phase 2 — Operator's manual local Pi test (human-controlled gate)

**Only after Phase 1 is marked PASS:**

1. Send the operator the pinned `main` SHA, test URL/model IDs, one-screen results summary, notable caveats, and rollback instructions.
2. Prepare the verified new test instance so **the operator can select it from local Pi**. Do not run Pi, trigger agent tasks, or change the production default on the operator's behalf.
3. The operator tests real local Pi work: a modest coding task with tool calls, a longer multi-step task, and (if relevant) a resumed conversation. The operator judges correctness, tool compatibility, first-token delay, and total task wall time against the current baseline.
4. Wait for the operator's explicit **accept/reject** decision. A Phase 1 PASS only authorizes the **manual trial**; it does not authorize a production rollout.

## After manual Pi feedback (separate decision)

- If Pi behavior is good: propose a **separate** production update with a pinned binary, a tested rollback, and post-deployment metrics.
- If Pi behavior is worse: revert to v0.7.0. Attach the smallest reproducer, logs, and code-path evidence.
- If Flash-Next is still slow despite the upstream fixes: examine solo CUDA-graph admission, actual verify-window width, CPU-expert time, and MTP cost selection. Do not start that optimization in this initial quick-validation plan.

## References

- [Current production profile](29-production-tuning-profile-2026-12-07.md)
- [Deployment runbook and isolated test tools](14-deployment-runbook.md)
- [Flash-Next regression evidence](results/2026-12-07-basalt-v070-regression-and-build.md)
- [Benchmark report template](results/TEMPLATE.md)
- [Upstream issue #1587](https://github.com/jesdga95/basalt/issues/1587) / [#1248](https://github.com/jesdga95/basalt/issues/1248)
