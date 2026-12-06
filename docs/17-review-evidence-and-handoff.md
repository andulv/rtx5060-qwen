# Review findings, evidence requests, and handoff

**Date:** 2026-12-06
**Scope:** Local inference on the Dell PowerEdge T350 (Xeon E-2378, 96 GB DDR4, RTX 5060 Ti 16 GB).
**Status:** Review of the local agent's December 5–6 results. The items below are requests for the next local-agent run, not claims that new tests have been completed.

## Executive decision

Keep **Basalt v0.6.2 + Qwen3.8-Flash-Next ISTA IQ3_S** as the known-good production/staging baseline while testing Qwen4. The controlled same-weight results favor Basalt for cold prompts and conversation restoration; they do **not** show higher single-request decode speed from Basalt alone. Post-driver/IOMMU performance improved, but multiple factors changed in one reboot.

Do **not** start a custom fork yet. First resolve (1) Qwen4 versus Flash-Next on real coding-agent tasks, (2) cheap Basalt-specific tuning, and (3) evidence quality. Because this machine is a development/staging server, controlled reboots and driver A/B trials are acceptable.

Read:
- [Local engine measurements](results/2026-12-05-engine-comparison.md)
- [System tuning](13-system-and-driver-tuning.md)
- [Subcomponent knowledge base](15-subcomponent-knowledge-base.md)
- [Deployment runbook](14-deployment-runbook.md)
- [Qwen4 test plan](18-qwen4-evaluation-plan.md)
- [Current Basalt tuning plan](19-basalt-flash-next-tuning-plan.md)
- [System/IOMMU experiment plan](20-driver-iommu-and-memory-validation.md)

## What is already established on the local machine

| Finding | Confidence | Implication |
|---|---|---|
| Same IQ3_S weight source: Basalt has faster cold prompt TTFT and prefill than Strata | High within tested runs | Retain Basalt as baseline |
| Same weight source: decode about 52 tok/s with either engine before driver round | High for tested workload | Do not claim a Basalt decode win |
| Basalt conversation cache, 16 GiB / six slots, is essential to avoid long prompt rereads | High | Treat cache/restore as a release gate |
| Basalt soak (40 min, 286 turns) had zero observed errors | High for that duration only | Extend under real traffic |
| Driver 610→620 + iommu=pt + kernel update improved decode and fresh prefill | High for combined change, **unknown attribution** | Controlled reboot A/B is useful |
| capy-flash improves concurrency versus its own single stream | Medium | It only narrowly beats Basalt aggregate at two clients; test real agent completion |
| Qwen4 should be much faster than Flash-Next on this GPU | External hypothesis | Test quality and wall-clock tasks first |
| 74 GB/s equals physical DDR4 DRAM bandwidth | **Not established** | Re-measure carefully; physical dual-channel DDR4-3200 ceiling is 51.2 GB/s |

The 338-token fresh prompt and some follow-up cases are exceptions to the phrase “Basalt wins every prompt shape.” Present distributions, not only best samples. Converted weights are not proof of bitwise-identical computation: expert placement, numeric kernels and chat rendering may differ.

## Essential files requested from the local agent

A public GitHub repository is **not** an acceptable place for raw private conversations, API keys, complete environment files or any confidential CatHerder files. The local agent should create **sanitized excerpts, scripts and metadata**, not upload everything in the directories.

### P0 — Need now for reproducible conclusions

| Local source | Desired tracked output | Why |
|---|---|---|
| /srv/strata/deploy/ENGINE-ALTERNATIVES-20261203.md | docs/evidence/engine-alternatives-sanitized.md | Full test sequence, command lines, exceptions, negative trials, actual sample counts |
| /srv/strata/deploy/UPGRADE-20261202.md | docs/evidence/strata-tuning-sanitized.md | Explain how Strata was tuned before comparison |
| /home/herder/inference-tests/decode_probe.py | bench/decode_probe.py | Reproduce definition of emitted tok/s, time boundaries, sampler |
| /home/herder/inference-tests/prefill_probe.py | bench/prefill_probe.py | Reproduce fresh-token and cache-hit accounting |
| /home/herder/inference-tests/concurrent_probe.py | bench/concurrent_probe.py | Reproduce c=1/c=2/c=3 windows and request admission |
| /home/herder/inference-tests/pair120k.py and req4k.py | bench/ equivalents | Reproduce cold/warm TTFT and retrieval |
| /home/herder/inference-tests/soak_agent.py | bench/soak_agent.py | Reproduce interleaved conversation and tool-call load |
| /home/herder/inference-tests/engine_gates.sh | bench/engine_gates.sh | Preserve one reproducible quality and stability gate |
| /srv/basalt/basalt_config.json | profiles/basalt-iq3s.redacted.json | Exact production options, memory budget, aliases, grammar, sampler |
| /srv/basalt/start-basalt-qwen38.sh | profiles/start-basalt-qwen38.redacted.sh | Exact engine invocation, library path and environment requirements |
| Hashes of all model artifacts / binary commits | docs/evidence/build-manifest-YYYY-MM-DD.md | Tie measurements to the real pack and engine build |

If test fixtures contain private code or messages, **replace them with synthetic fixtures preserving length, tokenization and tool schema shape**. Keep the real private fixtures on the server, identified in the report by a local hash/opaque ID. Use the same private fixture IDs across comparisons, but do not copy the source content to this public repo.

### P1 — Highly useful for analysis

| Local source | Desired tracked output | Why |
|---|---|---|
| /home/herder/inference-tests/results/ | docs/results/ summary tables + raw JSON/CSV if sanitized | Analyze spread, confidence and outliers; preserve trial IDs |
| /home/herder/system-tweaks.sh | scripts/system-tweaks.sanitized.sh | Reproduce driver/IOMMU/persistence settings and verification |
| /srv/strata/config/qwen38-iq3s.json | profiles/strata-iq3s.redacted.json | Verify old baseline, including route-prior and other quality-changing flags |
| /srv/strata/logs/alias-sampling-feature-20261203.diff | docs/evidence/alias-sampling-notes.md | Record the local Strata patch without copying unrelated private code |
| Basalt/Strata engine logs during errors | docs/evidence/<run>-redacted.log | Cache eviction, expert tier, loaded drafter, OOM, memory/driver problems |
| Relevant CatHerder / Pi tool-trace metadata | docs/evidence/agent-trace-summary.md | Measure real tool-loop TTFT, completion and context growth |
| /srv/basalt/srv-basalt.sh | scripts/srv-basalt.sanitized.sh or a corrected operational note | Runbook says this path helper is stale; establish a working start/stop command |
| Previous October microbenchmark reports | docs/evidence/earlier-experiments-summary.md | Preserve failed tuning directions without rerunning |

### P2 — Only if targeted experiments need them

- A representative **private** coding-agent trace bank: task labels, repository state (local), expected tests, commands and ground-truth outcome. Keep task source private; publish outcome metrics, token counts, and trace hashes.
- Nsight Systems report or a compact CSV of time per CUDA kernel/stream and PCIe copy, especially on 938/1,473/4,009-token fresh prompts.
- The exact text of Basalt runtime help and startup capability logs for the tested binary.
- STREAM or other memory microbenchmark source, command line, data size, sample count, and perf/IMC counters if available.
- GPU utilization/power/memory samples during matched tests.
- IOMMU and driver A/B run manifests with boot IDs.

## How to organize returned evidence

Use a small, non-sensitive manifest beside each result:

~~~yaml
trial_id: YYYYMMDD-engine-model-fixture-repetition
label: local-measured
engine: basalt
engine_version: FILL_IN
engine_commit_or_binary_sha256: FILL_IN
model_source: FILL_IN
model_quantization: FILL_IN
model_file_sha256: FILL_IN
model_pack_version: FILL_IN
server_config_sha256: FILL_IN
driver_version: FILL_IN
kernel: FILL_IN
iommu_mode: FILL_IN
gpu_pcie_gen_width: FILL_IN
cpu_workers: FILL_IN
kv: int8
max_context: FILL_IN
max_running: FILL_IN
drafter: FILL_IN
cache_state: cold_or_warm
fixture_id: FILL_IN
fixture_sha256: FILL_IN
new_prompt_tokens: FILL_IN
cached_prompt_tokens: FILL_IN
accepted_output_tokens: FILL_IN
ttft_ms: FILL_IN
total_ms: FILL_IN
valid_tool_calls: FILL_IN
task_pass: FILL_IN
raw_log_file: FILL_IN
~~~

Record the **full engine launch log**, but remove tokens, auth headers, internal FQDNs when sensitive, user messages, secrets, and private tool results. Publicly visible repository links and test prompts are fine.

Recommended structure after the agent adds files:

~~~text
bench/                      reproducible driver and synthetic fixtures
profiles/                   sanitized executable configs, exact version labels
docs/evidence/              sanitized journals, logs and experiment manifests
docs/results/               concise test reports and summary CSV/JSON
docs/adr/                   model choice and engine fork decisions
docs/17-20*.md              current recommendations and detailed plans
~~~

## Specific corrections to verify

1. **RAM bandwidth:** Intel specifies two DDR4-3200 channels, 51.2 GB/s maximum physical theoretical bandwidth. A reported 74 GB/s from seven readers may be *summed process throughput*, CPU-cache traffic or a benchmark counting convention. It cannot directly establish main-memory bandwidth. Reproduce with a working set much larger than LLC and total IMC counters if accessible. See [system test plan](20-driver-iommu-and-memory-validation.md).
2. **Concurrent engines:** capy-flash c=2 aggregate 58.7 tok/s versus Basalt c=2 about 56.5 tok/s in the journal, **only ~4% different**. c=3 is a stronger capy result. Separate aggregate throughput from per-agent total wall time, fairness and protocol compatibility.
3. **Qwen4 residency:** ~99.5% GPU expert hits, where reported, does not mean 100% of experts reside in VRAM. Longer contexts and concurrent slots can change hit rate.
4. **Tool success:** codemode discovery 0–2/5 versus 21/21 declared-tool calls is not evidence that every Qwen model is bad at code. Re-test Qwen4 with the same tool contracts; isolate the model's reliability from client protocols.
5. **Lossy switches:** record any route-prior/tail-skip or custom quantization. Speed-only regressions/benefits are not quality-equivalent results.
6. **Runtimes change:** the published Qwen4 Basalt pack and instructions are changing quickly. Pin both engine and pack before each trial; do not silently compare 0.6.x and 0.7.x as if only the model changed.

## What I need first

The **minimum useful next handoff** is: the sanitized main journal, exact Basalt config/start script, all seven test scripts (including their token-count rules), representative raw results, and a version/hash manifest. This is enough to reproduce the findings and make implementation-level recommendations. The rest can be gathered only when a specific experiment needs it.

**No direct server access is assumed.** These paths are references from the local agent's runbook, not files already present in this GitHub repository.

## Sources

- Local: [engine comparison](results/2026-12-05-engine-comparison.md), [knowledge base](15-subcomponent-knowledge-base.md).
- Intel Xeon E-2378: https://www.intel.com/content/www/us/en/products/sku/212261/intel-xeon-e2378-processor-16m-cache-2-60-ghz/specifications.html
- Basalt run configuration: https://github.com/jesdga95/basalt/blob/main/docs/configuration/index.md
