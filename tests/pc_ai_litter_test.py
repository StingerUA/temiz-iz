import io
from pathlib import Path
import sys
import tempfile
import unittest

import numpy as np
from PIL import Image

sys.path.insert(0,str(Path(__file__).resolve().parents[1] / 'tools' / 'pc-ai'))
import litter_detect


def photo(fmt='PNG'):
    buf=io.BytesIO()
    Image.new('RGB',(24,16),'gray').save(buf,format=fmt)
    return buf.getvalue()


class FakeInterpreter:
    def get_input_details(self):
        return [{'index':0,'shape':np.array([1,448,448,3]),'dtype':np.uint8}]
    def get_output_details(self):
        return [{'index':i} for i in range(1,5)]
    def set_tensor(self,index,tensor):
        assert index==0 and tensor.shape==(1,448,448,3)
    def invoke(self):
        pass
    def get_tensor(self,index):
        boxes=np.zeros((1,25,4),dtype=np.float32)
        boxes[0,0]=[.1,.2,.8,.9];boxes[0,1]=[.1,.2,.8,.9];boxes[0,2]=[.1,.2,.8,.9]
        classes=np.zeros((1,25),dtype=np.float32);classes[0,:3]=[0,2,4]
        scores=np.zeros((1,25),dtype=np.float32);scores[0,:3]=[.7,float('nan'),.1]
        return {1:boxes,2:classes,3:scores,4:np.array([3])}[index]


class LitterTest(unittest.TestCase):
    def test_filters_invalid_results_and_requires_human_review(self):
        result=litter_detect.detect_bytes(FakeInterpreter(),photo())
        self.assertEqual(result['suggestions'],[{'object':'open litter','score':.7,'box_yxyx':[.1,.2,.8,.9]}])
        self.assertTrue(result['human_review_required'])
        self.assertNotIn('points',result)
    def test_invalid_image_is_rejected(self):
        for data in (b'',photo('BMP'),b'x'*(litter_detect.MAX_IMAGE_BYTES+1)):
            with self.assertRaises(ValueError): litter_detect.prepare_image(data)
    def test_damaged_cached_model_is_never_used(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'bad.tflite';path.write_bytes(b'not a model')
            with self.assertRaisesRegex(ValueError,'checksum'): litter_detect.get_model(path)


if __name__ == '__main__':
    unittest.main()
