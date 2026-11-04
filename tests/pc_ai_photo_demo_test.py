import importlib.util
import io
from pathlib import Path
import sys
import unittest

from PIL import Image

DIRECTORY = Path(__file__).resolve().parents[1] / 'tools' / 'pc-ai'
sys.path.insert(0, str(DIRECTORY))
spec = importlib.util.spec_from_file_location('temiz_local_ai_demo', DIRECTORY / 'local_ai_demo.py')
demo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(demo)


class OverlayTest(unittest.TestCase):
    def test_portrait_box_uses_normalized_coordinates(self):
        source = io.BytesIO()
        Image.new('RGB', (100, 200), 'white').save(source, format='PNG')
        item = {'object': 'bottle', 'score': .9, 'box_yxyx': [.1, .2, .9, .8]}
        result = demo.render_overlay(source.getvalue(), [item], (100, 200))
        self.assertEqual(result.size, (100, 200))
        self.assertEqual(result.getpixel((20, 100)), (255, 56, 56))
        self.assertEqual(result.getpixel((5, 100)), (255, 255, 255))

    def test_image_orientation_is_applied(self):
        source = io.BytesIO()
        exif = Image.Exif()
        exif[274] = 6
        Image.new('RGB', (20, 10), 'white').save(source, format='JPEG', exif=exif)
        result = demo.render_overlay(source.getvalue(), [], (100, 100))
        self.assertEqual(result.size, (10, 20))


if __name__ == '__main__':
    unittest.main()
