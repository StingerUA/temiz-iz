"""Offline inference benchmark for the owner's Windows PC; no photos are uploaded.

The first run downloads a pinned, checksummed test model. This program does not
connect to Temiz İz, Google Drive, or Supabase and does not award any points.
"""
from __future__ import annotations

import gc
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


def safe_error(exc: Exception, stage: str) -> dict:
    # Exception messages may contain local user names or file paths.
    result = {"stage": stage, "error_type": type(exc).__name__}
    for name in ("errno", "winerror"):
        value = getattr(exc, name, None)
        if isinstance(value, int):
            result[name] = value
    return result


def run_probe(ort, np, model: Path, provider: str) -> dict:
    # One session and one inference at a time, as required by DirectML.
    temporary = None
    session = None
    timings = []
    outcome = None
    profiling_end_attempted = False
    stage = "temporary_directory"
    try:
        temporary = tempfile.TemporaryDirectory(prefix="temiz-ai-probe-")
        stage = "session_options"
        options = ort.SessionOptions()
        options.enable_mem_pattern = False
        options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        options.enable_profiling = True
        options.profile_file_prefix = str(Path(temporary.name) / "profile")
        providers = [provider] if provider == "CPUExecutionProvider" else [provider, "CPUExecutionProvider"]
        stage = "session_create"
        session = ort.InferenceSession(str(model), sess_options=options, providers=providers)
        stage = "model_inputs_outputs"
        inputs = session.get_inputs()
        if len(inputs) != 1 or inputs[0].type != "tensor(uint8)":
            raise ValueError("unexpected_model_input")
        expected = {"num_detections", "detection_boxes", "detection_scores", "detection_classes"}
        names = [x.name for x in session.get_outputs()]
        # The pinned Model Zoo file uses bare names; some exports include :0.
        if not expected.issubset({name.removesuffix(":0") for name in names}):
            raise ValueError("unexpected_model_output")
        # This is a synthetic image made in memory, not a user's photo.
        stage = "prepare_image"
        image = np.zeros((1, 300, 300, 3), dtype=np.uint8)
        stage = "warmup"
        session.run(None, {inputs[0].name: image})  # warm-up
        stage = "inference"
        for _ in range(3):
            start = time.perf_counter()
            result = session.run(None, {inputs[0].name: image})
            timings.append((time.perf_counter() - start) * 1000)
            if len(result) != len(names):
                raise ValueError("incomplete_model_output")
        stage = "end_profiling"
        profiling_end_attempted = True
        trace = Path(session.end_profiling())
        # On Windows ONNX Runtime may retain the profiling file until the
        # session is released. Close it before reading and deleting the trace.
        session = None
        gc.collect()
        stage = "read_profile"
        counts = providers_from_trace(json.loads(trace.read_text(encoding="utf-8")))
        outcome = {
            "status": "ok",
            "median_ms": round(statistics.median(timings), 1),
            "profiled_nodes": counts,
            "directml_execution_confirmed": counts.get("DmlExecutionProvider", 0) > 0,
        }
    except Exception as exc:
        if len(timings) == 3 and stage in ("end_profiling", "read_profile"):
            # Preserve real timing results if only profiling fails. Without the
            # profile, no claim can be made that DirectML ran the operations.
            outcome = {
                "status": "partial",
                "median_ms": round(statistics.median(timings), 1),
                "directml_execution_confirmed": None,
                "profiling_error": safe_error(exc, stage),
            }
        else:
            outcome = {"status": "failed", **safe_error(exc, stage)}
    finally:
        # If validation or inference fails early, close the profiler too.
        # Otherwise it can hold the trace file open during cleanup on Windows.
        if session is not None and not profiling_end_attempted:
            try:
                session.end_profiling()
            except Exception as exc:
                outcome["profiling_close_warning"] = safe_error(exc, "end_profiling_after_failure")
        session = None
        gc.collect()
        if temporary is not None:
            try:
                temporary.cleanup()
            except Exception as exc:
                # A cleanup problem must not turn a successful inference into
                # a failed one; report it separately without revealing paths.
                outcome["cleanup_warning"] = safe_error(exc, "temporary_cleanup")
    return outcome


def report_status(report: dict) -> str:
    statuses = [report[name]["status"] for name in ("gpu_directml", "cpu")]
    if all(status == "ok" for status in statuses):
        return "completed"
    if any(status in ("ok", "partial") for status in statuses):
        return "partial"
    return "failed"


def main() -> int:
    report = {"purpose": "Temiz Iz hardware compatibility test", "os": platform.system(), "os_release": platform.release()}
    if platform.system() != "Windows":
        report.update(status="wrong_os", note="Run in native Windows, not in WSL.")
        print(json.dumps(report, indent=2))
        return 1
    stage = "dependencies"
    try:
        import numpy as np
        import onnxruntime as ort
        ort.disable_telemetry_events()
        report.update(python=platform.python_version(), onnxruntime=ort.__version__)
        available = ort.get_available_providers()
        report["available_providers"] = available
        stage = "model_download_or_verification"
        model = get_model()
        for name, provider in [("gpu_directml", "DmlExecutionProvider"), ("cpu", "CPUExecutionProvider")]:
            if provider not in available:
                report[name] = {"status": "provider_unavailable"}
                continue
            try:
                report[name] = run_probe(ort, np, model, provider)
            except Exception as exc:
                # Do not print file paths, photos, credentials, or local trace data.
                report[name] = {"status": "failed", **safe_error(exc, "unexpected")}
        report["status"] = report_status(report)
    except Exception as exc:
        report.update(status="failed", **safe_error(exc, stage))
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0 if report["status"] in ("completed", "partial") else 1


if __name__ == "__main__":
    raise SystemExit(main())
