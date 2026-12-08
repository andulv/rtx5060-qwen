# Controlled benchmark and profiling plan

**Use:** reference protocol for a controlled comparison, not the default for a local tweak. See the [engine comparison results](results/2026-12-05-engine-comparison.md) and [everyday experiment loop](lab.md).

## Questions this plan must answer

1. Which complete deployable engine/pack is best for **one active coding agent**?
2. Which complete system is best for **two concurrent coding agents**?
3. Are observed differences caused by engine code, model quantization, KV format, expert cache, warm-up, CPU worker settings, or MTP?
4. What component is on the critical path, and which small change can improve it?
5. Does the faster configuration retain task quality, tool-call correctness and long-session stability?

## Comparison classes

**A — Same-model engine comparison.** Same model revision, ideally identical quantized tensors, exact prompt tokens, sampling and KV setup. A format conversion can change numerical behavior, so document whether the comparison remains numerically identical.

**B — Best deployable pack per engine.** Each engine uses its best valid model pack under the same RAM/VRAM/quality target. The result answers deployment preference, *not* kernel efficiency.

**C — Different model candidates.** Compare Qwen3.8-Flash-Next to dense/MoE alternatives on task performance and latency. Do not use this to claim an engine optimization.

Always label every result A, B or C.

## Reproducibility manifest (required)

For each trial record:

- Timestamp, trial ID, Git SHA/release binary digest, startup flags/environment, compiler/toolchain, driver/CUDA version.
- Complete model source URL, revision and SHA256 of every pack/sidecar, quantization, KV format, context limit, reasoning/sampling parameters, MTP settings.
- Hardware info: CPU frequencies, governor, RAM clock, NUMA, free memory, current PCIe width/gen, GPU power/temperature/clocks and memory usage.
- Cache status: cold/warm model weights, cold/warm expert tier, prompt-cache state, restored conversation state.
- Active clients, prompt lengths, output limit, tool schema and workload fixture revision.
- Raw request/response events, per-token timestamps if available, engine diagnostic logs and any error/retry/cancellation.
- Exact commands and environment so another agent can rerun the trial.

Store machine-specific data, not secrets: redact API keys, private paths and confidential prompts before committing. Large raw logs belong in a versioned external location with a manifest pointer, not as hidden Git binaries.

## Workload matrix

| Case | Requests | Prompt/context | Output | Purpose |
|---|---:|---|---|---|
| S1 cold short | 1 | 0.5–2K | 256–512 | Startup, TTFT |
| S2 interactive | 1 | 4K | 512–2K | Typical coding-agent turn |
| S3 medium | 1 | 16K | 512–2K | Repeated context |
| S4 long | 1 | 64K | 512–2K | KV and prefill |
| S5 very long | 1 | 128K–262K if supported | 512 | Streaming/pressure |
| S6 extension | 1 | 512K+ **only if supported and stable** | 256 | Capacity experiment, not primary gate |
| C1 paired equal | 2 | 4K + 4K | 1K each | Genuine parallel decode |
| C2 paired asymmetric | 2 | 4K + 64K | 1K each | Head-of-line blocking, fairness |
| C3 paired long | 2 | 32K + 32K | 2K each | KV and RAM pressure |
| C4 burst | 4 arrivals, max 2 active | mixed | 256–1K | Queueing; secondary capacity target |
| A1 agent trace | 1 | 5+ tool-call turns | actual | Prompt-cache reuse and protocol correctness |
| A2 two-agent trace | 2 | independent tool-call histories | actual | Interleaving + quality |

Short and long fixtures must be **identical token IDs** wherever the engine supports a shared tokenizer. Where token IDs differ, use an explicitly marked best-system comparison.

Repeat cold and warm trials. Warm expert caches and prefix reuse often make a larger difference than kernel changes.

## Metrics and definitions

- **TTFT**: elapsed wall time from request transmission to first generated output token; also report queue wait separately when exposed.
- **Prefill**: *new* prompt tokens processed per second; do not divide by the whole prompt when thousands were cached.
- **Decode**: **accepted/emitted** output tokens / decode wall time; drafts rejected by the target do not count as output.
- **Total request latency**: start to final generated output; p50, p95, p99 where sample size permits.
- **Two-client aggregate throughput**: all accepted output tokens / wall time between first start and last completion.
- **Per-client throughput and fairness**: report each request's TTFT, tokens/s and total time; Jain's fairness index may supplement but not replace p95.
- **MTP**: proposals, accept rate, committed tokens per verification window, passes/s, verification cost.
- **Resource use**: peak/average GPU/CPU/RAM, GPU expert hit rate, PCIe transfer volume/time, KV growth, CPU worker busy/wait time and DRAM throughput.
- **Reliability**: startup failures, invalid tool calls, malformed JSON, premature stop, OOM, incorrect context reuse, cancellation behavior.

Do **not** present developer-reported numbers on other hardware as local measurements.

## Experimental controls

1. Run a single engine at a time; ensure other inference processes are stopped.
2. Pin power limit, governor, CPU affinity and request fixtures; document real hardware state.
3. Run a preliminary warm-up, then **at least five** paired measurements where cheap enough. Rotate order ABBA or randomized balanced blocks to avoid drift.
4. Compare medians and spread (p10–p90 or confidence intervals). Do not accept a 1–2% apparent gain when run-to-run variation is similar.
5. Re-run the best candidate with realistic full-agent traces, not only short prose.
6. Run quality tests before accepting changes to quantization, arithmetic or scheduling.
7. Test both one and two simultaneous requests after every change.
8. Log baseline **both before and after** the experimental batch to detect thermal or machine-state drift.

Use the same context limit/KV pressure, fixed cache tier, and fixed drafting state during **engine-mechanism** tests; allow each engine's recommended settings only in a separate *best-system* class.

## Tools already available

Strata provides an official suite (check CLI for the pinned version):

```bash
strata bench run --profile PROFILE --track default
```

Documentation: https://github.com/Niko1221/Strata/blob/main/docs/COMMUNITY_BENCHMARKS.md

Basalt provides a machine probe and diagnostics:

```bash
basalt-probe --model PACK.basalt
```

The probe proposes worker count, adaptive tier settings, prefill CPU share and profile reuse without saving changes. More detail: https://github.com/jesdga95/basalt/blob/main/docs/probe.md

For capy-flash, use the selected release's documented serve flags and an **independent HTTP client harness**; do not assume that engine-specific benchmark suites use the same tokenizer or definition of output speed.

A neutral external driver should send OpenAI-compatible requests with fixed prompts, capture SSE event timestamps, validate stop reasons, and serialize JSON results. A plain Python `httpx` or .NET `HttpClient` runner is sufficient; it should not interpret model-output bytes when counting engine-reported tokens.

## Profiling the real bottleneck

1. Capture per-layer CPU expert time and task wait/dispatch time.
2. Capture GPU kernel and stream timelines (Nsight Systems if practical).
3. Measure PCIe transfer time and concurrent host RAM reads.
4. Sample GPU memory/clock/power and CPU frequency to rule out throttling.
5. Calculate **overlapped critical-path duration**, not CPU+GPU time summed.
6. Repeat with worker counts and expert cache size varied independently.

Use `nvidia-smi dmon`, system counters (`perf` where permissions permit), the engine's own probes, and a bandwidth benchmark as corroborating measurements. A microbenchmark that increases host GB/s but increases TTFT is a **regression**.

## Quality gates

- Exact same weights and numerics: deterministic token identity where documented; inspect tool-call structure and finish reasons.
- Different quantization/arithmetic: reference logits/KLD or perplexity **plus** representative coding-agent tasks, JSON schema validity and tool-argument checks.
- Prompt-cache and batching: replay independent sessions, interrupt/resume, same request alone vs concurrent, temperature 0, and warm/cold restarts.
- Report any output drift when expert placement changes CPU/GPU rounding. Do not treat bitwise identity as guaranteed if the original engine documents otherwise.

Recommended quality material: https://github.com/jesdga95/basalt/blob/main/docs/precision/quality-suite.md

## Reporting

Use [results/TEMPLATE.md](results/TEMPLATE.md). Include all five engines only if there is sufficient evidence; “not tested” is better than inferred numbers.

At the end provide:
- one table for **single-request** deployment,
- one table for **two-request** deployment,
- one *controlled* same-weights comparison,
- one bottleneck/critical-path report,
- a small number of actionable experiments, each with expected risk and acceptance gate.
