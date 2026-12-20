#!/usr/bin/env python3
"""Real-server probe for a Basalt endpoint (OpenAI-compatible chat completions, streaming).

Per model it runs, on the actual serving path: a short chat, a forced tool call, a JSON-schema
answer, an image read (a generated shipping label), a long cold read with three canaries, and a
warm resume of that long conversation. It reports time to the first answer token, generated tokens
per second and a pass/fail check. No private data is sent; the long prompt is synthetic filler.

    python3 realpath_probe.py --label before --models qwen4-35b-a3b-nvfp4 inkling-2-mini \
        [--long-tokens 48000] [--base http://127.0.0.1:9931] [--key-file /etc/basalt/key] \
        [--out runs.jsonl] [--image label.png] [--skip image,long,resume]
"""
import argparse, base64, io, json, os, random, re, sys, time, urllib.request

FILLER = [
    "The maintenance crew rescheduled the inspection of the north line to Thursday afternoon.",
    "Quarterly revenue grew by {n} percent while operating costs stayed within the planned budget.",
    "The warehouse in {city} reported {n} pallets waiting for customs clearance before the weekend.",
    "Engineers replaced the coolant pump on unit {n} after a routine vibration check showed drift.",
    "The onboarding guide now includes a section on access badges, parking and the help desk.",
    "Auditors reviewed {n} invoices and found three that lacked a purchase order reference.",
    "The library extended its opening hours, and late returns are now fined {n} cents a day.",
    "A firmware update for the door controllers will roll out to {city} in two staged waves.",
    "The catering team expects {n} guests at the Thursday all-hands, up from last month.",
    "Train {n} to {city} departs from platform six and stops at four intermediate stations.",
    "The budget committee asked for a one-page summary of the {city} office lease before Friday.",
    "Field technicians logged {n} service calls last week, mostly about network drops.",
]
CITIES = ["Oslo", "Tromso", "Bergen", "Trondheim", "Stavanger", "Bodo", "Alesund"]
CODES = ["MAPLE-4417", "COMET-8256", "ORBIT-1390"]


def filler_words(n_words, seed=7):
    rng = random.Random(seed)
    out, count = [], 0
    while count < n_words:
        t = FILLER[rng.randrange(len(FILLER))].format(n=rng.randrange(2, 900), city=rng.choice(CITIES))
        out.append(t); count += len(t.split())
    return out


    out = []
def long_messages(n_tokens):
    sents = filler_words(int(n_tokens * 0.74))
    n = len(sents)
    def with_canary(i, k):
        return f"{sents[i]} The {('first', 'second', 'third')[k]} access code is {CODES[k]}."
    parts = []
    for i, s in enumerate(sents):
        k = {int(n * 0.10): 0, int(n * 0.50): 1, int(n * 0.90): 2}.get(i)
        parts.append(with_canary(i, k) if k is not None else s)
    doc = " ".join(parts)
    q = ('Without using tools, reply with compact JSON {"first": "...", "second": "...", "third": "..."} '
         'containing the three access codes that appear in the document above.')
    return [{"role": "user", "content": doc + "\n\n" + q}], doc


def png_data_url(path):
    return "data:image/png;base64," + base64.b64encode(open(path, "rb").read()).decode()


SCHEMA_INVOICE = {"type": "object", "strict": True, "properties": {
    "invoice_id": {"type": "integer"}, "customer": {"type": "string"},
    "lines": {"type": "array", "items": {"type": "object", "strict": True, "properties": {
        "sku": {"type": "string"}, "qty": {"type": "integer"}, "price": {"type": "number"}},
        "required": ["sku", "qty", "price"]}}, "total": {"type": "number"}},
    "required": ["invoice_id", "customer", "lines", "total"]}
SCHEMA_CODES = {"type": "object", "strict": True, "properties": {k: {"type": "string"} for k in ("first", "second", "third")},
                "required": ["first", "second", "third"]}
TOOL = {"type": "function", "function": {"name": "get_weather", "description": "Current weather for a city",
        "parameters": {"type": "object", "properties": {"city": {"type": "string"}}, "required": ["city"]}}}


class Client:
    def __init__(self, base, key):
        self.base, self.headers = base.rstrip("/"), {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}

    def chat(self, payload, timeout=900):
        payload = dict(payload, stream=True, stream_options={"include_usage": True})
        req = urllib.request.Request(self.base + "/v1/chat/completions", json.dumps(payload).encode(), self.headers)
        t0 = time.perf_counter(); t_first = t_answer = None
        text, calls, usage, finish, model = "", {}, None, None, None
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                for raw in r:
                    line = raw.decode("utf-8", "replace").strip()
                    if not line.startswith("data:"): continue
                    data = line[5:].strip()
                    if data == "[DONE]": break
                    try: ev = json.loads(data)
                    except json.JSONDecodeError: continue
                    if ev.get("usage"): usage = ev["usage"]
                    if ev.get("model"): model = ev["model"]
                    for ch in ev.get("choices") or []:
                        if ch.get("finish_reason"): finish = ch["finish_reason"]
                        d = ch.get("delta") or {}
                        if d.get("content"):
                            t_first = t_first or time.perf_counter(); t_answer = t_answer or time.perf_counter()
                            text += d["content"]
                        if d.get("tool_calls"):
                            t_first = t_first or time.perf_counter(); t_answer = t_answer or time.perf_counter()
                            for c in d["tool_calls"]:
                                slot = calls.setdefault(c.get("index", 0), {"name": "", "arguments": ""})
                                fn = c.get("function") or {}
                                slot["name"] += fn.get("name") or ""; slot["arguments"] += fn.get("arguments") or ""
                        if (d.get("reasoning") or d.get("reasoning_content")) and t_first is None:
                            t_first = time.perf_counter()
        except urllib.error.HTTPError as e:
            return {"error": f"HTTP {e.code}: {e.read(300).decode('utf-8', 'replace')}"}
        except Exception as e:  # timeout, reset
            return {"error": f"{type(e).__name__}: {e}"}
        t_end = time.perf_counter()
        comp = (usage or {}).get("completion_tokens")
        gen_s = (t_end - t_first) if t_first else 0.0
        return {"ttft_first": (t_first - t0) if t_first else None, "ttft_answer": (t_answer - t0) if t_answer else None,
                "total_s": t_end - t0, "gen_tps": (comp / gen_s) if (comp and gen_s > 0) else None,
                "prompt_tokens": (usage or {}).get("prompt_tokens"), "completion_tokens": comp,
                "text": text, "tool_calls": [calls[i] for i in sorted(calls)], "finish": finish, "model": model}


def parse_json(s):
    m = re.search(r"\{.*\}", s or "", re.S)
    return json.loads(m.group(0)) if m else None


def run_model(cli, alias, long_tokens, image_url, skip):
    rows = []
    def rec(test, r, check, note=""):
        rows.append({"model": alias, "test": test, **{k: v for k, v in r.items() if k not in ("text", "tool_calls")},
                     "check": check, "note": note[:160]})
    if "chat" not in skip:
        r = cli.chat({"model": alias, "max_tokens": 800, "temperature": 0.6, "messages": [{"role": "user", "content":
            "In exactly three sentences, explain how a B-tree differs from an LSM tree."}]})
        rec("chat", r, "error" if r.get("error") else ("ok" if len(r.get("text", "")) > 80 else "short/empty"))
    if "tool" not in skip:
        r = cli.chat({"model": alias, "max_tokens": 800, "temperature": 0, "tools": [TOOL], "tool_choice": "required", "messages": [
            {"role": "user", "content": "What is the weather in Oslo right now? Use the tool."}]})
        ok = any(c["name"] == "get_weather" and "oslo" in c["arguments"].lower() for c in r.get("tool_calls", []))
        rec("tool", r, "error" if r.get("error") else ("ok" if ok else "wrong/missing call"))
    if "json" not in skip:
        r = cli.chat({"model": alias, "max_tokens": 800, "temperature": 0, "response_format": {"type": "json_schema", "json_schema": {"name": "invoice", "strict": True, "schema": SCHEMA_INVOICE}}, "messages": [
            {"role": "user", "content": "Return a small invoice with exactly three lines as JSON."}]})
        try:
            j = parse_json(r.get("text", "")); ok = bool(j) and len(j["lines"]) == 3 and isinstance(j["invoice_id"], int)
        except Exception: ok = False
        rec("json", r, "error" if r.get("error") else ("ok" if ok else "invalid"))
    if "long" not in skip:
        msgs, _ = long_messages(long_tokens)
        r = cli.chat({"model": alias, "max_tokens": 800, "temperature": 0, "response_format": {"type": "json_schema", "json_schema": {"name": "codes", "strict": True, "schema": SCHEMA_CODES}}, "messages": msgs})
        ok = all(c in (r.get("text") or "") for c in CODES)
        rec("long_cold", r, "error" if r.get("error") else ("ok" if ok else "codes missing"))
        if "resume" not in skip and not r.get("error"):
            msgs2 = msgs + [{"role": "assistant", "content": r.get("text", "")}, {"role": "user", "content":
                'Reply with compact JSON {"upper": ["...", "...", "..."]} listing the same three codes in uppercase.'}]
            r2 = cli.chat({"model": alias, "max_tokens": 400, "temperature": 0, "messages": msgs2})
            ok = all(c.upper() in (r2.get("text") or "").upper() for c in CODES)
            rec("long_resume", r2, "error" if r2.get("error") else ("ok" if ok else "codes missing"))
    if "image" not in skip and image_url:
        r = cli.chat({"model": alias, "max_tokens": 800, "temperature": 0, "messages": [{"role": "user", "content": [
            {"type": "text", "text": 'Read the image. Reply with compact JSON {"order": <integer>, "courier": "<string>"}.'},
            {"type": "image_url", "image_url": {"url": image_url}}]}]})
        ok = "48213" in (r.get("text") or "") and "dhl" in (r.get("text") or "").lower()
        rec("image", r, "error" if r.get("error") else ("ok" if ok else "wrong/missing"))
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:9931"); ap.add_argument("--key-file", default="/etc/basalt/key")
    ap.add_argument("--models", nargs="+", required=True); ap.add_argument("--label", required=True)
    ap.add_argument("--long-tokens", type=int, default=48000); ap.add_argument("--image", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "label.png"))
    ap.add_argument("--skip", default=""); ap.add_argument("--out", default=None)
    a = ap.parse_args()
    key = open(a.key_file).read().strip(); cli = Client(a.base, key)
    image_url = png_data_url(a.image) if os.path.exists(a.image) else None
    skip = set(filter(None, a.skip.split(",")))
    all_rows = []
    for m in a.models:
        t0 = time.perf_counter(); rows = run_model(cli, m, a.long_tokens, image_url, skip)
        for r in rows: r["label"] = a.label; r["ts"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        all_rows += rows; print(f"# {m}: {len(rows)} requests in {time.perf_counter()-t0:.0f} s", file=sys.stderr)
    if a.out:
        with open(a.out, "a") as f:
            for r in all_rows: f.write(json.dumps(r) + "\n")
    f = lambda v, w=6, d=2: (f"{v:{w}.{d}f}" if isinstance(v, (int, float)) else f"{'-':>{w}}")
    print(f"{'label':8s} {'model':24s} {'test':11s} {'ttft_ans':>8s} {'gen tok/s':>9s} {'prompt':>7s} {'compl':>5s} {'total_s':>7s}  check")
    for r in all_rows:
        print(f"{r['label']:8s} {r['model'][:24]:24s} {r['test']:11s} {f(r.get('ttft_answer'),8)} {f(r.get('gen_tps'),9,1)} {f(r.get('prompt_tokens'),7,0)} {f(r.get('completion_tokens'),5,0)} {f(r.get('total_s'),7,1)}  {r['check']}{(' | '+r['note']) if r.get('note') and r['check'] in ('error','wrong/missing','invalid','codes missing','short/empty') else ''}")


if __name__ == "__main__":
    main()
