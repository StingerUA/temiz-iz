"""View unverified object suggestions on one locally selected photo.

The image and drawn annotations remain in memory. Only model weights may be
downloaded on first use; this program does not contact the Temiz Iz backend.
"""
from __future__ import annotations

import io
import json
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageOps

import detect
import probe


def render_overlay(data: bytes, suggestions: list[dict], size: tuple[int, int]) -> Image.Image:
    with Image.open(io.BytesIO(data)) as source:
        image = ImageOps.exif_transpose(source).convert('RGB')
    image.thumbnail(size, Image.Resampling.LANCZOS)
    draw = ImageDraw.Draw(image)
    width, height = image.size
    for item in suggestions:
        ymin, xmin, ymax, xmax = item['box_yxyx']
        x0, y0 = round(xmin * (width - 1)), round(ymin * (height - 1))
        x1, y1 = round(xmax * (width - 1)), round(ymax * (height - 1))
        draw.rectangle((x0, y0, x1, y1), outline='#ff3838', width=3)
        label = f"{item['object']} {round(item['score'] * 100)}%"
        label_y = max(0, y0 - 18)
        bounds = draw.textbbox((x0 + 3, label_y + 1), label)
        draw.rectangle((x0, label_y, min(width - 1, bounds[2] + 3), min(height - 1, label_y + 17)), fill='#ff3838')
        draw.text((x0 + 3, label_y + 1), label, fill='white')
    return image


def main() -> int:
    root = None
    stage = 'start'
    try:
        import tkinter as tk
        from tkinter import filedialog
        from PIL import ImageTk
        import onnxruntime as ort

        ort.disable_telemetry_events()
        root = tk.Tk()
        root.withdraw()
        stage = 'select_photo'
        selected = filedialog.askopenfilename(
            title='Select one photo for the local AI test',
            filetypes=[('Images', '*.jpg *.jpeg *.jfif *.png *.webp'), ('All files', '*.*')],
        )
        if not selected:
            print(json.dumps({'status': 'cancelled'}))
            return 0
        stage = 'read_photo'
        with Path(selected).open('rb') as source:
            data = source.read(detect.MAX_IMAGE_BYTES + 1)
        detect.prepare_image(data)
        print('Analyzing locally. The model may download once; your photo is not uploaded.', flush=True)
        stage = 'load_model'
        session = ort.InferenceSession(str(probe.get_model()), providers=['CPUExecutionProvider'])
        stage = 'analyze'
        result = detect.detect_bytes(session, data)
        print(json.dumps(result, ensure_ascii=True, indent=2), flush=True)
        stage = 'display'
        maximum = (max(320, min(1000, root.winfo_screenwidth() - 80)),
                   max(240, min(700, root.winfo_screenheight() - 200)))
        result_image = render_overlay(data, result['suggestions'], maximum)
        rendered = ImageTk.PhotoImage(result_image, master=root)
        root.title('Temiz Iz - Local AI test')
        root.deiconify()
        tk.Label(root, text='AI suggestions only. People must review the photos.', wraplength=maximum[0]).pack(padx=12, pady=8)
        image_label = tk.Label(root, image=rendered)
        image_label.image = rendered
        image_label.pack(padx=12)
        if not result['suggestions']:
            tk.Label(root, text='No supported objects detected. This does not mean there is no litter.').pack(padx=12, pady=8)
        tk.Button(root, text='Close', command=root.destroy).pack(pady=8)
        root.mainloop()
        root = None
        return 0
    except Exception as exc:
        # Local paths and exception messages may contain private information.
        print(json.dumps({'status': 'failed', 'stage': stage, 'error_type': type(exc).__name__}), file=sys.stderr, flush=True)
        return 1
    finally:
        if root is not None:
            try:
                root.destroy()
            except Exception:
                pass


if __name__ == '__main__':
    raise SystemExit(main())
