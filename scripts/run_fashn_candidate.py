"""Make one private FASHN candidate for local safety and human review."""
import argparse
import os
from pathlib import Path

from inference.pixels import decode_image
from inference.providers import FashnMaxProvider


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--person", required=True, type=Path)
    parser.add_argument("--garment", required=True, type=Path)
    parser.add_argument("--category", required=True, choices=FashnMaxProvider.categories)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    if args.output.exists() or not args.output.parent.is_dir():
        parser.error("Output must be a new file inside an existing private directory.")
    key = os.environ.get("FASHN_API_KEY", "")
    if not key:
        parser.error("Set FASHN_API_KEY in the local server environment first.")
    person = decode_image(args.person.read_bytes())
    garment = decode_image(args.garment.read_bytes())
    candidate = FashnMaxProvider(key).render(person, garment, args.category)
    with args.output.open("xb") as output:
        candidate.save(output, format="PNG")
    print("Candidate saved locally. It is not approved for customer delivery.")


if __name__ == "__main__":
    main()
