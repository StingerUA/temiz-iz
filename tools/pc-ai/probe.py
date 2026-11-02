"""Offline inference benchmark for the owner's Windows PC; no photos are uploaded.

The first run downloads a pinned, checksummed test model. This program does not
connect to Temiz İz, Google Drive, or Supabase and does not award any points.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import platform
import statistics
import tempfile
import time
import urllib.request

MODEL_SHA256 = "b8fba5e404077d4048d27fcd1667e85e27e192eb9bf51e696c46a3acd7d21058"
MODEL_URL = (
    "https://huggingface.co/onnxmodelzoo/ssd_mobilenet_v1_12/resolve/"
    "019281f3fcb151a90e491f3b2f0273f9f31bd6be/ssd_mobilenet_v1_12.onnx"
)
MAX_MODEL_BYTES = 35 * 1024 * 1024
MODEL_PATH = Path(__file__).resolve().parent / "models" / "ssd_mobilenet_v1_12.onnx"


def file_hash(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def get_model(path: Path = MODEL_PATH) -> Path:
    if path.exists():
        if not path.is_file() or file_hash(path) != MODEL_SHA256:
            raise ValueError("existing_model_checksum_mismatch")
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_name = None
    try:
        request = urllib.request.Request(MODEL_URL, headers={"User-Agent": "TemizIz-compatibility-probe/1.0"})
        with urllib.request.urlopen(request, timeout=60) as response, tempfile.NamedTemporaryFile(
            mode="wb", dir=path.parent, prefix=".download-", delete=False
        ) as tmp:
            tmp_name = tmp.name
            size = 0
            while chunk := response.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_MODEL_BYTES:
                    raise ValueError("model_download_too_large")
                tmp.write(chunk)
        if not size or file_hash(Path(tmp_name)) != MODEL_SHA256:
            raise ValueError("downloaded_model_checksum_mismatch")
        # The name is controlled by this utility, and only created if absent.
        if path.exists():
            raise FileExistsError("model_already_exists")
        os.replace(tmp_name, path)
        tmp_name = None
        return path
    finally:
        if tmp_name:
            Path(tmp_name).unlink(missing_ok=True)


def providers_from_trace(events: object) -> dict[str, int]:
    counts: dict[str, int] = {}
    if not isinstance(events, list):
        return counts
    for event in events:
        if not isinstance(event, dict) or event.get("cat") != "Node":
            continue
        args = event.get("args")
        provider = args.get("provider") if isinstance(args, dict) else None
        if isinstance(provider, str) and provider.endswith("ExecutionProvider"):
            counts[provider] = counts.get(provider, 0) + 1
    return counts


def run_probe(ort, np, model: Path, provider: str) -> dict:
    # One session and one inference at a time, as required by DirectML.
    with tempfile.TemporaryDirectory(prefix="temiz-ai-probe-") as tmp:
        options = ort.SessionOptions()
        options.enable_mem_pattern = False
        options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        options.enable_profiling = True
        options.profile_file_prefix = str(Path(tmp) / "profile")
        providers = [provider] if provider == "CPUExecutionProvider" else [provider, "CPUExecutionProvider"]
        session = ort.InferenceSession(str(model), sess_options=options, providers=providers)
        inputs = session.get_inputs()
        if len(inputs) != 1 or inputs[0].type != "tensor(uint8)":
            raise ValueError("unexpected_model_input")
        expected = {"num_detections:0", "detection_boxes:0", "detection_scores:0", "detection_classes:0"}
        names = [x.name for x in session.get_outputs()]
        if not expected.issubset(names):
            raise ValueError("unexpected_model_output")
        # This is a synthetic image made in memory, not a user's photo.
        image = np.zeros((1, 300, 300, 3), dtype=np.uint8)
        session.run(None, {inputs[0].name: image})  # warm-up
        timings = []
        for _ in range(3):
            start = time.perf_counter()
            result = session.run(None, {inputs[0].name: image})
            timings.append((time.perf_counter() - start) * 1000)
            if len(result) != len(names):
                raise ValueError("incomplete_model_output")
        trace = Path(session.end_profiling())
        counts = providers_from_trace(json.loads(trace.read_text(encoding="utf-8")))
        return {
            "status": "ok",
            "median_ms": round(statistics.median(timings), 1),
            "profiled_nodes": counts,
            "directml_execution_confirmed": counts.get("DmlExecutionProvider", 0) > 0,
        }


def main() -> int:
    report = {"purpose": "Temiz Iz hardware compatibility test", "os": platform.system(), "os_release": platform.release()}
    if platform.system() != "Windows":
        report.update(status="wrong_os", note="Run in native Windows, not in WSL.")
        print(json.dumps(report, indent=2))
        return 1
    try:
        import numpy as np
        import onnxruntime as ort
        ort.disable_telemetry_events()
        report.update(python=platform.python_version(), onnxruntime=ort.__version__)
        available = ort.get_available_providers()
        report["available_providers"] = available
        model = get_model()
        for name, provider in [("gpu_directml", "DmlExecutionProvider"), ("cpu", "CPUExecutionProvider")]:
            if provider not in available:
                report[name] = {"status": "provider_unavailable"}
                continue
            try:
                report[name] = run_probe(ort, np, model, provider)
            except Exception as exc:
                # Do not print file paths, photos, credentials, or local trace data.
                report[name] = {"status": "failed", "error_type": type(exc).__name__}
        report["status"] = "completed"
    except Exception as exc:
        report.update(status="failed", error_type=type(exc).__name__)
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0 if report["status"] == "completed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
