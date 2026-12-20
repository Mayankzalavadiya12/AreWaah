"""Download checksum-verified MediaPipe research assets into the project."""
import hashlib
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "inference" / "weights" / "vision"
BASE = "https://storage.googleapis.com/mediapipe-models/"
FILES = {
    "face_landmarker.task": "face_landmarker/face_landmarker/float16/1/face_landmarker.task",
    "pose_landmarker_lite.task": "pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
    "selfie_multiclass_256x256.tflite": (
        "image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite"
    ),
}
MAX_BYTES = 32 * 1024 * 1024


def main():
    manifest = ROOT / "inference" / "vision-models.sha256"
    hashes = dict(line.split()[::-1] for line in manifest.read_text().splitlines() if line.strip())
    DESTINATION.mkdir(parents=True, exist_ok=True)
    for name, relative in FILES.items():
        target = DESTINATION / name
        expected = hashes[name]
        if target.exists():
            if hashlib.sha256(target.read_bytes()).hexdigest() != expected:
                raise RuntimeError(f"Existing {name} has an unexpected checksum. Review it before proceeding.")
            print(f"Verified existing {name}")
            continue
        with urlopen(BASE + relative, timeout=60) as response:
            data = response.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES or hashlib.sha256(data).hexdigest() != expected:
            raise RuntimeError(f"Downloaded {name} failed validation.")
        with target.open("xb") as output:
            output.write(data)
        print(f"Downloaded and verified {name}")


if __name__ == "__main__":
    main()
