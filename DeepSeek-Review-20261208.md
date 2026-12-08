# Outside review — 2026-12-08

An outside read of this repo (current files plus the `archive/2026-12-08-pre-cleanup` branch) after
the Dec 8 consolidation. **No new measurements were performed.** Everything below is either a
recorded number from this repo or an arithmetic *estimate* derived from those numbers; estimates are
labelled and should be treated as falsifiable hypotheses, not findings. Purpose: challenge where the
effort is going, not to restate the evidence.

---

## 1. Where the time actually goes

Two derivations change the priority order.

### Qwen4 is already at its hardware wall

| Input | Value | Source |
| --- | --- | --- |
| Active parameters | ~3 B | model profile |
| Storage | NVFP4, ~4.5 bits incl. scales | pack |
| Bytes read per token (estimate) | ~1.7 GB | 3 B × 4.5/8 |
| VRAM bandwidth | ~448 GB/s | RTX 5060 Ti vendor spec, not measured here |
| Implied decode wall | ~260 tok/s | derived |
| Measured decode | 272–285 tok/s (short 4K, 65K warm, 120K warm) | `results/` |

Qwen4 sits at, or marginally above, the nominal bandwidth bound. There is no decode headroom left in
Qwen4 on this card except *fewer bytes per active parameter* (lower bit-width, smaller model) or *more
work per weight read* (batching — already demonstrated: 1.93× aggregate at four active). Further Qwen4
decode tuning is spent effort.

### Flash-Next is several times off its own wall, and the wall is the host

| Input | Value | Source |
| --- | --- | --- |
| Plain decode | ~50 tok/s → 20 ms/token | recorded across v0.6.2/v0.7.0/main |
| Routed expert weights | 46.8 GiB IQ3_S | pack |
| Expert size | ~2.0 MB (46.8 GiB / 24,576) | derived |
| Resident expert slots | ~4,200–4,900 of 24,576 = 17–20 % | recorded |
| Expert hit rate | 72–81 % warm | recorded |
| Measured host expert rate | ~88 µs/expert ≈ 23 GB/s effective | Strata auto-probe, recorded |
| Bytes/token if VRAM-only at 200 tok/s | ~2.2 GB | derived |

If all of a token's routed weights were VRAM-resident, ~2.2 GB at 448 GB/s is ~5 ms → ~200 tok/s. The
measured token costs ~20 ms. The ~15 ms residual, with a 72–81 % hit rate, corresponds to a miss path
running at ~30 GB/s effective — essentially DDR4 speed.

**Estimate: 75–80 % of every Flash-Next token is host-side expert work (DRAM traffic and/or CPU
expert compute), not GPU kernels, not verify width.**

That single term explains the rest of the recorded behaviour consistently:

- Decode tracks expert hit rate, not power or clocks ("48 tok/s @ 74 % → 60+ @ 80 %+"; GPU at 92/180 W).
- Drafting gains shrink from ~+20 % at 10K to ≤+10 % at 65K: each extra verify row adds host expert
  work, so accepted drafts buy less.
- Four-way Flash-Next falls to width-one windows and ~45–59 aggregate tok/s.
- The 1.1–1.8 s floor on a 338-token fresh read: a prefill chunk pays the *union* of its experts as a
  fixed cost. CPU share 0.6 helps, but the union cost remains.

**Consequence:** the real prize is not +7 %. Getting Flash-Next from 50 to 75–90 tok/s and the small-read
floor from ~1.4 s to ~0.8 s is +50–100 %, and every route to it is "fewer host bytes per token". Against
that, the last month's work — a 7 % spec-path regression, pack screening inside ±6 % run spread,
context-capacity demonstrations at unusable latencies, an upgrade deferred on a −0.9 % decode
difference, and repeated candidate lists — addresses the small slice.

---

## 2. Method opinions

1. **There is no north-star number.** Nine fixtures, none declared primary, so any change helps one and
   hurts another and the verdict is usually "inconclusive". Declare one decision metric: *median seconds
   to a verified answer on a fixed ~6-turn agent transcript at 65K history, default sampling, plus p95.*
   Everything else becomes a diagnostic, not a gate.
2. **The noise floor is above the effects being decided on.** Six samples inside ±6 % spread cannot
   resolve 2 %. Several decisions were made or deferred on exactly those differences (main −0.9 %;
   spec 4 "flat" at 65K). A 300-token paired generation costs ~5 s; 20 alternating pairs inside one
   process yields a paired interval in ten minutes. Otherwise adopt an explicit rule: no decision below a
   5 % effect size, measured paired.
3. **The instrumentation exists but never appears as numbers.** `--decode-timing` is referenced
   repeatedly; nowhere in the repo is there a per-token cost breakdown (GPU busy/idle ms, CPU expert ms,
   PCIe ms, verify ms, draft ms) for a real 65K turn. That artifact alone would replace half the open
   hypotheses and is the best value per minute on the board.

---

## 3. Recommended order

### Free or nearly free (days, no new code)

- **Promote the solo-graph TTFT fix.** Qwen4 warm TTFT measured 150–160 ms on v0.7.0 versus 20–40 ms on
  tested main at `max-running 4`; promotion was declined because decode was −0.9 %, inside noise. That is
  the wrong trade. 125 ms per resumed turn is 10–25 % of a *short* mechanical turn, and mechanical turns
  dominate agent loops — worth more end-to-end than 7 % of long decodes. Confirm the mechanism cheaply:
  v0.7.0 with `max-running 1`, one active request, warm TTFT. Either way the win is available.
- **Production telemetry sweep, no GPU.** Two weeks of `/metrics`: fresh tokens, reuse %, emitted tokens,
  TTFT, decode ms, per-turn total, and how often the router swaps models. Current priorities derive from
  an Oct–Nov workload snapshot that has not been re-checked.
- **Profile one model load.** 85–90 s for Flash-Next against 44 s for Qwen4, for a 46.8 GiB pack, looks
  I/O- or transform-bound rather than bandwidth-bound, and is likely parallelisable. A mid-session swap is
  plausibly the worst latency in the entire system and does not appear in any tok/s work.

### Cheap calibration (hours each)

- **`pcie-frac` / miss split on Basalt.** Strata's five-point sweep had a 10 % spread between values, and
  the knowledge base explicitly notes Basalt's fraction "is not directly transferable" while Basalt
  probes and defaults to 0.55 — the worst value in Strata's recorded sweep. Estimate: with the GPU idle
  ~60 % of a 20 ms token, ~12 ms of copying at 7.7 GB/s covers ~92 MB of a ~480 MB miss set, so the
  optimum should sit near 0.2–0.35. First check that v0.7.0 exposes the knob at all.
- **`max-running 1` versus `4` for Qwen4 with one active request** (decode and TTFT). If four slots cost
  anything in the single-active case, the current default is wrong for a workload of 5–6 *parked*
  conversations.
- **Confirm whether verify windows are grouped expert-major.** If each batch row pays full host cost per
  expert instead of sharing one fetch per expert across rows, that explains flat spec gains at 65K and
  the c=4 collapse, and the grouping fix would be worth more than any draft-policy patch.

### The one real bet: halve the expert bytes

The pruned GSQ-RCO Coder pack (46.8 → 23.42 GiB routed, still 10 experts/token) is the only identified
change that improves every axis at once:

- ~double expert residency in the same VRAM budget;
- half the DRAM traffic per miss;
- half the per-chunk prefill union cost, so the ~1.4 s small-read floor drops;
- ~20 GiB less RSS, relieving page-cache pressure between two packs totalling ~81 GB on a 96 GB host.

The arithmetic above implies +30–60 % decode and roughly −40 % small-read TTFT. Cost: ~57 GiB download,
one warm coding repair with an executable check, a fresh-read curve and one 65K decode. Reject on a failed
task, not on tok/s. The half-measure — keeping IQ3_S and improving expert *selection* — has already failed
twice (learned profiles) and cannot beat a 2× byte reduction.

---

## 4. What to stop

- **Speculative-depth hunting.** Production already uses spec 4; 65K was flat and 120K was confounded by
  output length. The headroom in this policy is small relative to the host-traffic term.
- **Context-capacity demonstrations.** 487K at 71.7 s TTFT is a capability fact, not a usable profile.
  Recorded and closed.
- **Engine build variants.** `-march=native`, LTO and fast-math were already shown not to be the gap.
- **Pack screening below the noise floor**, and **new candidate lists without a measurement behind them.**
  If IDEAS.md grows again before a single item on it is tested, that is the signal.

---

## 5. Structural questions worth an argument

- **Which model gets the turn may be a larger lever than any engine change.** Flash-Next costs ~4× on
  decode, 2–4× on cold prefill and ~2× on warm TTFT; the supporting evidence is a visual score of 131
  versus ~125 at high effort. On end-to-end time including retries that trade may be negative. The Dec 6
  scope explicitly excludes model selection and routing; re-open it as *"make Qwen4 the default and
  require Flash-Next to earn its turns"* — a 2–4× policy lever rather than a 7 % engine one.
- **The unused resource is the mostly-idle GPU during Flash-Next decode.** One route-aware idea, unmeasured:
  the MTP draft path already produces the hidden states needed to compute router logits cheaply, so the
  draft chain's expert top-k could be staged into the VRAM cache while the GPU verifies the current
  window. That converts idle GPU time into hidden miss latency, which matches the shape of the
  bottleneck. Only worth pursuing after the byte-reduction bet is settled.
- **A small fully-resident model for mechanical work** (tool-call formatting, edit plumbing, history
  compaction) is attractive on paper and blocked by VRAM co-residency on this card. It belongs on the
  ideas shelf, not the test queue.

---

## 6. Predictions offered for falsification

Stated so they can be refuted cheaply rather than believed:

1. `--decode-timing` on a 65K warm Flash-Next turn attributes ≥60 % of token wall time to CPU/PCIe expert
   wait, with GPU busy below 40 %.
2. A calibrated miss split in the 0.2–0.35 range beats the 0.55 default by ≥5 % decode on that fixture.
3. The 23.42 GiB pruned pack yields ≥30 % decode and ≥30 % lower 338/938-token TTFT, or it fails a
   verified task and is rejected on quality.
4. Qwen4 at `max-running 1` on v0.7.0 removes most of the 125 ms warm-TTFT gap seen at `max-running 4`.
5. Flash-Next load time is dominated by non-overlapped pack parse/transform, not raw disk throughput, and
   can be materially reduced without touching steady-state decode.

---

## Provenance

Derived from `SYSTEM.md`, `KNOWLEDGE.md`, `IDEAS.md`, `results/*`, and archived documents
`docs/15-subcomponent-knowledge-base.md`, `docs/26-two-model-basalt-optimization-campaign.md`,
`docs/31-basalt-code-gain-candidates-2026-12-08.md` and `docs/research-2026-12-08.md` on
`archive/2026-12-08-pre-cleanup`. All bandwidth and byte-per-token figures are estimates from vendor
specification and recorded pack sizes, not local measurements. No production, pack or engine state was
touched.
