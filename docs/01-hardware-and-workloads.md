# Hardware, workloads, and constraints

**Snapshot:** 2026-12-05. Confirmed by the operator unless marked **to verify**.

## Target machine

| Component | Working information | Important consequence |
|---|---|---|
| Host | Dell PowerEdge T350 | Single server, no portability requirement for an experimental fork |
| CPU | Intel Xeon E-2378, 8 cores / 16 logical threads, 2.60 GHz base | CPU-offloaded MoE experts are a main optimization target |
| CPU ISA | Intel AVX2 and AVX-512 family; VNNI behavior must be verified from local `lscpu` | Build the correct SIMD path, but do not assume every AVX-512 extension |
| RAM | 96 GB DDR4 | Working set, page cache, pinned buffers and KV can compete for capacity |
| Memory controller | Two DDR4-3200 channels, per Intel | Peak is 51.2 GB/s **only if operating at 3200 MT/s**; real bandwidth will be lower |
| GPU | One GeForce RTX 5060 Ti, 16 GB, Blackwell (SM120) | Limited resident experts, dense kernels and KV pressure |
| OS/runtime | Linux server, CUDA; Strata installed | Favor reproducible headless operation, API serving and CUDA profiling |
| Storage | SSD; exact active model path and performance to verify | SSD should not become a decode-path dependency if the working set fits RAM |

Intel processor specification: https://www.intel.com/content/www/us/en/products/sku/212261/intel-xeon-e2378-processor-16m-cache-2-60-ghz/specifications.html

Do **not** assume that installed DIMMs operate at 3200 MT/s, that PCIe runs at the board's maximum generation/width, or that the model's expert set is entirely pinned. Measure them.

### Initial model

- Current baseline as reported: **Qwen3.8-Flash-Next**, an IQ3-class GGUF under Strata. Record the *exact* quantization suffix (e.g. IQ3_S versus IQ3_XXS), repository revision, split files, MTP sidecars, and checksums.
- The target is inference, not training or a generalized multi-model inference service.
- Alternative models (e.g. Qwen3.8-27B, Qwen3.6-35B-A3B, Qwen4-35B-A3B) are separate candidates. Do not claim an engine win when the underlying model changes.

## Primary workloads

1. **One interactive coding agent**: short turns, tool-call sequences, context reuse, intermittent bursts.
2. **Two concurrent coding agents**: latency fairness, throughput, long-context interference, independent KV and conversation state.
3. **Long prompts and iterative sessions**: source files, large accumulated context, cache reuse after tool outputs.
4. **Machine-to-machine API**: OpenAI-compatible calls and tool-call semantics; Anthropic-compatible API is useful but not essential to the compute core.
5. **Vision** is optional; preserve the existing path until there is measured reason to maintain a custom one.

Priority: useful agent throughput and low p95 response latency, not maximum peak decode on an isolated synthetic prompt.

## Constraints and non-goals

- Keep a stable, known-good upstream binary for immediate rollback.
- Avoid a dependency on hidden/private model formats or unreproducible conversion steps.
- Start with **one GPU and one model family**. Do not fund abstractions for multi-vendor GPUs or a large model catalog before they are needed.
- Correctness and tool-call reliability are mandatory. Performance gains cannot be bought with unmeasured loss of model quality.
- Avoid running CPU benchmarks on the server while other inference engines are active. Memory bandwidth is shared.
- The codebase should be maintainable by a small team and coding agents: small patches, measurable effects, parity tests.

## Capture ground truth on the machine

Run and save the outputs with the benchmark artifacts:

```bash
uname -a
lscpu
lscpu -e=CPU,CORE,SOCKET,NODE,ONLINE
cat /proc/meminfo
free -h
nvidia-smi --query-gpu=name,memory.total,driver_version,power.limit,pcie.link.gen.current,pcie.link.width.current --format=csv
nvidia-smi -q
lsblk -o NAME,SIZE,MODEL,TRAN,MOUNTPOINT
numactl --hardware  # if installed
```

Also capture: actual RAM clock/DIMM layout, PCIe link width under active load, CUDA version, CPU governor, cgroup CPU quota, pinned-memory limit, systemd resource limits, and idle CPU/RAM load. Check whether kernel mitigations, turbo and thermal throttling change repeatability.

The effective bandwidth and the **CPU/GPU overlap** matter more than the peak ISA label alone.

## Performance model

For a decode window, approximate the critical path as:

```text
T_window ~= max(T_gpu_layers + T_gpu_wait,
                T_cpu_experts + T_cpu_wait,
                T_transfer_and_staging) + T_sync_and_host
```

This is a **diagnostic sketch**, not an additive performance prediction. The tasks overlap and change by layer. Use GPU traces and per-stage CPU timings to establish what actually sets wall time.

A faster CPU expert kernel only helps if the CPU contribution is on the critical path. Similarly, increasing the resident expert count may reduce CPU work but steal VRAM from KV/cache/batching.

## Operator observations (not yet validated)

- Basalt may be somewhat faster than the installed Strata profile in initial local tests.
- capy-flash may handle **two concurrent requests** particularly well.
- More controlled local results are pending; no specific throughput numbers have been supplied for this server.

Record these as **hypotheses for reproduction**, not measured facts.
