import base64
from io import BytesIO
import json
import tempfile
import unittest
from pathlib import Path

import httpx
from PIL import Image

from .providers import FashnMaxProvider, LocalFashnProvider


def png(color):
    output = BytesIO()
    Image.new("RGB", (128, 128), color).save(output, "PNG")
    return output.getvalue()


class ProviderTests(unittest.TestCase):
    def test_requires_weights(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError, "weights"):
                LocalFashnProvider(Path(directory))

    def test_rejects_unsupported_styles_before_loading_model(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            (path / "model.safetensors").touch()
            provider = LocalFashnProvider(path)
            with self.assertRaisesRegex(ValueError, "UNSUPPORTED_STYLE"):
                provider.render(None, None, "saree")

    def test_returns_pipeline_candidate(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            (path / "model.safetensors").touch()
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

    def test_fashn_max_uses_server_auth_inline_images_and_private_result(self):
        candidate = base64.b64encode(png("green")).decode("ascii")
        requests = []

        def handle(request):
            requests.append(request)
            if request.url.path == "/v1/run":
                body = json.loads(request.content)
                self.assertEqual(body["model_name"], "tryon-max")
                self.assertEqual(body["inputs"]["resolution"], "1k")
                self.assertEqual(body["inputs"]["generation_mode"], "fast")
                self.assertTrue(body["inputs"]["return_base64"])
                self.assertTrue(body["inputs"]["model_image"].startswith("data:image/jpeg;base64,"))
                self.assertTrue(body["inputs"]["product_image"].startswith("data:image/jpeg;base64,"))
                return httpx.Response(200, json={"id": "test-prediction"})
            self.assertEqual(request.url.path, "/v1/status/test-prediction")
            return httpx.Response(200, json={
                "status": "completed", "output": ["data:image/png;base64," + candidate]
            })

        client = httpx.Client(transport=httpx.MockTransport(handle))
        provider = FashnMaxProvider("test-only-secret", client=client, poll_interval=0)
        result = provider.render(Image.new("RGB", (128, 128), "red"),
                                 Image.new("RGB", (128, 128), "blue"), "tops")
        self.assertEqual(result.getpixel((0, 0)), (0, 128, 0))
        self.assertEqual(len(requests), 2)
        self.assertEqual(requests[0].headers["authorization"], "Bearer test-only-secret")

    def test_fashn_rejects_unsupported_style_without_network(self):
        def fail(_request):
            raise AssertionError("Network must not be used for unsupported categories.")

        client = httpx.Client(transport=httpx.MockTransport(fail))
        provider = FashnMaxProvider("test-only-secret", client=client)
        with self.assertRaisesRegex(ValueError, "UNSUPPORTED_STYLE"):
            provider.render(Image.new("RGB", (128, 128)), Image.new("RGB", (128, 128)), "saree")


if __name__ == "__main__":
    unittest.main()
