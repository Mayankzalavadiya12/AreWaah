"""Generate a local research candidate. Never publishes or serves images."""
import argparse
import os
from pathlib import Path

from .providers import LocalFashnProvider


def load_image(path: Path):
    from PIL import Image, ImageOps

    if path.stat().st_size > 10 * 1024 * 1024:
        raise ValueError("Image exceeds 10 MB.")
    with Image.open(path) as image:
        if image.format not in {"JPEG", "PNG", "WEBP"}:
            raise ValueError("Unsupported image format.")
        if min(image.size) < 128 or image.width * image.height > 12_000_000:
            raise ValueError("Image dimensions are outside the allowed range.")
        return ImageOps.exif_transpose(image).convert("RGB")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--person", required=True, type=Path)
    parser.add_argument("--garment", required=True, type=Path)
    parser.add_argument("--weights", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--category", required=True, choices=["tops", "bottoms", "one-pieces"])
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Output already exists. Choose a new filename.")
    if args.output.suffix.lower() != ".png":
        parser.error("Output must be a new PNG file.")
    # Require pre-provisioned Hugging Face assets during inference.
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    provider = LocalFashnProvider(args.weights)
    person = load_image(args.person)
    garment = load_image(args.garment)
    candidate = provider.render(person, garment, args.category)
    with args.output.open("xb") as output:
        candidate.save(output, format="PNG")
    print("Unverified research candidate saved. Do not deliver it as a protected preview.")


if __name__ == "__main__":
    main()
