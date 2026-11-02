import importlib.util
import hashlib
import io
import json
from pathlib import Path
import tempfile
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
        return [FakeTensor("image_tensor:0", "tensor(uint8)")]

    def get_outputs(self):
        return [FakeTensor(name) for name in ["num_detections:0", "detection_boxes:0", "detection_scores:0", "detection_classes:0"]]

    def run(self, names, inputs):
        image = inputs["image_tensor:0"]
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


if __name__ == "__main__":
    unittest.main()
