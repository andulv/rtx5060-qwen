# Flash-Next expert-cache research bundle — 2026-12-12

Sanitized bundle for offline cache-policy analysis. This directory contains no prompts, token IDs, completions, credentials, tool arguments, source files, or transcript text.

## Collection

A normal long-running Qwen3.8 coding workload was collected after profile-learning flags became effective on the restarted production engine. Run start: `2026-12-12 17:35:14` (UTC). Extraction ended at `2026-12-12 19:58:15` UTC.

The data covers:

- 163 completed requests;
- 78,177 emitted decode tokens;
- 332,628 fresh prompt tokens and 28,775,226 reused prefix-cache tokens;
- 1.21 billion aggregate expert lookups in the aggregate metrics window; the extracted per-request rows contain 43,690,080 lookups and 24,964,103 VRAM hits;
- 26,000 reported decode windows after the restart;
- representative resumed conversations, long contexts, topic/session transitions, and a cold 67,967-token read in the same engine run.

Machine-readable totals are in `summary.json`.

## Files

- `summary.json`: extraction window and aggregate counts.
- `manifest.json`: actual engine, pack, configuration, hardware, capacity and profile state.
- `geometry.json`: exact 48 × 512 expert geometry and per-layer blob sizes. There are seven unequal blob sizes.
- `requests.csv`: 163 sanitized request records containing counts, prefill/decode timing, draft counters, and expert hit counts. `request` is a synthetic anonymous ID.
- `adaptation.csv`: ordered adaptive-policy summaries at 2,000-window intervals: swaps, rounds, VRAM-hit demand, CPU demand, and draft-ranked rounds.
- `aggregate-samples.jsonl.gz`: bounded 1–2 second snapshots from the authenticated local metrics endpoint. It contains sampled aggregate residency/usage and hardware telemetry, not prompt data.
- `startup.txt`: current-run startup and auto-planner decisions.
- `profiles/qwen4exp-48x512.shipped.prof`: untouched shipped profile copy.
- `schema.md`: field meanings and limitations.

## Identity

- Engine: Basalt 0.7.2, reported commit `c696074aa1`
- Binary SHA-256: see `manifest.json`
- Pack: `Qwen3.8-FN-ISTA-IQ3_S.basalt`
- Pack SHA-256: `35c70816114e87d8796ee1c42f0b06705de9f430d9ab1badcc37198d6b106ec0` (existing converter-verified record; the 87.6 GB pack was not rehashed)
- Shipped profile SHA-256: see `manifest.json`

## Learned profile status

The restarted engine has the required flags:

```text
--expert-profile-save /srv/basalt/profiles/flash-next-learned.prof
--expert-profile-save-every 10
```

It started from the shipped profile. The periodic learned file was not emitted during this capture despite many request boundaries, and therefore no learned profile is included. The profile is expected to be available on graceful engine exit; the running session was not interrupted to obtain it. This missing file must not be inferred from aggregate heat counters.

## Simulator limitations

These records are useful for aggregate cost, hit-rate, context-capacity, adaptive-round and prefill/decode analysis. They do **not** reconstruct the required time-ordered expert-demand sequence:

- `experts_map` samples only 640 of 24,576 experts;
- `hit_rate` is an aggregate request-level measure;
- `adaptation.csv` summarizes rounds rather than preserving each expert swap;
- no full slot-to-expert start map, pending/ready move sequence, or row-level grouped route list was available from the production endpoint.

A profile ranking is initial placement only, not a time-ordered activation record. The external agent should label any baseline replay from this bundle as approximate and use a future opt-in route trace for reuse-distance and future-aware placement studies.

## Counter semantics

- Prefix-cache `reused` tokens are unrelated to expert-cache hits.
- `output_tokens` are emitted tokens; drafted and rejected speculative rows are separate work.
- Hit counts/percentages in `requests.csv` are decoded expert lookups and lookups on the main VRAM tier, not the UI's 640-expert sampled map.
- Adaptation windows are execution windows, not elapsed-time intervals.
- Slot capacity changes with elastic KV and prompt/vision loans. The startup and live capacity are in `manifest.json`, while request-time changes remain only partially represented in the aggregate telemetry.
