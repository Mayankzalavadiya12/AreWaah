#!/bin/bash
# Run once on Apple Silicon with Python 3.12, Node 22 and git.
set -euo pipefail
cd "$(dirname "$0")/.."
python3.12 -m venv inference/.venv
source inference/.venv/bin/activate
# opencv-contrib-python supplies cv2 in place of the parser's opencv-python.
# Installing both distributions would overwrite the same extension.
python -m pip install --no-deps -r inference/apple.lock.txt
mkdir -p .tools inference/weights/{fashn/dwpose,parser}
if [ ! -d .tools/fashn ]; then
  git clone https://github.com/fashn-AI/fashn-vton-1.5.git .tools/fashn
  git -C .tools/fashn checkout --detach 194a30deb69ebf9acc445a13a8695a0d85aa16ea
fi
test "$(git -C .tools/fashn rev-parse HEAD)" = 194a30deb69ebf9acc445a13a8695a0d85aa16ea
python scripts/fetch_vision_models.py
while read -r checksum file; do
  if [ -f "$file" ] && echo "$checksum  $file" | shasum -a 256 -c - >/dev/null; then continue; fi
  case "$file" in
    */dwpose/*) repo=DWPose/resolve/main ;;
    */parser/*) repo=fashn-human-parser/resolve/1f80c34dbab321c5730dda5c3fea279fd3e97498 ;;
    */fashn/model.safetensors) repo=fashn-vton-1.5/resolve/main ;;
    *) exit 1 ;;
  esac
  curl --retry 2 -fsSL "https://huggingface.co/fashn-ai/$repo/${file##*/}" -o "$file.part"
  echo "$checksum  $file.part" | shasum -a 256 -c -
  mv "$file.part" "$file"
done < inference/apple-models.sha256

if [ ! -e .env.local ]; then
  (set -C; printf '%s\n' 'VITE_API_BASE_URL=http://127.0.0.1:8000' 'VITE_ENABLE_LIVE_WRITES=false' > .env.local)
fi
echo 'Setup complete. Run ./Start-AreWaah.command'
