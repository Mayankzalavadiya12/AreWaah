"""Apple Silicon adapter for the pinned FASHN pipeline."""
from pathlib import Path
from functools import lru_cache

import torch
from safetensors.torch import load_file
from fashn_vton import TryOnPipeline, tryon_mmdit


@lru_cache(maxsize=1)
def local_parser(weights_dir):
    from fashn_human_parser import FashnHumanParser
    directory = Path(weights_dir).resolve().parent / "parser"
    return FashnHumanParser(model_id=str(directory), device="cpu")


class ApplePipeline(TryOnPipeline):
    def _setup_tryon_model(self):
        # Upstream rotary embeddings require float64, unavailable on Metal.
        # Compute the small position table on CPU, leaving attention on MPS.
        class PositionEmbedding(tryon_mmdit.EmbedND):
            def forward(self, ids):
                return super().forward(ids.cpu()).to(ids.device)

        self.inference_dtype = torch.bfloat16
        with torch.device("meta"):
            model = tryon_mmdit.TryOnModel()
        for name, module in list(model.named_modules()):
            if isinstance(module, tryon_mmdit.EmbedND):
                model.set_submodule(name, PositionEmbedding(module.dim, module.theta, module.axes_dim))
        weights = load_file(str(Path(self.weights_dir) / "model.safetensors"))
        model.load_state_dict(weights, assign=True)
        self.tryon_model = model.to(self.device, dtype=self.inference_dtype).eval()

    def __call__(self, *args, **kwargs):
        # Flat product photos have no model pose. Upstream skips garment
        # pose detection and preserves the entire reference in this mode.
        import numpy as np
        garment = kwargs["garment_image"].copy()
        garment.thumbnail((576, 864))
        labels = self.hp_model.predict(np.array(garment))
        if np.isin(labels, [1, 2, 12, 13, 14, 16]).mean() < .005:
            kwargs["garment_photo_type"] = "flat-lay"
        return super().__call__(*args, **kwargs)

    def _setup_hp_model(self):
        self.hp_model = local_parser(self.weights_dir)
