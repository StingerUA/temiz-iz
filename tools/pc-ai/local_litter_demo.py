"""Show experimental litter suggestions on one local photo, without uploading it."""
from __future__ import annotations

import json
from pathlib import Path
import sys
import time

import litter_detect
from local_ai_demo import render_overlay


def main() -> int:
    root = None
    stage = 'start'
    try:
        import tkinter as tk
        from tkinter import filedialog
        from PIL import ImageTk
        from ai_edge_litert.interpreter import Interpreter

        root = tk.Tk()
        root.withdraw()
        root.attributes('-topmost', True)
        stage = 'select_photo'
        selected = filedialog.askopenfilename(parent=root, title='Select a photo for the local litter test',
            filetypes=[('Images', '*.jpg *.jpeg *.jfif *.png *.webp'), ('All files', '*.*')])
        root.attributes('-topmost', False)
        if not selected:
            print(json.dumps({'status':'cancelled'}), flush=True)
            return 0
        stage = 'read_photo'
        with Path(selected).open('rb') as source:
            data = source.read(litter_detect.MAX_IMAGE_BYTES + 1)
        litter_detect.prepare_image(data)
        print('Analyzing locally on the CPU. A 7 MB model may download once; the photo is not uploaded.', flush=True)
        stage = 'load_model'
        session = Interpreter(model_path=str(litter_detect.get_model()), num_threads=2)
        session.allocate_tensors()
        stage = 'analyze'
        start = time.perf_counter()
        result = litter_detect.detect_bytes(session,data)
        result['inference_ms'] = round((time.perf_counter()-start)*1000,1)
        print(json.dumps(result,ensure_ascii=True,indent=2),flush=True)
        stage = 'display'
        maximum=(max(320,min(1000,root.winfo_screenwidth()-80)),max(240,min(700,root.winfo_screenheight()-200)))
        image = ImageTk.PhotoImage(render_overlay(data,result['suggestions'],maximum), master=root)
        root.title('Temiz Iz - Experimental litter test')
        root.deiconify()
        tk.Label(root,text='Experimental suggestions only. A person must review every photo.',wraplength=maximum[0]).pack(padx=12,pady=8)
        label=tk.Label(root,image=image)
        label.image=image
        label.pack(padx=12)
        if not result['suggestions']:
            tk.Label(root,text='No litter detected. This does not prove the photo is clean.').pack(padx=12,pady=8)
        tk.Button(root,text='Close',command=root.destroy).pack(pady=8)
        root.mainloop()
        root = None
        return 0
    except Exception as exc:
        # Exception messages may reveal a local file path.
        print(json.dumps({'status':'failed','stage':stage,'error_type':type(exc).__name__}),file=sys.stderr,flush=True)
        return 1
    finally:
        if root is not None:
            try:
                root.destroy()
            except Exception:
                pass


if __name__ == '__main__':
    raise SystemExit(main())
