"""Review an existing research candidate locally. Outputs are unverified."""
import argparse
from pathlib import Path

from .candidate import load_image
from .vision import MediaPipeAnalyzer, mask_overlay, research_composite


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--person", required=True, type=Path)
    parser.add_argument("--candidate", required=True, type=Path)
    parser.add_argument("--models", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path, help="New private directory")
    args = parser.parse_args()
    if args.output_dir.exists():
        parser.error("Output directory already exists.")
    person, candidate = load_image(args.person), load_image(args.candidate)
    analyzer = MediaPipeAnalyzer(args.models)
    try:
        png, mask = research_composite(person, candidate, analyzer)
        overlay = mask_overlay(person, mask)
    finally:
        analyzer.close()
    args.output_dir.mkdir(parents=True, mode=0o700)
    with (args.output_dir / "candidate-composite.png").open("xb") as output:
        output.write(png)
    with (args.output_dir / "mask-review.png").open("xb") as output:
        overlay.save(output, "PNG")
    print("Research files saved. Human mask and garment review is required.")


if __name__ == "__main__":
    main()
