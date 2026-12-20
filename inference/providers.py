"""Research and API provider adapters. Candidates must pass local safety checks."""
from pathlib import Path
from typing import Any, Protocol

from PIL import Image


class TryOnProvider(Protocol):
    """Backend-neutral contract shared by local and future hosted engines."""

    categories: tuple[str, ...]

    def render(self, person: Image.Image, garment: Image.Image, category: str) -> Image.Image:
        """Return a candidate image for independent validation."""
        ...


class LocalFashnProvider:
    """Lazy adapter for the upstream FASHN VTON 1.5 pipeline."""

    def __init__(self, weights_dir: Path):
        required = (weights_dir / "model.safetensors", weights_dir / "dwpose/yolox_l.onnx",
                    weights_dir / "dwpose/dw-ll_ucoco_384.onnx")
        if not weights_dir.is_dir() or not all(path.is_file() for path in required):
            raise ValueError("FASHN model or pose weights are missing.")
        self.weights_dir = weights_dir
        self.pipeline = None

    @staticmethod
    def validate_runtime():
        import torch
        if not torch.cuda.is_available():
            raise ValueError("GPU_UNAVAILABLE")

    categories = ("tops", "bottoms", "one-pieces")

    def render(self, person: Any, garment: Any, category: str) -> Any:
        if category not in self.categories:
            raise ValueError("UNSUPPORTED_STYLE")
        if self.pipeline is None:
            self.validate_runtime()
            from fashn_vton import TryOnPipeline

            self.pipeline = TryOnPipeline(weights_dir=str(self.weights_dir), device="cuda")
        result = self.pipeline(
            person_image=person,
            garment_image=garment,
            category=category,
            num_samples=1,
        )
        if not result.images:
            raise RuntimeError("The model returned no candidate.")
        return result.images[0]


class LocalQwenImageEditProvider:
    """Offline local adapter for Qwen Image Edit 2509 research candidates.

    Qwen is general image editing, not a validated virtual try-on model. This
    adapter never downloads weights, requires a CUDA GPU with BF16 support, and
    must only be used behind the same independent face-lock compositor.
    """

    categories = ("tops", "bottoms", "one-pieces")

    def __init__(self, model_dir: Path, pipeline=None):
        if not model_dir.is_dir() or not (model_dir / "model_index.json").is_file():
            raise ValueError("Qwen Image Edit weights are missing from the local model directory.")
        self.model_dir = model_dir
        self.pipeline = pipeline

    @staticmethod
    def validate_runtime():
        import torch
        if not torch.cuda.is_available() or not torch.cuda.is_bf16_supported():
            raise ValueError("GPU_UNAVAILABLE")

    def _load(self):
        import torch
        self.validate_runtime()
        from diffusers import QwenImageEditPlusPipeline
        self.pipeline = QwenImageEditPlusPipeline.from_pretrained(
            str(self.model_dir), torch_dtype=torch.bfloat16, local_files_only=True
        ).to("cuda")
        self.pipeline.set_progress_bar_config(disable=True)

    def render(self, person: Image.Image, garment: Image.Image, category: str) -> Image.Image:
        if category not in self.categories:
            raise ValueError("UNSUPPORTED_STYLE")
        if self.pipeline is None:
            self._load()
        import torch
        prompt = (
            f"Edit image 1 only by dressing the same adult person in the garment shown in image 2. "
            f"This is a {category} try-on. Preserve the person's face, hair, identity, pose, hands, "
            "body proportions, lighting, and background. Change only the garment. Do not add people, "
            "accessories, text, or other objects."
        )
        with torch.inference_mode():
            result = self.pipeline(
                image=[person, garment], prompt=prompt,
                generator=torch.Generator(device="cuda").manual_seed(20261220),
                true_cfg_scale=4.0, negative_prompt=" ", num_inference_steps=40,
                guidance_scale=1.0, num_images_per_prompt=1,
            )
        if not getattr(result, "images", None):
            raise RuntimeError("The Qwen edit model returned no candidate.")
        return result.images[0]


class FaceLockedCandidateRenderer:
    """Provider-backed candidate with strict local mask/composition checks.

    This does not certify garment quality or mask coverage. A human review of
    representative synthetic results is still required before public release.
    """

    categories = LocalFashnProvider.categories

    def __init__(self, provider: TryOnProvider, analyzer):
        self.provider, self.analyzer = provider, analyzer

    def render(self, person: Image.Image, garment: Image.Image, category: str) -> bytes:
        if category not in self.categories:
            raise ValueError("UNSUPPORTED_STYLE")
        from .vision import research_composite

        candidate = self.provider.render(person, garment, category)
        composite, _mask = research_composite(person, candidate, self.analyzer)
        return composite
