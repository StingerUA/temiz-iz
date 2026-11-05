"""Experimental local-only litter suggestions; never approves reports or awards points.

Model: NSTiwari/TFJS-TFLite-Object-Detection, MIT license. Image bytes stay local.
"""
from __future__ import annotations

import hashlib
import io
import json
import math
import os
from pathlib import Path
import tempfile
import urllib.request
import warnings

import numpy as np
from PIL import Image, ImageOps

MODEL_URL = ('https://raw.githubusercontent.com/NSTiwari/TFJS-TFLite-Object-Detection/'
             'bdcd4fa2440ff5e680fbf9a6136fb9dc6176e361/Static%20Detection/model/waste.tflite')
MODEL_SHA256 = 'f3cfdcef96154b77eccfe3a71181f77f2599dd34d91bbda83702b55d1ee81869'
MODEL_PATH = Path(__file__).resolve().parent / 'models' / 'waste.tflite'
MAX_MODEL_BYTES = 8 * 1024 * 1024
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 24_000_000
# A pilot threshold, not calibrated or suitable for automatic moderation.
THRESHOLD = 0.20
LABELS = {0:'open litter', 1:'overflowing bin', 2:'plastic', 3:'biodegradable waste', 4:'medical waste'}


def file_hash(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def get_model(path: Path = MODEL_PATH) -> Path:
    if path.exists():
        if not path.is_file() or file_hash(path) != MODEL_SHA256:
            raise ValueError('existing_model_checksum_mismatch')
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_name = None
    try:
        request = urllib.request.Request(MODEL_URL, headers={'User-Agent':'TemizIz-litter-test/1.0'})
        with urllib.request.urlopen(request, timeout=60) as response, tempfile.NamedTemporaryFile(mode='wb', dir=path.parent, prefix='.litter-download-', delete=False) as tmp:
            tmp_name = tmp.name
            size = 0
            while chunk := response.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_MODEL_BYTES:
                    raise ValueError('model_download_too_large')
                tmp.write(chunk)
        if not size or file_hash(Path(tmp_name)) != MODEL_SHA256:
            raise ValueError('downloaded_model_checksum_mismatch')
        if path.exists():
            raise FileExistsError('model_already_exists')
        os.replace(tmp_name, path)
        tmp_name = None
        return path
    finally:
        if tmp_name:
            Path(tmp_name).unlink(missing_ok=True)


def prepare_image(data: bytes) -> np.ndarray:
    if not data or len(data) > MAX_IMAGE_BYTES:
        raise ValueError('invalid_image_size')
    with warnings.catch_warnings():
        warnings.simplefilter('error', Image.DecompressionBombWarning)
        with Image.open(io.BytesIO(data)) as source:
            if source.format not in ('JPEG', 'PNG', 'WEBP'):
                raise ValueError('unsupported_image_format')
            width, height = source.size
            if width < 1 or height < 1 or width * height > MAX_IMAGE_PIXELS:
                raise ValueError('invalid_image_dimensions')
            image = ImageOps.exif_transpose(source).convert('RGB').resize((448,448), Image.Resampling.BILINEAR)
            return np.asarray(image, dtype=np.uint8)[None,...]


def detect_bytes(interpreter, data: bytes) -> dict:
    inputs, outputs = interpreter.get_input_details(), interpreter.get_output_details()
    if len(inputs) != 1 or tuple(inputs[0]['shape']) != (1,448,448,3) or inputs[0]['dtype'] != np.uint8 or len(outputs) != 4:
        raise ValueError('unexpected_model_io')
    interpreter.set_tensor(inputs[0]['index'], prepare_image(data))
    interpreter.invoke()
    boxes, classes, scores, count = (np.asarray(interpreter.get_tensor(item['index'])) for item in outputs)
    if boxes.shape != (1,25,4) or classes.shape != (1,25) or scores.shape != (1,25) or count.size != 1:
        raise ValueError('invalid_output_shape')
    raw_count = float(count.reshape(-1)[0])
    if not math.isfinite(raw_count) or raw_count < 0:
        raise ValueError('invalid_detection_count')
    suggestions=[]
    for i in range(min(int(raw_count),25)):
        score, class_id = float(scores[0,i]), float(classes[0,i])
        values = [float(x) for x in boxes[0,i]]
        if not math.isfinite(score) or not math.isfinite(class_id) or not all(math.isfinite(x) for x in values):
            continue
        if score < THRESHOLD or score > 1 or not class_id.is_integer() or int(class_id) not in LABELS:
            continue
        ymin,xmin,ymax,xmax = [min(1.0,max(0.0,x)) for x in values]
        if ymin >= ymax or xmin >= xmax:
            continue
        suggestions.append({'object':LABELS[int(class_id)], 'score':round(score,3),
                            'box_yxyx':[round(x,3) for x in (ymin,xmin,ymax,xmax)]})
    suggestions.sort(key=lambda x:x['score'],reverse=True)
    return {'status':'complete','model':'waste-tflite-experimental','device':'cpu',
            'suggestions':suggestions,'human_review_required':True}
