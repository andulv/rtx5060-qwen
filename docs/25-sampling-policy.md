# Sampling policy — presets, defaults, and why

**Date:** 2026-12-06. This page records every sampling configuration we have run on this server, what each was for, what we measured, and what the current policy is. Applies to both models now served by the Basalt router.

## Current policy (in force)

**Both models run at their own recommended sampling, carried in the pack metadata.** No sampling keys in the Basalt config's model entries, no `samplingParams` in Pi's model entries. The chain:

```
pack gguf_kv (general.sampling.*) → Basalt server default → requests that send nothing
```

| Model | temperature | top_p | top_k | Source |
| --- | ---: | ---: | ---: | --- |
| `qwen3.8-flash-next-iq3_s` | 1.0 | 0.95 | 20 | pack metadata (carried from the ISTA GGUF at conversion; verified by reading the pack's `meta.gguf_kv`) |
| `qwen4-35b-a3b-nvfp4` | 1.0 | 0.95 | 20 | pack metadata (Qwen's `generation_config.json`; verified the same way) |

A request that sends its own `temperature`/`top_p`/`top_k` still wins — nothing is locked. `fit-max-tokens: true` on both entries (a request's `max_tokens` is clamped to the room left instead of a 400; added after a client sent 242,409 on a 20,911-token prompt).

**Reason for this policy (measured):**

1. The Qwen4 repetition loop (2026-12-06, the Mensa browser test): with a 0.3 override, one picture turn generated 138,567 tokens in 390 s before the client cancelled (`finish: cancelled`, drafts 92 % — looping text is maximally predictable). Flash-Next (125B, 6B active) tolerates cold sampling; Qwen4-35B (3B active) does not. Sampling below the checkpoint's recommendation is a loop risk for the smaller model.
2. Both packs happen to recommend the same values (1.0 / 0.95 / 20), so a single policy serves both with zero configuration.
3. The principle: the pack's metadata *is* the model's recommended setting — served by default, overridable per request, no server-side tuning to maintain or forget.

## The Flash-Next sampling presets (the "Strata-era" experiment)

Before the current policy, we ran Flash-Next at a server-side default of **Focused** with three named variants, selectable by model name. These existed as Strata's `alias_sampling` (a local server patch, [diff preserved](https://github.com/andulv/rtx5060-qwen/blob/main/docs/14-deployment-runbook.md)) and later as Pi-side model entries with per-model `samplingParams` on Basalt.

| Preset | temperature | top_p | top_k | What we measured (2026-12-02/03, RTX 5060 Ti, Flash-Next IQ3_S) |
| --- | ---: | ---: | ---: | --- |
| **Deterministic** | 0.1 | 0.7 | 10 | MAF tool-discovery: 5/5 strict, 17 requests, 10.95 s median, 51,005 accumulated chars. Same correctness, ~28 % less accumulated tool-result context than Focused. Most compact/stable discovery strategy. |
| **Focused** *(was our default)* | 0.3 | 0.9 | 20 | MAF: 5/5, 17 requests, 10.77 s median, 70,554 chars. Full 21-scenario suite: 21/21 strict, 76 requests, 10.75 s overall median, discovery 14.02 s / 4,796 chars. The speed equal, exploration moderate. |
| **Balanced** | 0.5 | 0.95 | 40 | MAF: 5/5, 21 requests, 13.51 s median, 148,542 chars — more requests, more context, slower. |
| **Creative** | 0.7 | 0.98 | 80 (Strata capped at 64) | MAF: 5/5, 17 requests, 14.56 s median, 142,212 chars — slower. |

**Why Focused was the default (the decision at the time):** the old server default was temperature 0.85 (an October compromise between a historical 0.2 and an observed 1.0 — never a measured optimum). At 0.85 the model's tool behaviour varied run to run: it enumerated all tools (`ALL_TOOLS`), overshot search limits, and guessed argument spellings (`critical/Critical/CRITICAL/sev1/P1`) — 38 rejected calls in one day, all misnamed tools. The four-profile comparison (5 repetitions each, above) showed Deterministic and Focused tie on correctness, requests and speed; the only real difference was compactness (Deterministic ~28 % leaner). Focused was picked as the server default on the "consistent tool use for agents, still enough variation for creative work" logic; Deterministic was the pure-tool-pipeline choice. The presets were also measured to **not** fix Pi codemode failures (0–2/5 across all profiles — a tool-call emission problem, not sampling).

**Why the override era ended:** the presets were Flash-Next-only knowledge, and carrying them into the Qwen4 setup caused the loop above. The current policy (pack defaults) supersedes Focused as the default; the preset values are recorded here so a client that wants a specific profile can send it per request:

```json
{"temperature": 0.1, "top_p": 0.7, "top_k": 10}   // Deterministic
{"temperature": 0.3, "top_p": 0.9, "top_k": 20}   // Focused
{"temperature": 0.5, "top_p": 0.95, "top_k": 40}  // Balanced
{"temperature": 0.7, "top_p": 0.98, "top_k": 64}  // Creative
```

## Follow-up visual/browser observations — operator report (2026-12-06)

**Preliminary, not yet a per-request/per-item log analysis:** The user reports that **Flash-Next Focused** appears to give the strongest results on the full autonomous visual/browser Mensa task. Qwen4 can reach **125** at `high` in **7–8 minutes**, yet often completes quickly with results near **100**. A Qwen4 `Focused + xhigh` run consumed context and triggered compaction, whereas typical full runs remain under ~100K context. This is a potential **reasoning-allocation / early-decision** issue, not evidence that the screenshot tools need changing. **Focused is not reinstated as the universal server default.**

Before changing any sampling or recommending a new checkpoint, the operator will inspect **effective reasoning effort, per-puzzle thinking tokens, first-click timing, prior-turn reasoning preservation and compaction**. The detailed evidence requirements, competing explanations and model-level follow-ups are in [28 — Qwen4 reasoning behavior / log review](28-qwen4-reasoning-behavior-and-log-review.md). Keep the original visual/browser task with minimal instructions. Do **not** pursue prompt scaffolding or an image-to-text replacement as a remedy.

## Model-specific notes we measured

- **Flash-Next at 0.3 ("Focused") scored IQ 131** on the Mensa browser test with thinking `low` (2026-12-06) — the model is robust well below its recommended 1.0. It ran production traffic at 0.3 for a day with 0 errors across 308+286 soak turns. Cold sampling is safe for this model on this hardware.
- **Qwen4 at 0.3 looped** (the 138 K-token event). Qwen's own guidance for this family recommends temperature ~1.0 and presence penalties for long generations; we verified the pack carries 1.0/0.95/20. Do not run it cold without a repetition guard.
- **The `fit-max-tokens` guard** (both entries): clamps `max_tokens` to the context room left. It does not bound a loop (the loop ran to 138 K because the context was 262 K) — a sane request-side `max_tokens` (a few thousand) is the loop bound; `fit-max-tokens` just removes the 400 class of error.
- Both packs' metadata can be re-verified at any time:
  ```python
  sys.path.insert(0, "/srv/basalt/basalt-v0.7.0-linux-x64")
  from serve.engine.modelfile import ModelFile, sampling_defaults
  import json
  mf = ModelFile("/srv/basalt/models/Qwen3.8-FN-ISTA-IQ3_S.basalt")
  off, ln, _ = mf.sections["meta"]
  with open(mf.path, "rb") as f:
      f.seek(off); meta = json.loads(f.read(ln))
  print(sampling_defaults(meta))
  ```

## Where the old presets still live (artifacts)

- Strata's server-side implementation: `/srv/strata/logs/alias-sampling-feature-20261203.diff` (a patch to `terminal/serve/server.py`; must be re-applied after a `git pull`; tests in `serve/test_alias_sampling.py`).
- Pi's model entries carried `samplingParams` per preset until 2026-12-06 (removed with the current policy); the git history of this session has the exact JSON.
- The four-profile A/B raw results: `/home/herder/inference-tests/results/` (2026-12-02/03, the MAF discovery benchmark).
