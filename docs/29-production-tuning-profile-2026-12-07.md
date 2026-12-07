# Production tuning profile — 2026-12-07

## Applied profile

The production Basalt configuration now uses per-model settings based on the completed Basalt v0.7.0 campaign.

### Qwen4-35B-A3B NVFP4

- `max-context: 524288`
- `max-running: 4`
- `drafter: mtp`
- `spec: 8`
- `ple-io: direct`
- `ple-inflight: 256`
- `kv: int8`
- Pack sampling defaults retained: `1.0 / 0.95 / 20`

### Qwen3.8-Flash-Next ISTA IQ3_S

- `max-context: 262144`
- `max-running: 1`
- `spec: 4`
- `prefill-cpu-share: 0.6`
- `kv: int8`
- Existing control vector retained.
- Pack sampling defaults retained: `1.0 / 0.95 / 20`

## Why

- Qwen4 MTP 8 was selected as the stable general workload profile. It beat DFlash2 and off, while the MTP 4 advantage was workload-sensitive and more obvious on fixed-length code than on prose or compact tool completion.
- Qwen4 direct PLE retained effectively all measured performance while avoiding the approximately 10 GiB RAM increase of PLE RAM mode. Inflight 256 matched 64/128/512.
- A 487,601-token Qwen4 request passed beginning/middle/end retrieval with the 524,288 profile. The advertised 1M path was not made a production setting: 770K took about 405 s TTFT and a roughly 986K request was refused by the actual KV pool.
- Qwen4 retained useful aggregate batching through four 65K active histories: 190 tok/s at two active, 197 at three and 204 at four, with no observed preemptions. Per-client speed fell from about 101–110 tok/s at two to 53–58 tok/s at four, so aggregate capacity and individual latency must be watched separately.
- Flash-Next `spec 4` repeated 4–9% short/medium decode gains and passed deterministic tool/code gates. It is a limited production trial, not a proven universal gain: 65K/120K results were mixed, and task wall time can improve less than tok/s when output length changes.
- Flash-Next `max-running=1` remains because two to four 65K simultaneous requests reduced useful work per client while aggregate throughput stayed around 45–47 tok/s. A c=4 diagnostic observed one-token verify windows and effectively absent drafting.
- ISTA IQ3_S remains the Flash-Next pack. UD-IQ3_XXS did not repeat its older v0.7.0-independent advantage, and UD-IQ4_XS cost roughly 25–30% decode speed with about 10 GiB more observed RSS and no demonstrated task-quality gain in the screening pass.

## Operational caveats

- Qwen4 `max-context=524288` and `max-running=4` were tested on separate axes, not as four simultaneous 512K contexts. Do not infer that four full 512K conversations fit or remain fast together.
- The 524,288 profile can admit a roughly 490K request, but free expert/KV capacity depends on active sessions and cache state.
- `fit-max-tokens` clamps a request to available context; it does not bound pathological generation loops. Keep clients' explicit output caps reasonable.
- Sampling remains client-overridable. The current logging records request values and the effective values sent to the engine.

## Additional recommendations

1. **Observe the combined Qwen4 profile before further changes.** Capture `/v1/status`, `/metrics`, journal events, RAM/VRAM, preemption count and per-client completion time under real multi-agent traffic.
2. **Test combined pressure explicitly.** Prioritize 2 × 128K, 2 × 256K, 4 × 128K and one 400K request. Stop if KV preemption, expert displacement, severe p95 latency or RAM pressure appears.
3. **Keep a rollback to `max-running=3`.** It delivered nearly all Qwen4 aggregate throughput at 65K (197 versus 204 tok/s at c=4) while preserving 70–73 tok/s per client rather than 53–58.
4. **Rollback Flash-Next spec 4 if real-agent evidence is worse.** The short-context speed gain is repeatable, but 65K/120K output paths were mixed. Monitor long-history completion, not only decode rate.
5. **Keep Flash-Next concurrency at one.** Revisit only after the c=4 width-one verify behavior and draft suppression have been profiled in code.
6. **Keep Qwen4 PLE direct.** RAM mode's approximately 0.2–0.4 s gains did not justify about 10 GiB additional process RSS.
7. **Keep Flash-Next YaRN off.** It retrieved correctly through about 488K, but the final TTFT was 477 s and prefill fell to about 1K tok/s.
8. **Do not apply IQ4_XS solely for potential quality.** Run 20–30 verified real coding-agent tasks before paying its speed and RAM cost.
9. **Measure task correctness and wall time alongside tok/s.** Different draft depths changed response paths and emitted token counts even with a fixed seed.
10. **Next source-code target:** compare the v0.6.2 and v0.7.0 Flash-Next draft/window policy. Plain decode is equal, while speculative acceptance and throughput regressed; the c=4 one-token-window path is a second isolated target.

## Evidence

- `docs/results/2026-12-07-basalt-v070-exploration.md`
- `docs/results/2026-12-07-basalt-v070-focused-abba.md`
- `docs/results/2026-12-07-basalt-v070-long-history-and-quality.md`
- `docs/results/2026-12-07-basalt-v070-long-history-concurrency.md`
- `docs/results/2026-12-07-basalt-v070-flash-quantization.md`
- `docs/results/2026-12-07-basalt-v070-qwen4-context.md`
- `docs/results/2026-12-07-basalt-v070-flash-yarn.md`
- `docs/results/2026-12-07-basalt-v070-regression-and-build.md`
