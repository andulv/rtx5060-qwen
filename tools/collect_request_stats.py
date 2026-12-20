#!/usr/bin/env python3
"""Bounded, sanitized Basalt expert-cache data collector.

This intentionally does not record prompt text, tokens, completions, tool arguments,
source files, or API credentials. It uses the authenticated local metrics endpoint.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import shutil
import socket
import stat
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

DEFAULT_BASE = "http://127.0.0.1:9931"
DEFAULT_MODEL = "qwen3.8-flash-next-iq3_s"
ROOT = Path(__file__).resolve().parent
KEY_FILE = Path("/etc/basalt/key")
PACK = Path("/srv/basalt/models/Qwen3.8-FN-ISTA-IQ3_S.basalt")
BINARY = Path("/srv/basalt/current/bin/basalt")
CONFIG = Path("/srv/basalt/basalt_config.json")
ENGINE_LOG = Path("/home/herder/.cache/basalt/a1369f5beb132f6b/engine.log")
SHIPPED_PROFILE = Path("/srv/basalt/current/data/profiles/qwen4exp-48x512.prof")
LEARNED_PROFILE = Path("/srv/basalt/profiles/flash-next-learned.prof")
PACK_SHA256_PREFIX = "35c70816114e87d8796ee1c42f0b06705de9f430d9ab1badcc37198d6b106ec0"


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for b in iter(lambda: f.read(8 << 20), b""):
            h.update(b)
    return h.hexdigest()


def get_json(path: str) -> dict:
    key = KEY_FILE.read_text().strip()
    req = urllib.request.Request(DEFAULT_BASE + path, headers={"Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.load(r)


def run(*args: str) -> str:
    return subprocess.check_output(args, text=True, stderr=subprocess.STDOUT).strip()


def model_geometry() -> tuple[dict, list[dict]]:
    sys.path.insert(0, "/srv/basalt/current")
    from tools.model_file import ModelFile  # type: ignore

    model = ModelFile(str(PACK))
    meta = json.loads(model.read("meta"))
    layout = model.read("experts.layout").decode()
    layers = []
    for line in layout.splitlines():
        if not line or line.startswith("#"):
            continue
        layer, gu_type, d_type, offset, blob_bytes = map(int, line.split())
        layers.append({"layer": layer, "gu_type": gu_type, "d_type": d_type,
                       "offset": offset, "blob_bytes": blob_bytes})
    geom = {
        "name": meta.get("name"), "pack_format": meta.get("format"),
        "pack_version": meta.get("version"),
        "layers": meta["gguf_kv"].get("qwen4exp.block_count"),
        "experts_per_layer": meta["gguf_kv"].get("qwen4exp.expert_count"),
        "top_k": meta["gguf_kv"].get("qwen4exp.expert_used_count"),
        "context_length": meta["gguf_kv"].get("qwen4exp.context_length"),
        "expert_blob_bytes": sorted({x["blob_bytes"] for x in layers}),
        "expert_section_bytes": sum(x["blob_bytes"] * 512 for x in layers),
    }
    return geom, layers


def request_rows(metrics: dict) -> list[dict]:
    wanted = ("id", "path", "slot", "time", "duration_s", "finish", "prompt_tokens",
              "reused", "output_tokens", "prompt_ms", "decode_tok_s", "hit_rate",
              "pcie_share", "ssd_share", "drafts_offered", "drafts_accepted", "ttft_s",
              "draft_len")
    return [{k: r.get(k) for k in wanted} for r in metrics.get("requests", [])]


def append_requests(path: Path, metrics: dict) -> int:
    rows = request_rows(metrics)
    current = {}
    if path.exists():
        with path.open(newline="") as f:
            for row in csv.DictReader(f):
                current[row["id"]] = row
    for row in rows:
        current[row["id"]] = row
    if not rows:
        return 0
    fields = list(rows[0])
    tmp = path.with_suffix(".tmp")
    with tmp.open("w", newline="") as f:
        w = csv.DictWriter(f, fields)
        w.writeheader()
        w.writerows(sorted(current.values(), key=lambda r: float(r.get("time") or 0)))
    tmp.replace(path)
    return len(rows)


def sanitize_snapshot(metrics: dict, now: float) -> dict:
    keys = ("engine", "live", "requests", "best", "experts_map", "gaps", "totals",
            "conversation", "hardware", "hardware_static", "history")
    out = {"schema": 1, "captured_at": now, "kind": "aggregate_snapshot", "model": DEFAULT_MODEL}
    out.update({k: metrics.get(k) for k in keys})
    # These are aggregate, non-content fields. Keep the UI's sampled expert map explicitly
    # marked as sampled; it is not an ordered route trace.
    return out


def write_manifest(metrics: dict) -> None:
    geom, layers = model_geometry()
    router = int(run("systemctl", "show", "basalt-qwen38.service", "-p", "MainPID", "--value"))
    children = run("pgrep", "-P", str(router)).splitlines()
    if not children:
        raise RuntimeError("Basalt router has no engine child")
    ppid = int(children[0])
    (ROOT / "geometry.json").write_text(json.dumps({"geometry": geom, "layers": layers}, indent=2) + "\n")
    manifest = {
        "schema_version": 1,
        "collected_at": time.time(), "hostname": socket.gethostname(),
        "engine": {
            "binary": str(BINARY), "binary_sha256": sha256(BINARY),
            "version": metrics.get("engine", {}).get("version"),
            "commit": metrics.get("engine", {}).get("commit"),
            "effective": metrics.get("engine", {}),
        },
        "pack": {
            "path": str(PACK), "bytes": PACK.stat().st_size,
            "sha256": PACK_SHA256_PREFIX,
            "sha256_provenance": "existing converter-verified record; full 87.6 GB file not rehashed",
            **geom,
        },
        "profiles": {
            "shipped_path": str(SHIPPED_PROFILE), "shipped_sha256": sha256(SHIPPED_PROFILE),
            "shipped_loaded": True, "learned_save_active": LEARNED_PROFILE.exists(),
            "learned_path": str(LEARNED_PROFILE),
            "note": ("A learned file is present" if LEARNED_PROFILE.exists() else
                     "Production config does not set expert-profile-save; no learned profile has been collected"),
        },
        "cpu": {"lscpu": run("lscpu", "-J"),
                "process_affinity": run("taskset", "-pc", str(ppid))},
        "hardware": metrics.get("hardware_static", {}),
        "limitations": [
            "Aggregate sampled telemetry is not a time-ordered route trace.",
            "experts_map covers 640 sampled experts, not all 24,576 pair identities per window.",
            "Initial slot-to-expert placement is not fully exposed by the current metrics endpoint.",
            "Admission/eviction event order and pending-move completion are not exposed.",
            "requests.csv contains metadata only; no prompt or completion content.",
        ],
    }
    (ROOT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


def startup_excerpt() -> None:
    if not ENGINE_LOG.exists():
        return
    lines = ENGINE_LOG.read_text(errors="replace").splitlines()
    start = 0
    for i, line in enumerate(lines):
        if "basalt: system:" in line:
            start = i
    keep = []
    patterns = re.compile(r"(system:|gpus:|VRAM reserve|PCIe probe|adaptive tier|largest blob|profile |slots:|draft layer|expert cache|R4 hit|pool workers|RAM floor|FileExpertSource:|resident RAM mode|experts live|session is up|batch windows|prompt chunks|RAM copy|load: total)", re.I)
    for line in lines[start:]:
        if patterns.search(line):
            keep.append(line)
        if "experts live in VRAM" in line:
            break
    (ROOT / "startup.txt").write_text("\n".join(keep) + "\n")


def setup() -> None:
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(ROOT, stat.S_IRWXU)
    (ROOT / "profiles").mkdir(mode=0o700, exist_ok=True)
    shutil.copy2(SHIPPED_PROFILE, ROOT / "profiles" / "qwen4exp-48x512.shipped.prof")
    if LEARNED_PROFILE.exists():
        stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime(LEARNED_PROFILE.stat().st_mtime))
        dst = ROOT / "profiles" / f"flash-next-learned.{stamp}.prof"
        if not dst.exists():
            shutil.copy2(LEARNED_PROFILE, dst)
    metrics = get_json(f"/metrics?model={DEFAULT_MODEL}")
    write_manifest(metrics)
    append_requests(ROOT / "requests.csv", metrics)
    startup_excerpt()


def capture(interval: float, duration: float) -> None:
    setup()
    out = ROOT / "aggregate-samples.jsonl"
    deadline = time.monotonic() + duration
    n = 0
    with out.open("a") as f:
        while True:
            now = time.time()
            try:
                m = get_json(f"/metrics?model={DEFAULT_MODEL}")
                f.write(json.dumps(sanitize_snapshot(m, now), separators=(",", ":")) + "\n")
                f.flush()
                append_requests(ROOT / "requests.csv", m)
                n += 1
                print(f"sample {n} at {now:.3f}: requests={len(m.get('requests', []))}", flush=True)
            except Exception as e:
                print(f"sample failed: {type(e).__name__}: {e}", file=sys.stderr, flush=True)
            if time.monotonic() >= deadline:
                break
            time.sleep(max(0.0, interval))
    metrics = get_json(f"/metrics?model={DEFAULT_MODEL}")
    write_manifest(metrics)


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--interval", type=float, default=1.0, help="seconds between metrics snapshots")
    p.add_argument("--duration", type=float, default=0.0, help="capture duration; 0 performs one setup snapshot")
    a = p.parse_args()
    if a.duration > 0:
        capture(a.interval, a.duration)
    else:
        setup()
        metrics = get_json(f"/metrics?model={DEFAULT_MODEL}")
        with (ROOT / "aggregate-samples.jsonl").open("a") as f:
            f.write(json.dumps(sanitize_snapshot(metrics, time.time()), separators=(",", ":")) + "\n")
        print("wrote sanitized initial bundle to", ROOT)


if __name__ == "__main__":
    main()
