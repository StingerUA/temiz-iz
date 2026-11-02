"""Local, CPU-only object suggestions from a single image.

This is a development building block, not a server or a cleanup verifier.
It never uploads photos, makes moderation decisions, or awards points.
"""
from __future__ import annotations

import argparse
import io
import json
import math
from pathlib import Path
import sys
import warnings

import numpy as np
from PIL import Image, ImageOps

import probe

# IDs from the COCO label map. These objects may or may not be litter.
LABELS = {44: "bottle", 46: "wine glass", 47: "cup", 48: "fork", 49: "knife", 50: "spoon", 51: "bowl"}
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 12_000_000
MAX_DETECTIONS = 30
THRESHOLD = 0.35


def prepare_image(data: bytes) -> np.ndarray:
    if not data or len(data) > MAX_IMAGE_BYTES:
        raise ValueError("invalid_image_size")
    with warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        with Image.open(io.BytesIO(data)) as source:
            if source.format not in ("JPEG", "PNG", "WEBP"):
                raise ValueError("unsupported_image_format")
            width, height = source.size
            if width < 1 or height < 1 or width * height > MAX_IMAGE_PIXELS:
                raise ValueError("invalid_image_dimensions")
            image = ImageOps.exif_transpose(source).convert("RGB").resize((300, 300))
            return np.asarray(image, dtype=np.uint8)[None, :, :, :]


def detect_bytes(session, data: bytes) -> dict:
    inputs, outputs = session.get_inputs(), session.get_outputs()
    if len(inputs) != 1 or inputs[0].type != "tensor(uint8)":
        raise ValueError("unexpected_model_input")
    names = {output.name.removesuffix(":0"): output.name for output in outputs}
    required = ("num_detections", "detection_boxes", "detection_scores", "detection_classes")
    if not set(required).issubset(names):
        raise ValueError("unexpected_model_output")
    tensors = session.run([names[name] for name in required], {inputs[0].name: prepare_image(data)})
    if len(tensors) != 4:
        raise ValueError("incomplete_model_output")
    count, boxes, scores, classes = (np.asarray(x) for x in tensors)
    if count.size != 1 or boxes.ndim != 3 or boxes.shape[0] != 1 or boxes.shape[2] != 4 \
       or scores.ndim != 2 or scores.shape[0] != 1 or classes.ndim != 2 or classes.shape[0] != 1:
        raise ValueError("invalid_output_shape")
    raw_count = float(count.reshape(-1)[0])
    if not math.isfinite(raw_count) or raw_count < 0:
        raise ValueError("invalid_detection_count")
    limit = min(int(raw_count), boxes.shape[1], scores.shape[1], classes.shape[1])
    suggestions = []
    for index in range(limit):
        score, class_id = float(scores[0, index]), float(classes[0, index])
        coordinates = [float(value) for value in boxes[0, index]]
        if not math.isfinite(score) or not math.isfinite(class_id) or not all(math.isfinite(v) for v in coordinates):
            continue
        if not 0 <= score <= 1 or score < THRESHOLD or not class_id.is_integer() or int(class_id) not in LABELS:
            continue
        ymin, xmin, ymax, xmax = [min(1.0, max(0.0, value)) for value in coordinates]
        if ymin >= ymax or xmin >= xmax:
            continue
        suggestions.append({"object": LABELS[int(class_id)], "score": round(score, 3),
                            "box_yxyx": [round(v, 3) for v in (ymin, xmin, ymax, xmax)]})
    suggestions.sort(key=lambda item: item["score"], reverse=True)
    return {"status": "complete", "model": "ssd_mobilenet_v1_12", "device": "cpu",
            "suggestions": suggestions[:MAX_DETECTIONS], "human_review_required": True}


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate local object suggestions from one photo using the CPU.")
    parser.add_argument("photo", type=Path, help="A local JPEG, PNG or WebP image")
    args = parser.parse_args()
    try:
        import onnxruntime as ort
        ort.disable_telemetry_events()
        with args.photo.open("rb") as source:
            data = source.read(MAX_IMAGE_BYTES + 1)
        session = ort.InferenceSession(str(probe.get_model()), providers=["CPUExecutionProvider"])
        report = detect_bytes(session, data)
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0
    except Exception as exc:
        # Error messages and paths may contain private data.
        print(json.dumps({"status": "failed", "error_type": type(exc).__name__}, indent=2), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
