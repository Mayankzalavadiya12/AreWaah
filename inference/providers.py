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
        if torch.cuda.is_available():
            return "cuda"
        if hasattr(torch, "backends") and torch.backends.mps.is_available():
            return "mps"
        raise ValueError("GPU_UNAVAILABLE")

    categories = ("tops", "bottoms", "one-pieces")

    def render(self, person: Any, garment: Any, category: str, steps=20, report=None, *, saree=False, kurta=False, preserve_pose=False) -> Any:
        if category not in self.categories:
            raise ValueError("UNSUPPORTED_STYLE")
        if self.pipeline is None:
            device = self.validate_runtime()
            from fashn_vton import TryOnPipeline
            if device == "mps":
                from .apple import ApplePipeline
                pipeline_class = ApplePipeline
            else:
                pipeline_class = TryOnPipeline
            self.pipeline = pipeline_class(weights_dir=str(self.weights_dir), device=device)
        hook = None
        if report:
            report(10)
            completed = 0

            def step_done(module, args, output):
                nonlocal completed
                completed += 1
                report(10 + 82 * completed / steps)

            hook = self.pipeline.tryon_model.final_layer.register_forward_hook(step_done)
        try:
            options = {}
            if saree or kurta:
                options = dict(garment_photo_type="flat-lay", seed=137 if preserve_pose else 42,
                               segmentation_free=preserve_pose if saree else not preserve_pose)
            result = self.pipeline(person_image=person, garment_image=garment,
                                   category=category, num_samples=1, num_timesteps=steps, **options)
        finally:
            if hook:
                hook.remove()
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

    categories = ("tops",)

    def __init__(self, provider: TryOnProvider, analyzer):
        from threading import Lock
        self.provider, self.analyzer = provider, analyzer
        self.lock = Lock()
        if isinstance(provider, LocalFashnProvider) and provider.validate_runtime() == "mps":
            self.categories = provider.categories

    def suggest_category(self, image):
        if not isinstance(self.provider, LocalFashnProvider) or self.provider.validate_runtime() != "mps":
            return None
        import numpy as np
        from .apple import local_parser
        image.thumbnail((576, 864))
        if not self.lock.acquire(blocking=False):
            return None
        try:
            labels = local_parser(str(self.provider.weights_dir.resolve())).predict(np.array(image))
        finally:
            self.lock.release()
        areas = {"tops": (labels == 3).mean(), "bottoms": np.isin(labels, [5, 6]).mean(),
                 "one-pieces": (labels == 4).mean()}
        first, second, _ = sorted(areas, key=areas.get, reverse=True)
        return first if areas[first] > max(.04, areas[second] * 1.25) else None

    def _prepare(self, person, category):
        import numpy as np
        from .vision import propose_tops_masks
        analysis = self.analyzer.analyze(person)
        labels = None
        if isinstance(self.provider, LocalFashnProvider) and self.provider.validate_runtime() == "mps":
            from .apple import local_parser
            labels = local_parser(str(self.provider.weights_dir.resolve())).predict(np.array(person))
        saree = category == "saree"
        clothing, _ = propose_tops_masks(analysis, person.size, labels, "tops" if category == "kurta" else category)
        editable = clothing
        if saree:
            from .drape import drape_area
            editable = drape_area(analysis, labels, editable)
        elif category == "kurta":
            from .drape import kurta_area
            editable = kurta_area(analysis, labels, clothing)
        return analysis, editable, clothing

    @staticmethod
    def _signature(person, editable):
        from hashlib import sha256
        signature = sha256(person.tobytes())
        signature.update(editable.tobytes())
        return signature.hexdigest()

    def preview_mask(self, person, category="tops"):
        from io import BytesIO
        from .vision import mask_overlay
        with self.lock:
            _, editable, _ = self._prepare(person, category)
        output = BytesIO()
        mask_overlay(person, editable).save(output, format="PNG")
        return output.getvalue(), self._signature(person, editable)

    def render(self, person: Image.Image, garment: Image.Image, category: str,
               confirmation: str = "", quality="quality", report=None, *, fabric=None) -> bytes:
        saree = category == "saree"
        kurta = category == "kurta"
        model_category = "one-pieces" if saree else "tops" if kurta else category
        if model_category not in self.categories:
            raise ValueError("UNSUPPORTED_STYLE")
        from .vision import validate_alignment
        from .pixels import compose_verified

        with self.lock:
            analysis, editable, clothing = self._prepare(person, category)
            if self._signature(person, editable) != confirmation:
                raise ValueError("MASK_UNCERTAIN")
            local = isinstance(self.provider, LocalFashnProvider)
            steps = 7 if quality == "fast" else 20
            # Retry only failed saree or kurta candidates. Keep the reviewed source mask
            # and run the same geometry and fabric checks on both attempts.
            for retry in range(2 if local and (saree or kurta) else 1):
                def progress(value):
                    if report:
                        report(67 + .31 * value if retry else .72 * value if saree or kurta else value)

                if local:
                    candidate = self.provider.render(
                        person, garment, model_category, 10 if retry else steps,
                        progress if report else None, saree=saree, kurta=kurta, preserve_pose=bool(retry))
                else:
                    candidate = self.provider.render(person, garment, category)
                generated = None
                try:
                    if abs(person.width / person.height - candidate.width / candidate.height) > .01:
                        raise ValueError("ALIGNMENT_FAILED")
                    aligned = candidate.convert("RGB").resize(person.size, Image.Resampling.LANCZOS)
                    generated = self.analyzer.analyze(aligned if saree or kurta else candidate)
                    validate_alignment(analysis, generated)
                    if saree or kurta:
                        import numpy as np
                        from .apple import local_parser
                        from .drape import fit_drape
                        parser = local_parser(str(self.provider.weights_dir.resolve()))
                        aligned, fitted = fit_drape(aligned, editable, clothing,
                                                      parser.predict(np.array(aligned)), generated, kurta=kurta)
                        editable = fitted
                    break
                except ValueError as exc:
                    if str(exc) not in ("MASK_UNCERTAIN", "ALIGNMENT_FAILED") or not (saree or kurta) or not local:
                        raise
                    import logging
                    logging.getLogger("uvicorn.error").info("%s candidate %d rejected: %s", category, retry + 1, exc)
                    if retry:
                        if fabric is None:
                            raise
                        from .drape import fabric_preview
                        aligned, editable = fabric_preview(person, fabric, analysis, editable, clothing)
                        if report:
                            report(97, fabric_preview=True)
                        break
                    del candidate
                    del generated
            if report:
                report(98)
        # Feather inward. compose_verified copies all protected pixels exactly.
        import cv2
        import numpy as np
        distance = cv2.distanceTransform(editable.astype(np.uint8), cv2.DIST_L2, 3)
        alpha = np.clip(distance / max(1.05, min(person.size) * .0012), 0, 1)
        blended = Image.composite(aligned, person, Image.fromarray((alpha * 255).astype(np.uint8)))
        return compose_verified(person, blended, editable, ~editable)
