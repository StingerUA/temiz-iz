import importlib.util
import io
from pathlib import Path
import sys
import types
import unittest

import numpy as np
from PIL import Image

DIRECTORY = Path(__file__).resolve().parents[1] / "tools" / "pc-ai"
sys.path.insert(0, str(DIRECTORY))
spec = importlib.util.spec_from_file_location("temiz_local_detect", DIRECTORY / "detect.py")
detect = importlib.util.module_from_spec(spec)
spec.loader.exec_module(detect)


def image_bytes(format="PNG"):
    buf = io.BytesIO()
    Image.new("RGB", (20, 10), "white").save(buf, format=format)
    return buf.getvalue()


class FakeSession:
    def get_inputs(self):
        return [types.SimpleNamespace(name="inputs", type="tensor(uint8)")]

    def get_outputs(self):
        return [types.SimpleNamespace(name=name) for name in
                ("detection_boxes", "detection_classes", "detection_scores", "num_detections")]

    def run(self, names, feed):
        assert names == ["num_detections", "detection_boxes", "detection_scores", "detection_classes"]
        assert feed["inputs"].shape == (1, 300, 300, 3) and feed["inputs"].dtype == np.uint8
        return [np.array([3]),
                np.array([[[.1, .2, .8, .9], [.1, .1, .5, .5], [.4, .4, .4, .6]]]),
                np.array([[.9, .99, .8]]), np.array([[44, 1, 47]])]


class DetectTest(unittest.TestCase):
    def test_returns_only_object_suggestions_and_requires_human_review(self):
        result = detect.detect_bytes(FakeSession(), image_bytes())
        self.assertEqual(result["suggestions"], [{"object": "bottle", "score": .9, "box_yxyx": [.1, .2, .8, .9]}])
        self.assertTrue(result["human_review_required"])
        self.assertNotIn("points", result)

    def test_rejects_invalid_images(self):
        with self.assertRaises(ValueError):
            detect.prepare_image(b"")
        with self.assertRaises(ValueError):
            detect.prepare_image(image_bytes("BMP"))
        with self.assertRaises(ValueError):
            detect.prepare_image(b"x" * (detect.MAX_IMAGE_BYTES + 1))

    def test_accepts_common_twelve_megapixel_phone_photo(self):
        photo = io.BytesIO()
        Image.new('RGB', (4032, 3024), 'white').save(photo, format='JPEG')
        self.assertEqual(detect.prepare_image(photo.getvalue()).shape, (1, 300, 300, 3))

    def test_fails_closed_if_model_output_is_incomplete(self):
        class Incomplete(FakeSession):
            def get_outputs(self):
                return super().get_outputs()[:1]

        with self.assertRaises(ValueError):
            detect.detect_bytes(Incomplete(), image_bytes())


if __name__ == "__main__":
    unittest.main()
