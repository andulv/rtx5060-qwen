# Qwen4 reasoning behavior: observations, log review, and model-level options

**Date:** 2026-12-06  
**Status:** Operator observation and log-review handoff. **No new engine tests, weights or server changes made in this document.**  
**Owner of next action:** operator reviews existing Mensa/browser run logs. Follow-up experiments require evidence from that review.  
**Target:** Qwen4-35B-A3B NVFP4 in **Basalt v0.7.0**; Qwen3.8-Flash-Next ISTA IQ3_S retained independently. This does not reopen model selection.

## Why this matters

The benchmark deliberately evaluates an **autonomous visual browser agent**: vision, reasoning, timing, tool calls and choice of when to act. The only necessary user instruction is to take the test. **Do not “improve” results by prescribing a solution strategy** (e.g. “verify every row/column”), modifying screenshots, cropping/zooming images, replacing the visual puzzle with text, or adding step-by-step prompt scaffolding. These interventions change what the benchmark is measuring.

**User-observed outcomes (preliminary; not a normalized machine log report):**
- **Flash-Next IQ3_S:** previously **131** using **Focused** (`temperature=0.3, top_p=0.9, top_k=20`) and reasoning **low**. Subsequent user runs indicate that **Focused appears strongest** on this benchmark. Do not silently replace the production default with Focused; preserve it as a known per-request option for this model.
- **Qwen4 NVFP4:** capable of **125** with `high` and roughly **7–8 minutes** over the full test, but other runs frequently score **around 100** despite finishing very fast. The user reports that it seems to choose answers quickly instead of spending effort when a puzzle is difficult.
- **Qwen4 Focused + `xhigh`:** accumulated enough context to trigger compaction; a typical complete run normally consumes **less than ~100K context**, according to the operator. Extra reasoning did not provide a clear corresponding quality gain.
- The historical Qwen4 138K-token repetition incident was under an extreme **nondefault** sampler. It is **not** evidence of a current pack-default repetition issue and is **not** this investigation's target.
- The goal is **not** to compare a model with human IQ norms. The score is one observable of overall autonomous execution, and the behavior/timing/tool trajectory are equally important.

**Working hypothesis, not a conclusion:** Qwen4's learned allocation of reasoning effort / confidence and stop/act decisions might differ from Flash-Next's. A model can be fast and sometimes correct yet underinvest on difficult items, or spend many tokens without targeting the decision. **But first eliminate client serialization, reasoning-effort selection, reasoning-history preservation and compaction as confounds.**

Qwen's official model card explicitly says the model **may consider a task simple enough to answer directly even when thinking is enabled**. Thus `high` or `xhigh` is *not* a guarantee of useful, extended reasoning for every item.

## 1. Current Qwen4 baseline: preserve exact identity

Documented configuration in [14 — deployment runbook](14-deployment-runbook.md):

| Dimension | Current value |
| --- | --- |
| Basalt release | **v0.7.0**, official Linux release binary, via `/srv/basalt/current` |
| Model alias | `qwen4-35b-a3b-nvfp4` |
| Pack | **jesdga/Qwen4-35B-A3B-Basalt**, released 34.4 GB self-contained NVFP4 package, SHA256 **`bf3508be…2531fb`** |
| Pack precision | Calibrated **NVFP4 routed experts**, **INT8 dense/head**, **FP8 hyper-connections**, **IQ4_NL PLE**, int8 KV |
| Drafter | DFlash2 and MTP sections (check **actual loaded mode** for a run) |
| Vision/context | `vision dynamic`, max context **262,144**, `max-running 1` |
| Default sampling | Pack metadata `temperature 1.0 / top_p 0.95 / top_k 20`; per-request overrides take precedence |
| Control vector | **None** for Qwen4 |
| Full benchmark setup | Browser-tool agent with vision, clicking, and actual time limit; **do not replace by text puzzles** |

At the time of writing, the repository contains **no machine-readable per-question Mensa logs**. The scores and timing above come from the operator's latest report. Do not present the behavioral hypothesis as established from token traces.

## 2. First action: inspect EXISTING run logs, with no changes

Capture a **single complete run** for each relevant Qwen4 profile (pack-default + `high`, Focused + `xhigh`; plus a typical ~100-point run) and the available Flash-Next Focused run.

For **each request / puzzle turn**, record if present:

| Item | What to check | Interpretation |
| --- | --- | --- |
| Effective reasoning effort | Client's outgoing `reasoning_effort`, `chat_template_kwargs.reasoning_effort`, `enable_thinking`, `reasoning_budget` / `reasoning_budget_tokens` / provider-specific `thinking`, and server-resolved value | A silently overridden/off/default tier is an **integration or routing issue**, not evidence that the model chooses too little thinking |
| Effective sampling | Actual request's `temperature`, `top_p`, `top_k` (if any), plus pack defaults used when omitted | Compare exact effective policies. **Do not** assume that changing the named client preset changes the engine's resolved fields |
| Reasoning activity | Available `reasoning_content` or streamed reasoning deltas, count of reasoning tokens, output tokens, how soon the first click/tool call occurs, and `finish_reason` | Distinguish **near-direct answer** from long reasoning that fails to improve the choice |
| Agent actions | Question index, image request, screenshots, selected option, tool calls/retries, invalid calls, time from image observation to clicking | Establish whether the model acts early **without introducing extra agent instructions** |
| Prompt/history state | Prompt tokens, cached/reused tokens, previous turns and reasoning/history tokens included, current per-request `max_tokens`, context budget and remaining space | Detect artificial budget pressure versus normal autonomous stopping |
| Reasoning persistence | Actual `preserve_reasoning` / `preserve_thinking` / equivalent client/API handling, prior-turn reasoning replay length | Large cumulative reasoning histories can contribute to **xhigh context exhaustion**; do not assume preservation is active |
| Compaction | Exact turn, context count immediately before/after compaction, compacted source content, whether outputs/reasoning/tool history were dropped or retained | Separate long current-turn thought from accumulation of earlier turns |
| Drafter & engine | Actual loaded DFlash2/MTP, spec depth, accepted/verified drafts, engine errors and recoveries if logged | Speculation should preserve target-model semantics; check for unexpected runtime effects only with evidence |
| Comparison | Correct/incorrect per puzzle, reasoning tokens and seconds used *on that puzzle* | Analyze the **distribution**, not only whole-run score or total elapsed time |

**Log sources to inspect on the host** (paths documented, not accessed here):
- Client/agent message trace: **actual sent request body** and resulting response/stream, including tool calls. Redact secrets, browser URLs, private content and test answers before posting publicly.
- `journalctl -u basalt-qwen38`, Qwen4's per-pack `engine.log` under `~/.cache/basalt/<hash>/engine.log` (record the correct engine hash), and `/props` / `/v1/status` for capabilities/config. Check the actual endpoint and response schema on pinned v0.7.0.
- If the current trace lacks a reliable split of thinking vs final-answer tokens, report **not observable** rather than estimating from elapsed time or total output. Do not retrospectively claim per-question counts.
- Check `fit-max-tokens` and `answer-room`/thinking budget interaction; compaction may be client policy rather than engine behavior.

**Basalt reasoning precedence matters:** v0.7.0's [sampling and thinking guide](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/configuration/sampling.md) describes that conflicting `reasoning_effort`, `chat_template_kwargs.reasoning_effort`, `reasoning_budget` and `enable_thinking` can resolve unexpectedly. The same guide documents optional preservation of prior reasoning. Qwen's [official model card](https://huggingface.co/Qwen/Qwen4-35B-A3B) documents `low/high/xhigh/off`, `high` default, and that it may answer without explicit extended thinking.

## 3. What the logs would imply

| Observed signature | Most plausible next investigation | Do not conclude yet |
| --- | --- | --- |
| `high` is **not** actually passed/resolved, or some wrapper disables thinking | Fix client/adapter/template mapping; repeat the **unchanged** browser benchmark after correction | Model is inherently impatient |
| `high` is confirmed; many *incorrect* questions have very short reasoning before click | Model's **learned effort allocation / early-stop behavior** becomes a serious hypothesis | Changing quantization must fix it |
| `high` is confirmed; incorrect questions already use many relevant reasoning tokens | Candidate reasoning-capability limit, calibration issue or genuine model-size difference | More thinking must help |
| `xhigh` produces runaway *per-turn* reasoning | Examine effort tier/template, stop/answer transition, token budget use | The full-model context was consumed exclusively by current-turn thinking |
| `xhigh` accumulates many previous turns' reasoning in the prompt | Confirm `preserve_reasoning`/compaction policy and which history is retained | A core-model quality failure |
| Fast decisions are **correct** on easy items but incorrect on hard items | Compare per-item reasoning allocation to correctness and difficulty, with no change to instructions | A generic “model too fast” problem |
| Answers are wrong regardless of ample reasoning | Only now test a more faithful weight representation and/or a genuinely changed checkpoint | Quantization is proven to be at fault |

No fabricated token counts, confidence scores, median delays or histograms. If missing, explicitly name the instrumentation gap for the operator.

## 4. Only after log review: model-level tests in order

**Goal:** Improve autonomous judgment under **the same minimal test instruction**, same screenshot/browser tool chain and same test conditions. **Instruction sensitivity** may be researched separately, but is not the proposed fix.

1. **Check integration first, without changing prompts.** If effective `high` is wrong, correct only that mapping. If reasoning history unexpectedly causes context exhaustion, fix the state-management problem and retain task instructions unchanged. Save an A/B with the exact same Qwen4 pack.
2. **Precision control:** with unchanged agent, use a **higher-fidelity Qwen4 pack** (official FP8 source or a Q5/Q8 quantization converted to a compatible Basalt form). Keep pack, runtime, projector, vision and agent distinctions explicit; merely changing runtimes and weights together is *not* an isolated quantization A/B. Current official calibrated NVFP4 pack is already a strong baseline, so do not promise a large gain.
3. **Changed learned computation / post-training:** consider the experimental [Looped-Qwen4-35B-A3B](https://huggingface.co/sliderforthewin/Looped-Qwen4-35B-A3B) / recurrent-depth adapter as a **research lead**, not a validated better replacement. It changes the model computation, requires compatible model code and likely nontrivial Basalt work; publisher benchmarks are not independent evidence for this browser test. Check its actual implementation, checkpoint and licensing before estimating effort.
4. **If high-precision weights exhibit the same early-stop pattern,** prioritize a genuinely improved checkpoint or post-training on autonomous effort allocation over further small temperature/top-p sweeps. This is a model-training/inference-behavior investigation, not a request to tell the agent to double-check every puzzle.

**Not requested:** prompts that prescribe visual reasoning steps, image cropping/reformatting, converting puzzles to textual descriptions, optimizing the Mensa score by extra browser actions, model swapping, or reopening the already isolated extreme-sampling loop incident.

## 5. Operator log-review report template

Create `docs/results/YYYY-MM-DD-qwen4-reasoning-log-review.md` **only after** inspecting real logs. Minimum:

| Run ID / profile | Score | Time | Effective effort | Sampling | Reasoning tokens total | Typical per-puzzle range | First-click latency | Compact at context | Artifact |
| --- | ---: | ---: | --- | --- | ---: | --- | --- | --- | --- |
| Qwen4 default high | observed | observed | verified / unknown | effective values | observed / unavailable | observed / unavailable | measured / unavailable | recorded / none | redacted reference |
| Qwen4 Focused xhigh | observed | observed | verified / unknown | effective values | observed / unavailable | observed / unavailable | measured / unavailable | recorded / none | redacted reference |
| Flash-Next Focused low | observed | observed | verified / unknown | effective values | observed / unavailable | observed / unavailable | measured / unavailable | recorded / none | redacted reference |

Then include:
- A compact per-item `correct/incorrect × reasoning tokens × action latency` table for representative **correct** and **incorrect** puzzles, without publishing the actual question content.
- Request/response fields that prove which effort level the model saw.
- Whether `preserve_reasoning` and compaction actually contributed to `xhigh` context growth.
- Evidence supporting or refuting **learned early-stop/effort allocation**; explicitly separate client-integration effects.
- Only then: recommended next **one** precision/reference-model experiment and any required Basalt compatibility work.

## Sources

- [Current Basalt deployment](14-deployment-runbook.md)
- [Existing sampling presets and historical observations](25-sampling-policy.md)
- [Current separate-model performance campaign](26-two-model-basalt-optimization-campaign.md)
- [Basalt v0.7.0 reasoning/sampling parameter precedence, thinking budget and preserve-reasoning](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/configuration/sampling.md)
- [Qwen4 official model card; model may answer directly despite a non-off reasoning tier](https://huggingface.co/Qwen/Qwen4-35B-A3B)
- [Basalt v0.7.0 precision of existing calibrated NVFP4 pack](https://github.com/jesdga95/basalt/blob/v0.7.0/docs/precision/qwen4-35b-a3b.md)
- [Experimental Looped-Qwen4 recurrent-depth adapter](https://huggingface.co/sliderforthewin/Looped-Qwen4-35B-A3B)
