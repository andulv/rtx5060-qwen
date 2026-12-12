# Bundle schema

## `aggregate-samples.jsonl`

One JSON object per local metrics poll.

- `captured_at`: Unix epoch seconds at collection time.
- `engine`: effective engine status, including slots, KV, cache capacity, worker count, pcie fraction, and build ID.
- `live`: current request phase/counts only; no prompt content.
- `requests`: recent request metadata; IDs are anonymous local router IDs.
- `experts_map`: Basalt UI telemetry. `total=24576`; arrays contain 640 evenly sampled experts. `tier`: 0 VRAM, 1 peer, 2 RAM, 3 file. `routed` is lookups/second over a short window; `recent` is an exponentially faded lookup count. Array ordering identifies sampled map positions, not a complete row-by-row route.
- `gaps`: decode gap summaries; `cause`, duration, and slot.
- `hardware`: point-in-time CPU/GPU/RAM/PCIe/disk metrics.
- `hardware_static`: hardware identity.
- `history`: 60-second aggregate series, not per-expert sequencing.

## `requests.csv`

- `prompt_tokens`: total request context tokens.
- `reused`: prefix-cache-reused tokens; this is not expert-cache reuse.
- `hit_rate`: aggregate executed VRAM expert lookup share for the request.
- `drafts_offered` / `drafts_accepted`: speculative work and acceptance counters; emitted output is separate.
- `decode_tok_s`: emitted-token decode rate.
- `ttft_s`, `prompt_ms`: request timing.

## `geometry.json`

- `layers`: one row from the pack's `experts.layout` section for layers 0–47.
- `blob_bytes`: exact bytes occupied by each expert blob at that layer.
- `expert_section_bytes`: 48 × 512 blobs, 50,292,326,400 bytes.
- Slot sizes are not uniform because the pack has seven blob sizes.

## Missing from aggregate telemetry

- Ordered expert IDs for every executed layer/window/row.
- Accepted versus rejected speculative route grouping at demand time.
- Full initial and changing slot-to-expert maps (the UI exposes only a sampled map).
- Move submission, actual copy completion, and whether a pending expert became usable in the next window.
- Per-layer counts for prefill prompt seeding, except where external instrumentation adds them.
- Per-expert CPU/GPU timings and exposed overlap.

These missing fields prevent replay of current adaptive placement. Candidate policy comparisons remain approximations until an ordered trace and residency events are captured.
