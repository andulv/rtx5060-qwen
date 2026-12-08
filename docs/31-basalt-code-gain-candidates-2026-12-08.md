# Basalt code-gain candidates after latest-main validation

**Status:** planned follow-up from `03e897d4` unmodified-main results. Preserve that build and its evidence before changing code.

## Confirmed correction to the prior handoff

The #1248 solo-graph admission work is **already present in upstream main** tested by the quick validation. The relevant change is `8945de9c` (`Always try the first solo graph set with --kv-resident`) and `qfn_solo.cpp` cites #1248. It is therefore not an unmerged patch to reimplement.

The validation saw the intended first-access effect in Qwen4's one-active-request path at `max-running=4`: warm TTFT fell from about 150–160 ms on v0.7.0 to about 20–40 ms on `main`, while decode changed by only about -0.9%. Test it again if `--kv-resident` is introduced, but do not duplicate the upstream patch.

## Evidence that a code path still matters

- Flash-Next plain decode is essentially unchanged: v0.6.2, v0.7.0 and main are about 49–51 tok/s without drafts.
- v0.7.0 spec 4 was 56.58 tok/s versus v0.6.2 60.86; main was 56.78 in the matched repeat.
- v0.7.0 spec 8 was 53.27 versus v0.6.2 61.24; main was 54.15.
- Main improved draft acceptance and chose slightly narrower windows but did not recover the historical throughput.
- At four active Flash-Next requests, the final path ran one-token verification windows and lost speculative depth. Main's upstream fixes do not establish a recovery for this case.

## Candidate order

### 1. Cost-aware MTP rule: test existing diagnostic first (P0, no patch)

Basalt main already contains diagnostic controls for solo MTP windows:

- `--exp mtp_rule=1`
- optional `mtp_skip=1`
- optional `mtp_top1=1`

This path prices draft chain/window choices from expected kept tokens and measured cost. It changes draft and window policy, not the target sampling distribution.

Test on the existing Flash-Next 10K fixture and one 65K warm continuation:

1. control: spec 4, no rule;
2. `--exp mtp_rule=1`;
3. `--exp 'mtp_rule=1,mtp_skip=1'`;
4. repeat the best two in ABBA.

Record emitted tokens, accepted tok/s, accepted/offered, mean T, draft and verify timing, task wall time and no-draft rounds. Reject if the result wins prose only, causes tool/long-history loss, or has unstable convergence. This is cheaper and lower risk than editing the policy.

### 2. Fixed verify-window policy experiment (P0, small isolated patch)

The code currently adapts Flash-Next's solo/batch verify width from observed acceptance confidence. Main reduced mean spec-4 width from about 2.60 to 2.40 while acceptance improved, but throughput did not. A local historical Strata experiment found a fixed window could beat timing-adaptive choice on noisy CPU/PCIe workloads.

Make one diagnostic engine flag in a branch; do not make it a production default. For sampled requests preserve the exact sampler and target distribution. The flag selects a fixed requested window from the existing supported cap, while accepted-prefix commit behavior remains unchanged.

Test fixed widths 2, 3 and 4 against the current adaptive rule at spec 4 and spec 8. Use:

- the 10K/1K fixture;
- code and forced-tool fixtures;
- 65K and 120K warm histories;
- `--draft-log`, `--decode-timing` and repeated ABBA runs.

Acceptance: repeatable >=5% relevant decode gain or >=3% task-wall gain, unchanged functional gates and no added p95 instability. Prefer a fixed width only if it also simplifies or removes noisy adaptation state.

### 3. Diagnose c=4 width-one verification before patching (P1)

For Flash-Next, four simultaneous 10K or 65K requests reached only about 59 or 45 aggregate tok/s. The diagnostic trace showed final `W 1` windows and no or sparse drafts.

Do not first force a larger speculative window. Add diagnostics around these decisions:

- batch group size and row count;
- whether `batch_spec` is active;
- per-slot MTP store availability and draft-ring room;
- zero-doorbell / host-planned state;
- solo-entry refusal reason;
- draft eligibility after the previous slot's keep count;
- CPU expert plan and PCIe wait.

Then replay 2-, 3- and 4-client traces. Patch only the demonstrated refusal. Possible outcomes include insufficient draft K/V, graph-room eviction, or a scheduler choice to run batch windows of one; each requires a different fix.

### 4. Solo-graph memory policy for single active Qwen4 slot (P1, likely no patch)

The #1248 condition is already in `qfn_solo.cpp` and should have fixed the old max-running>1 one-active-slot path. The measured warm TTFT improvement confirms an observable effect. If a future config with `--kv-resident` still falls back to batch-one windows, use the first-set behavior as a narrow reference and instrument `graph_room`, `solo_set_count` and actual VRAM. Do not weaken reserve protection to chase latency.

### 5. Profiling-only short-prefill cost-model patch (P2)

The Flash-Next transition near 2–2.4K is real, but supported CPU share 0.6 already wins below the cliff. Before editing the hybrid cost model, verify a remaining weighted TTFT gap on actual 65K/120K follow-ups. A patch without a repeated common-turn gain is low value and risks decode or expert-cache behavior.

## Patch protocol

For every candidate branch:

1. Branch from the exact pinned `main`, with the unmodified candidate preserved.
2. Keep the patch behind one diagnostic flag; no production change.
3. Run parity/CPU tests relevant to the touched files.
4. Run the same ABBA fixture and save raw draft logs and status JSON.
5. Run one 65K warm and forced-tool gate.
6. If it passes speed and correctness, test 120K and one real Pi task.
7. Commit only the test report; do not merge a performance patch without repeatable evidence and upstream-suitable architecture.

## Evidence order

1. Existing `--exp mtp_rule` matrix.
2. Fixed-window patch if the rule does not explain the v0.6.2 gap.
3. c=4 diagnostics, but no scheduler patch until the exact cause is named.
4. Short-prefill cost model only if common-turn data still shows an actionable gap.
