"""Research and API provider adapters. Candidates must pass local safety checks."""
import base64
from io import BytesIO
import json
import time
from pathlib import Path
from typing import Any, Protocol

import httpx
from PIL import Image


class TryOnProvider(Protocol):
    def render(self, person: Any, garment: Any, category: str) -> Any:
        """Return a candidate image for independent validation."""
        ...


class LocalFashnProvider:
    """Lazy adapter for the upstream FASHN VTON 1.5 pipeline."""

    def __init__(self, weights_dir: Path):
        if not weights_dir.is_dir() or not (weights_dir / "model.safetensors").is_file():
            raise ValueError("Model weights are missing.")
        self.weights_dir = weights_dir
        self.pipeline = None

    def render(self, person: Any, garment: Any, category: str) -> Any:
        if category not in {"tops", "bottoms", "one-pieces"}:
            raise ValueError("UNSUPPORTED_STYLE")
        if self.pipeline is None:
            from fashn_vton import TryOnPipeline

            self.pipeline = TryOnPipeline(weights_dir=str(self.weights_dir))
        result = self.pipeline(
            person_image=person,
            garment_image=garment,
            category=category,
            num_samples=1,
        )
        if not result.images:
            raise RuntimeError("The model returned no candidate.")
        return result.images[0]


class FashnMaxProvider:
    """FASHN Try-On Max API, with private in-memory image transport.

    The API key is server-only. Input images are sent as data URIs, and the
    response is requested as base64 so AreyWaah does not retain provider CDN
    URLs. This returns an unverified candidate; callers must run safety checks.
    """

    categories = ("tops", "bottoms", "one-pieces")
    endpoint = "https://api.fashn.ai"

    def __init__(self, api_key: str, *, client: httpx.Client | None = None,
                 poll_interval: float = 1.0, deadline: float = 110.0):
        if not api_key or len(api_key) > 512:
            raise ValueError("FASHN_API_KEY is required.")
        self.api_key = api_key
        self.client = client or httpx.Client(timeout=httpx.Timeout(30, read=30))
        self.poll_interval = poll_interval
        self.deadline = deadline

    @staticmethod
    def _data_uri(image: Image.Image) -> str:
        output = BytesIO()
        image.convert("RGB").save(output, format="JPEG", quality=92, optimize=True)
        encoded = base64.b64encode(output.getvalue()).decode("ascii")
        return "data:image/jpeg;base64," + encoded

    def render(self, person: Image.Image, garment: Image.Image, category: str) -> Image.Image:
        if category not in self.categories:
            raise ValueError("UNSUPPORTED_STYLE")
        headers = {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}
        response = self.client.post(self.endpoint + "/v1/run", headers=headers, json={
            "model_name": "tryon-max",
            "inputs": {
                "model_image": self._data_uri(person),
                "product_image": self._data_uri(garment),
                "resolution": "1k",
                "generation_mode": "fast",
                "num_images": 1,
                "output_format": "png",
                "return_base64": True,
            },
        })
        if response.status_code >= 400:
            raise RuntimeError("PROVIDER_FAILED") from None
        try:
            prediction_id = response.json()["id"]
        except (ValueError, KeyError, TypeError):
            raise RuntimeError("PROVIDER_FAILED") from None
        if not isinstance(prediction_id, str) or not prediction_id or len(prediction_id) > 200:
            raise RuntimeError("PROVIDER_FAILED")

        stop_at = time.monotonic() + self.deadline
        while time.monotonic() < stop_at:
            status_response = self.client.get(
                self.endpoint + "/v1/status/" + prediction_id,
                headers={"Authorization": f"Bearer {self.api_key}"},
            )
            if status_response.status_code >= 400:
                raise RuntimeError("PROVIDER_FAILED") from None
            try:
                result = status_response.json()
            except (ValueError, TypeError):
                raise RuntimeError("PROVIDER_FAILED") from None
            if result.get("status") == "failed":
                raise RuntimeError("PROVIDER_FAILED")
            if result.get("status") == "completed":
                outputs = result.get("output")
                if not isinstance(outputs, list) or len(outputs) != 1 or not isinstance(outputs[0], str):
                    raise RuntimeError("PROVIDER_FAILED")
                prefix = "data:image/png;base64,"
                if not outputs[0].startswith(prefix):
                    raise RuntimeError("PROVIDER_FAILED")
                try:
                    raw = base64.b64decode(outputs[0][len(prefix):], validate=True)
                    if len(raw) > 50 * 1024 * 1024:
                        raise ValueError
                    with Image.open(BytesIO(raw)) as image:
                        if image.format != "PNG":
                            raise ValueError
                        image.load()
                        return image.convert("RGB")
                except (ValueError, OSError, json.JSONDecodeError):
                    raise RuntimeError("PROVIDER_FAILED") from None
            if result.get("status") not in {"starting", "in_queue", "processing"}:
                raise RuntimeError("PROVIDER_FAILED")
            time.sleep(self.poll_interval)
        raise ValueError("ENGINE_TIMEOUT")


class FaceLockedCandidateRenderer:
    """Provider-backed candidate with strict local mask/composition checks.

    This does not certify garment quality or mask coverage. A human review of
    representative synthetic results is still required before public release.
    """

    categories = FashnMaxProvider.categories

    def __init__(self, provider: FashnMaxProvider, analyzer):
        self.provider, self.analyzer = provider, analyzer

    def render(self, person: Image.Image, garment: Image.Image, category: str) -> bytes:
        if category not in self.categories:
            raise ValueError("UNSUPPORTED_STYLE")
        from .vision import research_composite

        candidate = self.provider.render(person, garment, category)
        composite, _mask = research_composite(person, candidate, self.analyzer)
        return composite
