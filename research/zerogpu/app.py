"""Public research benchmark. Accepts no user images or URLs."""
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from threading import Lock

import gradio as gr
import requests
import spaces
from PIL import Image
from huggingface_hub import hf_hub_download

REVISION = "194a30deb69ebf9acc445a13a8695a0d85aa16ea"
EXAMPLES = f"https://raw.githubusercontent.com/fashn-AI/fashn-vton-1.5/{REVISION}/examples/data"
WEIGHTS = Path("/tmp/arewaah-vton-weights")
LOCK = Lock()
DAY = None
COUNT = 0
PIPELINE = None


def example(name):
    if name not in {"model.webp", "garment.webp"}:
        raise ValueError("Unknown example")
    response = requests.get(f"{EXAMPLES}/{name}", timeout=30)
    response.raise_for_status()
    with Image.open(BytesIO(response.content)) as image:
        return image.convert("RGB")


def provision():
    WEIGHTS.mkdir(parents=True, exist_ok=True)
    hf_hub_download("fashn-ai/fashn-vton-1.5", "model.safetensors", local_dir=WEIGHTS)
    for filename in ("yolox_l.onnx", "dw-ll_ucoco_384.onnx"):
        hf_hub_download("fashn-ai/DWPose", filename, local_dir=WEIGHTS / "dwpose")


@spaces.GPU(duration=120)
def benchmark(category: str) -> Image.Image:
    """Run one FASHN tops candidate using only the upstream example pair."""
    global DAY, COUNT, PIPELINE
    if category != "tops":
        raise gr.Error("Only the controlled tops example is enabled.")
    with LOCK:
        today = datetime.now(timezone.utc).date()
        if DAY != today:
            DAY, COUNT = today, 0
        if COUNT >= 20:
            raise gr.Error("Daily research limit reached.")
        COUNT += 1
        person, garment = example("model.webp"), example("garment.webp")
        if PIPELINE is None:
            from fashn_vton import TryOnPipeline
            provision()
            PIPELINE = TryOnPipeline(weights_dir=str(WEIGHTS), device="cuda")
        result = PIPELINE(person_image=person, garment_image=garment,
                          category="tops", num_samples=1, num_timesteps=20)
        if not result.images:
            raise gr.Error("No candidate returned.")
        return result.images[0]


with gr.Blocks(title="AreyWaah research") as demo:
    gr.Markdown("## AreyWaah research\nUnverified upstream example only. No customer uploads or customer inference.")
    category = gr.Dropdown(["tops"], value="tops", label="Category")
    run = gr.Button("Run example")
    output = gr.Image(label="Unverified research candidate", type="pil")
    run.click(benchmark, inputs=category, outputs=output, api_name="benchmark")

if __name__ == "__main__":
    demo.queue(default_concurrency_limit=1, max_size=5).launch()
