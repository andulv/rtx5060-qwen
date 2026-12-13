# Expert cache — data request for offline research

Date: 2026-12-12

## Objective

Give the research agent enough data to understand the current Flash-Next expert cache and build an offline simulator of alternative placement policies. Use normal coding, research and tool-agent work where possible. The simulator must help us decide whether a better policy is worth implementing in Basalt. It is not a new engine regression campaign.

Start with the existing server data. Obtain one small useful sample before adding more diagnostics. Stop if a step already gives sufficient evidence for the next decision. Report missing data explicitly.

## 1. Establish the actual server state (read-only)

Use the recorded paths in [RUNBOOK.md](RUNBOOK.md), but verify them against the running server. Do not assume the Dec 8 repository snapshot is current.

Collect:

- Actual engine build/version/commit and binary path; exact Flash-Next pack filename and known SHA-256. Use existing checksum records if available; do not reread a huge pack just to repeat an established checksum.
- Effective Flash-Next settings, including KV format, context ceiling, active slots, spec/drafter, expert cache size and profile, adaptive flags, RAM reserve, CPU workers/affinity, resident expert settings and prompt CPU share. Include the actual startup auto-planner choices, not only the input JSON.
- Available/free VRAM and RAM, expert tier capacities, GPU/RAM/SSD placement, bytes per expert blob by layer, number of layers/experts/top-k, and separate drafter placement if it exists. Identify the actual pack geometry and whether all cache slots have the same size.
- CPU topology/SMT and effective worker affinity. Existing measured link and CPU expert rates, if available.

Useful read-only starting points on the recorded host (adjust paths if needed):

```bash
systemctl show basalt-qwen38.service -p ExecStart -p MainPID -p User
readlink -f /srv/basalt/current
lscpu -e=CPU,CORE,SOCKET,NODE,ONLINE
nvidia-smi
df -h /srv/basalt
curl -fsS http://127.0.0.1:9931/health
curl -fsS http://127.0.0.1:9931/v1/status
curl -fsS 'http://127.0.0.1:9931/metrics?model=qwen3.8-flash-next-iq3_s'
```

Inspect `/srv/basalt/basalt_config.json`, the launcher and model-specific engine logs under the serving user's `~/.cache/basalt/<hash>/engine.log`. Use `journalctl -u basalt-qwen38` for service events. Identify the actual engine child process, not only the router PID, if checking command-line flags. Use the installed engine's `--list-flags` or help to verify supported options; do not start a second GPU engine to inspect flags. Redact secrets and private paths or request data before transfer.

## 2. Reuse existing data first

Look for:

- Existing shipped, custom and saved learned `.prof` files. Record the source of each file, model/geometry, time and whether it was actually loaded. Check logs for effective profile settings and successful saves. Preserve the original shipped file.
- Recent engine logs with startup placement, per-request `hit=`, decode rate, reused/fresh tokens, emitted tokens, prompt timing, draft counters and available adaptive-copy statistics. Extract a small set of representative records from existing usage. Include request order/model swaps if available; distinguish prefix-cache reuse from expert-cache hits.
- Existing route dumps, per-expert statistics, diagnostic traces and `--decode-timing`/`--draft-log` output. Record what each counter measures and its units. In batch mode a reported timing can include shared work; do not sum it over requests.
- Relevant older evidence, including why the Strata learned profile failed and why the later feedback attempt did not engage (argument ordering). See [KNOWLEDGE.md](KNOWLEDGE.md) and the [archived expert-cache notes](https://github.com/andulv/rtx5060-qwen/blob/f96d96184a1bf7cf767498cb7afb50903ebc4045/docs/15-subcomponent-knowledge-base.md).

Give a brief answer: can we already identify individual experts, or only aggregate behavior? Ordinary hit-rate/timing logs do not reconstruct a route sequence. A profile is useful for initial ranking but is not a time-ordered record of activations. Pi session text alone cannot recover routed experts without a model replay.

## 3. Collect a learned placement during normal use

If profile saving is not already active, check whether the actual binary supports it and the adaptive tier is active. Coordinate a safe configuration change with the operator. If a restart is needed, wait for an agreed idle period. Do not interrupt current work.

Example engine options for Flash-Next (merge into the effective per-model engine configuration; do not replace its existing object):

```json
{
  "expert-profile-save": "/srv/basalt/profiles/flash-next-learned.prof",
  "expert-profile-save-every": 10
}
```

Create the directory with permissions for the service account. Use a separate output file, never the shipped profile. Leave `expert-profile` unchanged for this collection. Verify the flags reach the engine and a save completes. Preserve a few timestamped snapshots around ordinary workloads (for example coding, tool-heavy and mixed research). If a model swap or shutdown creates a new profile, record that boundary. Do not artificially prolong the session to obtain snapshots.

Important implementation detail in the inspected experimental revision: the adaptive tier saves a ranked list of (layer, expert) pairs, resident experts first, then heat and prior rank. Heat accumulates decayed usage sampled at adaptive rounds, not exact lifetime route counts. The file does not preserve the count values or the order of accesses. The engine seeds usage from prompt routing (resident experts and a limited number of nonresident experts). The simulator must not mistake the saved ranking for the original frequency distribution.

If saving is already active, use the existing files instead. If enabling it is impractical, report that and continue with existing evidence. Do not load a learned profile into production automatically.

## 4. Minimal route capture for the simulator

**Implementation available:** [Basalt diagnostic branch `experiments/expert-cache-trace-v072`](https://github.com/andulv/basalt/tree/experiments/expert-cache-trace-v072), based on the recorded production 0.7.2 commit `c696074aa1`. Follow the [branch's capture instructions](https://github.com/andulv/basalt/blob/experiments/expert-cache-trace-v072/docs/experiments/expert-cache-trace-v072.md). Build separately, check a short 16-window capture, then collect a bounded sample from normal local-agent use if valid. This branch has not yet been compiled or GPU-tested. It captures target verify/decode demands and prefill usage seeds, not ordered prefill routes or individual drafter expert accesses. No new tracing implementation is required for the first trial.

The core requirement is a **time-ordered sequence of expert demands** plus initial cache state and the actual capacity/placement changes. Aggregate counts cannot answer questions about reuse distance, short-term prediction or migration timing.

First check existing tracing. The inspected CLI supports `--dump-routing` for per-layer and per-position expert IDs/weights. This is a possible seed for a simplified simulator, but verify which paths it captures; a CLI route dump alone does not necessarily contain real serving prefill, draft/verify boundaries, cache events or timing. `--diag-tier-frozen` changes execution and is not a faithful trace of normal adaptive behavior.

If the data is not already available, use a small opt-in capture in the experimental Basalt branch. Inspect the actual source first. Do not add a general tracing framework or a new mandatory production feature. Prefer the existing route-count/verify data at a point where IDs are already available to the host. Avoid forced GPU synchronization or per-expert synchronous disk writes. Buffer and flush in chunks. Report dropped events and capture limitations.

Capture a short representative sequence of normal local-agent turns, including a resumed turn and a topic/request change if convenient. A few hundred to a few thousand decode windows can be a useful first sample; no fixed quota. Include fresh prefill if possible. Use the experimental endpoint and normal manual workflow as agreed with the operator; no second engine competing for VRAM. If a trace from a real task is not practical, use a sanitized representative replay and label it.

### Minimum trace contract

Use JSON Lines, CSV or a compact documented binary format. Prefer JSON Lines for event metadata and sparse/batched ID lists initially. Use monotonically increasing event/round/window IDs and preserve execution order. The following is a logical schema, not a required implementation format.

| Record | Required fields |
| --- | --- |
| Run metadata | Schema version, build/pack identity, model geometry, expert bytes by layer/tier, effective policy/settings, initial resident expert set or slot-to-expert map, initial heat/usage if not a fresh start, capacity by tier. |
| Request/phase | Anonymous request/session ID, request order, phase (prefill, target verify/decode, drafter), fresh/reused token counts if known, context length and window ID. |
| Expert demand | Phase, window/chunk ID, layer, expert ID, number of routed rows for that expert (or a row-level list), order or grouping within the window. Preserve which rows belong to one grouped execution. |
| Residency/capacity | Effective cache budget/slot count and changes due to KV, prompt loans, vision or other events. Initial snapshot plus admission/eviction events, with expert ID, tier and slot. |
| Adaptation | Round boundary, observed usage increments or sufficient raw demand data to reconstruct them, prompt-seeding inputs when used, scheduled moves and when each move becomes usable. Distinguish pending from resident. |

Record the real executed route demand, including rejected speculative rows when they incurred work. Keep accepted/emitted token count separate from work done. For a drafter with separate weights, use a distinct namespace. If row-level capture is expensive, grouped expert counts in each ordered window/layer are sufficient for a first cache simulator; record what ordering was lost. If prefill uses only a histogram in the actual policy, record that histogram and token count at the seeding boundary.

For a trace that starts mid-session, include the resident map, current policy counters/decay state and pending swaps, or start the capture at a known clean state instead. Do not clear a user's conversations to obtain a clean capture.

Illustrative records (not actual measurements):

```jsonl
{"event":"demand","seq":120,"request":"r2","phase":"verify","window":18,"layer":7,"experts":[[13,2],[41,1],[92,3]]}
{"event":"move_submit","seq":121,"round":18,"expert":[7,92],"from":"ram","to":"vram","slot":42,"bytes":2000000}
{"event":"move_ready","seq":124,"round":18,"expert":[7,92],"slot":42}
```

A cache policy may compute an expert on CPU rather than fetching it. Distinguish an actual executed miss from an admission or prefetch; do not model every miss as an automatic PCIe transfer.

### Useful timing extensions, if cheap

- Window elapsed time, accepted/drafted/verified rows, and CPU expert/worker wait, GPU stage times, PCIe copy duration and bytes, and synchronization/idle gaps. Include timestamp units and overlap. Record actual CPU/GPU placement at demand time if available.
- CPU expert group size and execution time, especially one-row IQ3_S work versus grouped work. Per-expert timings are optional; layer/window aggregates can provide a first cost estimate.
- If possible, distinguish load/evict/prefetch transfers from direct execution and distinguish prompt borrowing from adaptive eviction. Include any diagnostic overhead.

Reuse existing `--decode-timing`, `--wait-stats`, `--profile`, `--draft-log` or trace-ring output when supported and appropriate. These flags can affect performance; do not claim the instrumented rate is a clean production benchmark. Do not require every timing field before sending a useful demand trace.

## 5. Return a small research bundle

Keep raw logs and private prompts local. Provide a sanitized bundle in a separate location, not a large new tree of raw data in the active Git repo. An agreed local directory or file transfer is sufficient; add only a concise result/link to the repo. Check disk space first; use compression and bounded capture. Do not delete packs or rollback data to obtain space.

Suggested bundle:

| File | Contents |
| --- | --- |
| `README.md` | What was collected, date, exact build, method, limitations, file descriptions and how to obtain the files. |
| `manifest.json` | Machine/model/configuration and effective geometry/capacity. |
| `requests.csv` | Sanitized existing request/metric summary. |
| `profiles/` | Shipped and a few learned profile snapshots, with provenance. |
| `trace.jsonl.gz` | Ordered route and residency events, if available. |
| `timing.csv` | Available timing and transfer observations. |
| `schema.md` | Field meanings, units, phase semantics, missing values and any dropped events. |

Use anonymous request/session IDs. Do not include prompt text, token IDs, completions, credentials, tool arguments, source files or private transcript content in the transfer. Expert IDs are sufficient for cache analysis. Treat traces as workload-derived data; do not publish them without operator approval. Report where the research agent can retrieve the bundle. If it cannot be transferred, return the inventory and a small sanitized example first.

## 6. Intended offline simulator (why these data matter)

The research agent will use the bundle to:

1. Analyze expert frequency, reuse distance, within-window overlap, layer distributions, and stability across task/session boundaries. Compare the shipped and saved profiles on separate later traces; avoid fitting and evaluating on the same conversation.
2. Reproduce the current adaptive policy at the fidelity the trace permits. Include the prompt-derived seed, decay, admission limits, actual slot capacities, asynchronous moves and CPU fallback. Compare replayed baseline hits/moves against observed counters before trusting candidate differences. If only demand sequences exist, label the baseline as an approximation.
3. Compare inexpensive policies: static top-K, LRU/LFU, decayed counts, migration hysteresis, cost/byte-based admission and predictable short-term reuse. A simple cost/benefit model can be refined with measured CPU/GPU/PCIe costs. Consider request-aware or drafter-aware signals only if the trace supports them.
4. Estimate an optimistic future-aware upper bound on cache benefit (for example an idealized equal-size, instantaneous, unweighted farthest-next-use cache for an appropriate sequential trace). State its simplifying assumptions; it is not an optimal latency policy for batched, unequal-size, asynchronous execution.
5. Report hit rate by phase, executed misses, estimated traffic, swaps, capacity and modeled exposed latency, not a fabricated tok/s result. Account for grouped rows and overlapping work. Use sensitivity ranges where actual miss costs are unknown.

A fixed-route replay is a counterfactual approximation: moving experts changes numerical rounding in Basalt and can change future token choices and routing. A simulator can prioritize implementation ideas, not establish quality or real speed gains. Validate only promising policies with a small live trial and normal local-agent work.

## References and scope

Inspected Basalt experimental snapshot: `d40362214b400687cf3ed09c959af3f76da6cb04` (upstream parent `03e897d4`). Confirm all flags and code behavior against the actual running version.

- [Adaptive tier](https://github.com/andulv/basalt/blob/d40362214b400687cf3ed09c959af3f76da6cb04/docs/configuration/adaptive.md), [configuration](https://github.com/andulv/basalt/blob/d40362214b400687cf3ed09c959af3f76da6cb04/docs/configuration/index.md), [diagnostics](https://github.com/andulv/basalt/blob/d40362214b400687cf3ed09c959af3f76da6cb04/docs/configuration/diagnostics.md), [probe](https://github.com/andulv/basalt/blob/d40362214b400687cf3ed09c959af3f76da6cb04/docs/probe.md).
- [Adaptive tiers and prompt seeding](https://github.com/andulv/basalt/blob/d40362214b400687cf3ed09c959af3f76da6cb04/src/models/qwen4exp/serve/tiers.cpp), [profile save](https://github.com/andulv/basalt/blob/d40362214b400687cf3ed09c959af3f76da6cb04/src/models/qwen4exp/serve/tier_profile.cpp), [profile format and ranking test](https://github.com/andulv/basalt/blob/d40362214b400687cf3ed09c959af3f76da6cb04/tests/core/expert_profile_save_test.cpp).
- [Flash-Next memory and KV](https://github.com/andulv/basalt/blob/d40362214b400687cf3ed09c959af3f76da6cb04/docs/models/qwen38-flash-next.md).

The instructions in [AGENTS.md](AGENTS.md) and [RUNBOOK.md](RUNBOOK.md) apply. No production promotion, destructive cleanup, extensive benchmark suite or mandatory full data matrix. Send useful partial data as soon as it is available; identify the next missing input instead of collecting everything by default.

## Update 2026-12-13: offline simulation

The full schema-1 capture has been replayed. See [the simulation results and reproduction commands](results/expert-cache-simulation-20261213/README.md) and [the simulator](tools/expert-cache-sim.cjs). The recorded-residency replay agrees with all 2,155,680 routed activations. The approximate adaptive baseline is close to measured hit rate and traffic. The first live candidate is a configuration-only change to decay 0.98; the next candidates increase the per-layer promotion margin. No production changes have been made.
