# Qwen3.8-Flash-Next quantization alternatives: quality, speed and RAM

**Current priority (2026-12-06):** Defer extra pack downloads and cross-quantization selection until the **current two-model Basalt performance campaign** has tested supported engine controls. This document remains a candidate/reference list, not an immediate order to replace either retained model. See [26](26-two-model-basalt-optimization-campaign.md).

**Research snapshot:** 2026-12-06
**Target:** Basalt, one NVIDIA RTX 5060 Ti 16 GB, Xeon E-2378, 96 GB DDR4, Linux.
**Decision status:** no new quantization selected. **Measured** local outcomes are distinguished from **upstream-reported** fidelity and third-party benchmarks.

## Recommendation

Keep **ISTA-DASLab GSQ-RCO IQ3_S** as the control and current serving pack. Run the existing **Unsloth UD-IQ4_XS** on *actual coding-agent tasks* before downloading another large pack. If a quality gain justifies its speed cost, evaluate the **Mugearite IQ3_S–Q4 hybrid** next; then consider **NVIDIA NVFP4-DQ6_K** if its real RAM footprint is viable. Evaluate the **ISTA GSQ-RCO Coder** expert-pruned pack separately as a potentially faster model variant, not as a higher-quality quant of the identical architecture.

The Qwen4-35B-A3B evaluation remains the higher-priority **cross-model** question. This document addresses **alternatives within Qwen3.8-Flash-Next**.

## 1. Actual measurements on our server

**Basalt v0.6.2**, pre-driver-620 run, same RTX 5060 Ti. From [engine comparison](results/2026-12-05-engine-comparison.md):

| Pack | File on server | Routed expert weights in RAM | Decode, 10K essay | 120K cold TTFT | 4K cold TTFT | Status |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| ISTA GSQ-RCO IQ3_S | 87.64 GB | 46.8 GiB | **52.1 tok/s** | **58.5 s** | **4.5 s** | Current quality/speed reference |
| Unsloth UD-IQ3_XXS | 87.60 GB | 46.6 GiB | **58.0 tok/s** | **57.7 s** | **4.1 s** | +11.3% decode versus reference |
| Unsloth UD-IQ4_XS | 97.65 GB | 56.2 GiB | **39.0 tok/s** | **63.1 s** | **5.1 s** | -25.1% decode versus reference |

At constant decode speed, the model-only time for 1,000 emitted tokens would be about **19.2 / 17.2 / 25.6 s**, respectively. Real agent turns include TTFT, tool calls, reasoning and cached prompt processing; these illustrative times are **not full request times**.

The installed UD-IQ4_XS required a smaller conversation-cache budget (**12 GiB versus 16 GiB** for IQ3_S) on the measured host. This is an operational cost because parked 50–146K-token histories are common.

These values precede the combined driver-620/kernel/IOMMU upgrade; do not splice them into the later ~63 tok/s baseline and call the difference a pack effect. Re-benchmark all three on the same post-upgrade host state.

## 2. Published quality proxies are not agent success rates

Basalt's official Qwen3.8-Flash-Next model-card table compares its own packs against a BF16 reference using 100 chunks of WikiText-2, through the decode path with int8 KV. **Lower KLD** and **higher same-top-1 agreement** indicate closer probability distributions, not the fraction of code tasks solved:

| Published Basalt pack | KLD mean, lower is better | Top-1 agreement, higher is better | Routed experts | Total file |
| --- | ---: | ---: | ---: | ---: |
| Unsloth UD-IQ3_XXS | 0.1188 | 88.67% | 46.8 GiB | 81.6 GiB |
| Unsloth UD-IQ4_XS | 0.0818 | 90.52% | 56.2 GiB | 90.9 GiB |
| NVIDIA NVFP4-DQ6_K | 0.0624 | 91.65% | 63.3 GiB | 122.0 GiB |
| NVIDIA NVFP4-DQ8 | 0.0561 | 92.25% | 63.3 GiB | 123.3 GiB |
| Unsloth UD-Q4_K_XL | 0.0496 | 92.63% | 71.7 GiB | 106.7 GiB |
| Unsloth UD-Q5_K_XL | 0.0255 | 94.82% | 91.6 GiB | 150.5 GiB |

Source: https://huggingface.co/jesdga/Qwen3.8-Flash-Next-Basalt/blob/main/README.md

**Crucial limitation:** the first row is **Unsloth UD-IQ3_XXS**, **not** the currently deployed **ISTA IQ3_S**. Do not infer the KLD of ISTA IQ3_S or the quality gain of UD-IQ4_XS against it from this table. Different references, scoring corpora, arithmetic and quantizers also make published KLD values across model cards non-interchangeable.

ISTA's GSQ-RCO IQ3_S has a separately published LiveCodeBench v6 result near its BF16 reference. Those are publisher results, not proof of coding-agent parity on our tool protocol:
https://huggingface.co/ISTA-DASLab/Qwen3.8-Flash-Next-GSQ-RCO-GGUF

### Expected coding-agent quality impact

- **UD-IQ4_XS versus ISTA IQ3_S:** unknown. It has a better fidelity score than *Unsloth IQ3_XXS*, but may yield only a small or task-dependent practical improvement over ISTA's optimized IQ3_S. It may also lose on particular tasks due to quantizer-specific behavior.
- **UD-IQ3_XXS:** +11% measured decode on our server but no demonstrated agent-task quality parity; one older subjective run judged an XXS variant “slightly worse.”
- **Higher precision:** a lower KLD may reduce unstable decisions on demanding reasoning, code completion and tool arguments, but no defensible numeric increase in pass rate can yet be predicted.

**Decision metric:** correct, verified coding tasks per hour, with tool-call validity and warm TTFT as gates; do not select by top-1 alone.

## 3. Additional options, ranked

### A. Mugearite IQ3_S–Q4 hybrid — first follow-up if IQ4 quality matters

Model card: https://huggingface.co/Mugearite/Qwen3.8-Flash-Next-IQ3_S-Q4

**What it changes:** Starting from ISTA GSQ-RCO IQ3_S, the author replaces routed experts in selected layers with UD-Q4_K_XL or ISTA IQ3_XXS components, upgrades 36 Gated DeltaNet output projections to Q8_0, and keeps a Q8_0 n-gram table. Most original layers, tokenizer, drafter and vision projector remain unchanged.

- File: **111.4 GiB** (about **119.6 GB**). **This is not the host-RAM requirement**; the model card says the n-gram table can remain SSD-backed.
- Publisher's reported **36% lower KLD** than ISTA IQ3_S on its *own* comparison, and **184/198 versus 175/198** correct GPQA-Diamond answers in a one-sample run.
- Publisher's reported **7–12% slower decode** on its hardware. **Do not transpose** this percentage to our Xeon, DDR4 or pack scheduling.
- Experimental; distributed as a Basalt version-2 model file; card states Basalt 0.2.1+ compatibility. **Verify specific current build, memory behavior and unsupported mixed-format expert paths** before downloading.
- Versioned model-card SHA256 for the pack: **a1abf71cac0d199f314a851c965e4a56a9ade393ee4d3f8f694e5828445e7d0f**. Pin a Hugging Face revision as well.

**Why relevant:** layer-specific precision allocation is directly aligned with our hardware-specialization idea. However, KLD gain does not prove agent quality, and the larger n-gram table may add SSD/page-cache pressure. Validate long-context restore and free RAM under six parked sessions.

### B. NVIDIA NVFP4-DQ6_K — higher-published fidelity, potential different GPU kernels

Official Basalt model card and convert notes:
- https://huggingface.co/jesdga/Qwen3.8-Flash-Next-Basalt
- https://github.com/jesdga95/basalt/blob/main/docs/model-file/qwen38-flash-next.md

- **63.3 GiB routed expert weights**, plus dense/shared data, draft/KV and a large PLE table.
- The full model file is **122.0 GiB**; total file size is not equivalent to required physical RAM. Basalt supports SSD-backed expert/model components and a RAM safety floor, but the server must prove whether the expert set remains resident and whether any SSD misses degrade decode.
- The NVFP4 expert encoding can use Blackwell's specialized kernels in relevant paths. It does **not** imply faster decode on our CPU/RAM-limited one-GPU setup. Its observed efficiency on 5090+peer GPUs is not transferable.
- The **DQ8** variant preserves more dense precision than DQ6_K, at some reported decode cost on the publisher's hardware.

**Gate:** do not fetch a 122 GiB artifact until a dry-run estimate shows adequate free disk, actual resident-expert budget, **16 GiB parked-conversation cache** and OS/services margin. If it requires shrinking the conversation cache enough to damage the main workload, reject it for the default profile.

### C. Unsloth UD-Q4_K_XL — attractive fidelity, difficult RAM budget

The published pack has **71.7 GiB expert weights** and a **106.7 GiB model file**. With a 96 GB host already running OS/services, multiple cached conversations and pinned buffers, the entire expert set is unlikely to be resident.

It might still run with an SSD-backed fraction and a smaller cache, but model file size does not determine feasibility. Test only if budget modelling suggests a useful quality gain and the host never swaps critical hot expert pages.

### D. ISTA GSQ-RCO Coder — potentially large performance win, different model

Original research:
https://huggingface.co/ISTA-DASLab/Qwen3.8-Flash-Next-GSQ-RCO-Coder-GGUF

Basalt conversion:
https://huggingface.co/knoopx/Qwen3.8-Flash-Next-GSQ-RCO-Coder-Basalt

This **prunes 256 of 512 experts in each routed layer**, rather than merely changing weight bit depth.

- Source model **58.4 GB** total; Basalt pack **57.43 GiB** total. Basalt pack's routed experts **23.42 GiB**, versus **46.8 GiB** for deployed IQ3_S.
- A large n-gram table remains SSD-backed. The Basalt pack carries a **grafted drafter from the unpruned model**, and its default expert placement profile is **not trained on the pruned routing distribution**. Both are concrete risks to throughput and acceptance.
- Official ISTA coding benchmarks suggest the pruned model retains substantial coding ability; cross-task parity and hard reasoning are **not established** on this server.
- Test as **a changed model architecture**, separate from the quantization A/B. Check model geometry support, loaded drafter, cache profile, image/tool behavior and quality before a speed claim.

This might deliver more speed per GiB than increasing precision, but a code-specialized pruned model is not automatically better at general agent work.

### E. Gyro-L TQ3_0 — research / conditional experiment

Card: https://huggingface.co/virtueer/Qwen3.8-Flash-Next-Gyro-L-Basalt

- **103.9 GiB** file; **45.1 GiB experts** and a separate **50.7 GiB Q8_0 n-gram table**.
- On an *external* RTX 5060 Ti 16 GB / Ryzen 7500F / 62 GB RAM host, the author reported **49.6 versus 54.9 tok/s** (Gyro-L versus ISTA IQ3_S) and improved KLD on a small technical/code corpus.
- **Not a standard Basalt v0.6.2 drop-in.** The card requires a branch with trellis/APR/Hadamard support until that support is merged. Check latest upstream compatibility before considering it.

This is interesting evidence for hardware-specific quantization but **not** ahead of testing packs already on disk.

### F. Other formats

Unsloth IQ1_S/IQ1_M/IQ2_XS can reduce footprint and improve speed while decreasing model fidelity. Q5_K_XL/Q6_K_XL/Q8_0 can raise fidelity but their **routed expert sets alone** approach or exceed 96 GB host RAM. These are lower priority for the current single-GPU long-conversation workload.

## 4. Proposed test sequence

### Stage 0 — Freeze the comparison

1. Finish the Basalt upgrade gate and record the **same target engine version** across every pack tested. If a candidate requires a special fork, label it a different engine + pack and do not call the outcome a pure quantization comparison.
2. Record model source/revision, artifact SHA256, file format, expert weights and dense precision, exact drafter source/acceptance, KV format, GPU/CPU placement, host RAM headroom, model page/cache behavior, and loaded control vectors.
3. For the initial evaluation use identical declared-tool schemas, sampling and effort **where compatible**. Turn **control vectors off** unless identical validated behavior exists across packs; keep approximate routing flags off.
4. Confirm six parked conversations can coexist without frequent eviction or swap; maintain a stable baseline of **16 GiB conversation cache** where the candidate allows it. If it cannot, report the lost capacity as a result rather than hiding it by reducing the workload.

### Stage 1 — Existing IQ3_S versus IQ4_XS (zero new downloads)

Run 20–30 practical coding-agent tasks (C#/.NET, TypeScript, multi-file changes, tool-heavy and long-context tasks) with the exact same task snapshot and declared tools. Include **5–6 warm histories** and screenshot turns.

Measure: verified task success, total completion time, invalid tool calls, retry count, p50/p95 TTFT, accepted decode tokens/s, 120K cold time, parked-conversation restoration, memory, expert hit %, swap and SSD I/O.

Run at least 3 repetitions for failed, unstable or hard tasks. A difference of one success in a small suite is not a statistically proven quality gain.

**Decision rule:** pay the measured ~25% decode penalty for IQ4_XS only if there is clear, repeatable task-quality improvement. If not, retain ISTA IQ3_S.

### Stage 2 — One targeted hybrid (only if Stage 1 found quality headroom)

Test **Mugearite IQ3_S–Q4**, with exact card revision. Compare the full result (quality, time, RAM/VRAM, cache retention, SSD behavior) to both IQ3_S and IQ4_XS. If it wins quality per wall-clock cost, consider it the precision tier.

### Stage 3 — Higher-precision/alternative architecture (conditional)

- Test **NVFP4-DQ6_K** only after a memory and SSD working-set estimate. Try **DQ8** only if the DQ6_K fidelity gap matters.
- Test **ISTA GSQ-RCO Coder** as a separate lower-latency model with different expert geometry, not as a “higher-bit” pack.
- Defer **Gyro-L** until standard Basalt compatibility and a concrete test hypothesis justify a separate engine branch.
- **Qwen4-35B-A3B** remains independently prioritized under [its own evaluation plan](18-qwen4-evaluation-plan.md).

### Stage 4 — Create a decision record

Present **two Pareto frontiers** rather than one ranking:

1. **Quality versus total agent wall time:** solve rate, correct tasks/hour, tool-call errors.
2. **Serving feasibility:** host RAM, VRAM, cache retention, SSD reads, warm TTFT and two-client fairness.

A pack that runs a 20% more faithful token distribution but evicts every 120K conversation may be worse for this workload.

## 5. Experiment report format

Add `docs/results/YYYY-MM-DD-flash-next-quantization-ab.md` with:

| Case | Pack + SHA | Pass / trials | Median solved-task time | TTFT p95 | Accepted tok/s | Peak RAM / VRAM | Swap / SSD misses | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A | ISTA IQ3_S | | | | | | | baseline |
| B | UD-IQ4_XS | | | | | | | on disk |
| C | UD-IQ3_XXS | | | | | | | optional speed control |
| D | Mugearite IQ3_S-Q4 | | | | | | | if downloaded |
| E | NVFP4-DQ6_K | | | | | | | if RAM budget passes |
| F | GSQ-RCO Coder | | | | | | | separate model class |

Record failed/no-result runs. Preserve exact commands and sanitized fixtures.

## 6. Conclusions and uncertainties

- Our **measured** result is clear: UD-IQ4_XS sacrifices about one quarter of decode speed versus ISTA IQ3_S, but its *practical coding quality advantage is unmeasured*.
- There are credible intermediate alternatives, especially **Mugearite's layer-specific hybrid**. Its reported fidelity improvements are external and do not guarantee task success.
- **NVFP4** may be practical with an SSD-backed table despite a file above host RAM capacity, but **resident expert footprint and parked histories decide viability**.
- The claim “IQ4_XS is the only higher-quality model fitting 96 GB” is **too strong**: hybrid and SSD-backed alternatives exist, with unverified resource behavior.
- Preserve ISTA IQ3_S as the serving control until a better **correct-tasks/hour and reliability** outcome is demonstrated.

## Primary sources

1. Local results: [2026-12-05 engine comparison](results/2026-12-05-engine-comparison.md).
2. Local workload and negatives: [subcomponent knowledge base](15-subcomponent-knowledge-base.md).
3. Basalt packs/quantization: https://huggingface.co/jesdga/Qwen3.8-Flash-Next-Basalt/blob/main/README.md
4. Basalt precision methods: https://github.com/jesdga95/basalt/blob/main/docs/precision/qwen38-flash-next.md
5. ISTA GSQ-RCO models: https://huggingface.co/ISTA-DASLab/Qwen3.8-Flash-Next-GSQ-RCO-GGUF
6. Mugearite hybrid: https://huggingface.co/Mugearite/Qwen3.8-Flash-Next-IQ3_S-Q4
7. NVIDIA pack conversion: https://github.com/jesdga95/basalt/blob/main/docs/model-file/qwen38-flash-next.md
8. ISTA Coder: https://huggingface.co/ISTA-DASLab/Qwen3.8-Flash-Next-GSQ-RCO-Coder-GGUF
9. Coder Basalt artifact: https://huggingface.co/knoopx/Qwen3.8-Flash-Next-GSQ-RCO-Coder-Basalt
10. Gyro-L experimental trellis: https://huggingface.co/virtueer/Qwen3.8-Flash-Next-Gyro-L-Basalt
