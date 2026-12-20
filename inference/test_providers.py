import tempfile
import unittest
from pathlib import Path

from PIL import Image

from .providers import LocalFashnProvider, LocalQwenImageEditProvider


class ProviderTests(unittest.TestCase):
    @staticmethod
    def fashn_weights(path):
        (path / "model.safetensors").touch()
        (path / "dwpose").mkdir(exist_ok=True)
        (path / "dwpose/yolox_l.onnx").touch()
        (path / "dwpose/dw-ll_ucoco_384.onnx").touch()

    def test_requires_weights(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError, "weights"):
                LocalFashnProvider(Path(directory))

    def test_rejects_unsupported_styles_before_loading_model(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            self.fashn_weights(path)
            provider = LocalFashnProvider(path)
            with self.assertRaisesRegex(ValueError, "UNSUPPORTED_STYLE"):
                provider.render(None, None, "saree")

    def test_returns_pipeline_candidate(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            self.fashn_weights(path)
            provider = LocalFashnProvider(path)
            class Result:
                images = ["candidate"]
            calls = []
            def pipeline(**kwargs):
                calls.append(kwargs)
                return Result()
            provider.pipeline = pipeline
            self.assertEqual(provider.render("person", "garment", "tops"), "candidate")
            self.assertEqual(calls[0]["category"], "tops")
            self.assertEqual(calls[0]["num_samples"], 1)

    def test_qwen_requires_local_model_index_and_rejects_unsupported_style(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            with self.assertRaisesRegex(ValueError, "weights"):
                LocalQwenImageEditProvider(path)
            (path / "model_index.json").write_text("{}")
            provider = LocalQwenImageEditProvider(path, pipeline=object())
            with self.assertRaisesRegex(ValueError, "UNSUPPORTED_STYLE"):
                provider.render(Image.new("RGB", (128, 128)),
                                Image.new("RGB", (128, 128)), "saree")

if __name__ == "__main__":
    unittest.main()
