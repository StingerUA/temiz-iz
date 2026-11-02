import importlib.util
import hashlib
import io
import json
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest import mock

import numpy as np

PROBE_PATH = Path(__file__).resolve().parents[1] / "tools" / "pc-ai" / "probe.py"
spec = importlib.util.spec_from_file_location("temiz_pc_probe", PROBE_PATH)
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)


class FakeOptions:
    pass


class FakeTensor:
    def __init__(self, name, dtype=None):
        self.name, self.type = name, dtype


class FakeSession:
    def __init__(self, path, sess_options, providers):
        self.profile = Path(sess_options.profile_file_prefix + ".json")
        self.provider = providers[0]
        assert not sess_options.enable_mem_pattern
        assert sess_options.execution_mode == "sequential"

    def get_inputs(self):
        return [FakeTensor("inputs", "tensor(uint8)")]

    def get_outputs(self):
        # Metadata captured from the pinned file, not just its model card.
        return [FakeTensor(name) for name in ["detection_boxes", "detection_classes", "detection_scores", "num_detections"]]

    def run(self, names, inputs):
        image = inputs["inputs"]
        assert image.shape == (1, 300, 300, 3) and image.dtype == np.uint8
        return [np.array([0])] * 4

    def end_profiling(self):
        self.profile.write_text(json.dumps([{"cat": "Node", "args": {"provider": self.provider}}]), encoding="utf-8")
        return str(self.profile)


class FakeOrt:
    SessionOptions = FakeOptions
    InferenceSession = FakeSession
    ExecutionMode = type("ExecutionMode", (), {"ORT_SEQUENTIAL": "sequential"})


class ProbeTest(unittest.TestCase):
    def test_download_verifies_hash_and_reuses_verified_file(self):
        data = b"synthetic model bytes"
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(probe, "MODEL_SHA256", hashlib.sha256(data).hexdigest()), mock.patch.object(probe.urllib.request, "urlopen", return_value=io.BytesIO(data)) as request:
            target = Path(folder) / "model.onnx"
            self.assertEqual(probe.get_model(target), target)
            self.assertEqual(target.read_bytes(), data)
            self.assertEqual(probe.get_model(target), target)
            self.assertEqual(request.call_count, 1)
            self.assertEqual([x.name for x in Path(folder).iterdir()], ["model.onnx"])

    def test_bad_download_is_removed_and_existing_file_is_not_replaced(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(probe.urllib.request, "urlopen", return_value=io.BytesIO(b"bad")):
            target = Path(folder) / "model.onnx"
            with self.assertRaisesRegex(ValueError, "checksum"):
                probe.get_model(target)
            self.assertEqual(list(Path(folder).iterdir()), [])
            target.write_bytes(b"user file")
            with self.assertRaisesRegex(ValueError, "checksum"):
                probe.get_model(target)
            self.assertEqual(target.read_bytes(), b"user file")

    def test_gpu_claim_requires_profiled_gpu_node(self):
        gpu = probe.run_probe(FakeOrt, np, Path("fake.onnx"), "DmlExecutionProvider")
        cpu = probe.run_probe(FakeOrt, np, Path("fake.onnx"), "CPUExecutionProvider")
        self.assertTrue(gpu["directml_execution_confirmed"])
        self.assertFalse(cpu["directml_execution_confirmed"])
        self.assertGreaterEqual(gpu["median_ms"], 0)
        self.assertEqual(probe.providers_from_trace([{"cat":"Node", "args":{}}, "bad"]), {})

    def test_model_zoo_output_names_and_suffix_variant_are_supported(self):
        class SuffixSession(FakeSession):
            def get_outputs(self):
                return [FakeTensor(x.name + ":0") for x in super().get_outputs()]

        class SuffixOrt(FakeOrt):
            InferenceSession = SuffixSession

        for ort in (FakeOrt, SuffixOrt):
            with self.subTest(ort=ort):
                result = probe.run_probe(ort, np, Path("fake.onnx"), "CPUExecutionProvider")
                self.assertEqual(result["status"], "ok")
                self.assertGreaterEqual(result["median_ms"], 0)

    def test_validation_failure_closes_active_profiler(self):
        closed = []

        class BadInputSession(FakeSession):
            def get_inputs(self):
                return [FakeTensor("inputs", "tensor(float)")]

            def end_profiling(self):
                closed.append(True)
                return super().end_profiling()

        class BadInputOrt(FakeOrt):
            InferenceSession = BadInputSession

        result = probe.run_probe(BadInputOrt, np, Path("fake.onnx"), "CPUExecutionProvider")
        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["stage"], "model_inputs_outputs")
        self.assertEqual(closed, [True])
        self.assertNotIn("cleanup_warning", result)

    def test_cleanup_permission_error_preserves_successful_inference(self):
        with tempfile.TemporaryDirectory() as folder:
            class LockedTemporaryDirectory:
                name = folder

                def cleanup(self):
                    raise PermissionError(13, "private filename")

            with mock.patch.object(probe.tempfile, "TemporaryDirectory", return_value=LockedTemporaryDirectory()):
                result = probe.run_probe(FakeOrt, np, Path("fake.onnx"), "DmlExecutionProvider")
        self.assertEqual(result["status"], "ok")
        self.assertTrue(result["directml_execution_confirmed"])
        self.assertEqual(result["cleanup_warning"], {
            "stage": "temporary_cleanup", "error_type": "PermissionError", "errno": 13
        })
        self.assertNotIn("private filename", json.dumps(result))

    def test_reports_failure_stage_without_private_paths(self):
        class FailingOrt(FakeOrt):
            @staticmethod
            def InferenceSession(*args, **kwargs):
                raise PermissionError(13, "private filename")

        result = probe.run_probe(FailingOrt, np, Path("private.onnx"), "DmlExecutionProvider")
        self.assertEqual(result, {"status": "failed", "stage": "session_create", "error_type": "PermissionError", "errno": 13})
        self.assertNotIn("private", json.dumps(result))

    def test_profiling_failure_preserves_timings_but_does_not_claim_gpu(self):
        class ProfileFailure(FakeSession):
            def end_profiling(self):
                raise PermissionError(13, "private filename")

        class FailingOrt(FakeOrt):
            InferenceSession = ProfileFailure

        result = probe.run_probe(FailingOrt, np, Path("fake.onnx"), "DmlExecutionProvider")
        self.assertEqual(result["status"], "partial")
        self.assertGreaterEqual(result["median_ms"], 0)
        self.assertIsNone(result["directml_execution_confirmed"])
        self.assertEqual(result["profiling_error"]["stage"], "end_profiling")
        self.assertNotIn("private filename", json.dumps(result))

    def test_main_reports_failed_if_both_inference_attempts_fail(self):
        ort = types.SimpleNamespace(
            __version__="test", disable_telemetry_events=lambda: None,
            get_available_providers=lambda: ["DmlExecutionProvider", "CPUExecutionProvider"],
        )
        with mock.patch.dict(sys.modules, {"onnxruntime": ort}), \
             mock.patch.object(probe.platform, "system", return_value="Windows"), \
             mock.patch.object(probe, "get_model", return_value=Path("fake.onnx")), \
             mock.patch.object(probe, "run_probe", return_value={"status": "failed"}), \
             mock.patch("sys.stdout", new_callable=io.StringIO) as output:
            exit_code = probe.main()
        self.assertEqual(exit_code, 1)
        self.assertEqual(json.loads(output.getvalue())["status"], "failed")

    def test_report_status_handles_partial_result(self):
        self.assertEqual(probe.report_status({"gpu_directml": {"status": "failed"}, "cpu": {"status": "ok"}}), "partial")
        self.assertEqual(probe.report_status({"gpu_directml": {"status": "partial"}, "cpu": {"status": "failed"}}), "partial")
        self.assertEqual(probe.report_status({"gpu_directml": {"status": "ok"}, "cpu": {"status": "ok"}}), "completed")


if __name__ == "__main__":
    unittest.main()
