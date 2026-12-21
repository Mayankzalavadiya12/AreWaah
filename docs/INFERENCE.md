# Inference and image safety

## Current state

The React app and private FastAPI job interface are implemented. Without an
explicit local model, `/v1/capabilities` reports generation disabled and the
customer flow displays the honest unavailable state. No sample image or
overlay is presented as generated output. Paid providers are prohibited by
project policy: API startup fails if `ENABLE_PAID_PROVIDERS` is anything other
than `false`. No API key, paid request, billing or GPU rental is used.

The provider-neutral `TryOnProvider` contract has local FASHN VTON 1.5 and
Qwen Image Edit 2509 research adapters. The runtime only loads one when an
operator explicitly sets `AREWAAH_LOCAL_PROVIDER` and
`AREWAAH_LOCAL_MODEL_DIR`; local weights are never downloaded by the service.
The FASHN candidate is specialist VTON research. Qwen is general image editing,
not a validated VTON system. Both pass through the same local MediaPipe mask,
alignment and protected-pixel compositor. A successful pixel check verifies
only the pixels selected as protected; it does not establish complete face,
hair or hand mask coverage, garment quality or visual identity.

## Strict pixel comparison

`inference/pixels.py` requires same-size RGB images, boolean editable/protected
masks that form an exact complete partition, and non-empty protected pixels.
It copies candidate pixels only in the editable region, encodes PNG, reopens
the file, and compares decoded pixels exactly across the full protected mask.
Tests use synthetic face-like pixels, verify exact equality after PNG round-trip,
detect a tampered protected pixel, and reject incomplete mask partitions.
This is an independent pixel-integrity guarantee for the supplied mask; actual
segmentation completeness still needs diverse human-reviewed model results.

## Local model preparation

No weights or heavy AI dependencies are included in this repository. Use a
compatible NVIDIA CUDA GPU and review license terms before provisioning. The
local machine has no NVIDIA CUDA GPU, so full model inference has not been
verified. Never silently fall back to CPU or a hosted service.

FASHN VTON 1.5 supports tops, bottoms and one-pieces. The upstream code is
Apache-2.0; its human parser has a separate license that must be reviewed for
commercial use. Weights are about 2 GB before dependencies and pose assets.
Use the manual synthetic benchmark notebook first. For later local API setup,
place all upstream weights and DWPose assets in an ignored local directory,
then configure only:

```dotenv
ENABLE_PAID_PROVIDERS=false
AREWAAH_LOCAL_PROVIDER=fashn-vton-1.5
AREWAAH_LOCAL_MODEL_DIR=inference/weights/fashn
AREWAAH_VISION_MODELS=inference/weights/vision
```

Qwen Image Edit 2509 has an Apache-2.0 model release and requires substantial
GPU memory; the adapter loads local-only weights and checks CUDA BF16 support.
Configure it only after manual benchmarking:

```dotenv
ENABLE_PAID_PROVIDERS=false
AREWAAH_LOCAL_PROVIDER=qwen-image-edit-2509
AREWAAH_LOCAL_MODEL_DIR=/absolute/path/to/local/qwen-image-edit-2509
AREWAAH_VISION_MODELS=inference/weights/vision
```

Neither configuration constitutes a live inference release. Run the notebook,
inspect output/mask overlays and assess category quality before exposing a
local endpoint. If a model or mask rejects the input, preserve the original
and report the error; do not make an unverified result available.

## Manual synthetic benchmark

Open [`notebooks/AreWaah_Local_AI_Benchmark.ipynb`](../notebooks/AreWaah_Local_AI_Benchmark.ipynb)
in Google Colab or Kaggle. Select an available free GPU session manually; the
notebook does not provision paid compute and skips model execution without a
compatible GPU. It creates synthetic person-like and garment images, runs the
independent pixel lock check, and provides optional local FASHN and Qwen model
benchmark cells. Weights stay in the temporary notebook runtime. Synthetic
illustrations may be rejected and are not proof of production quality. Record
the exact model revision, GPU/VRAM, install/load/render times, errors and
manual mask/garment review. Never upload customer photos.

## Local API and checks

Use Python 3.12 from the project root:

```sh
python3.12 -m venv inference/.venv
source inference/.venv/bin/activate
python -m pip install -r inference/requirements.lock.txt
python scripts/fetch_vision_models.py
python -m pytest -q tests/test_inference_api.py tests/test_vision.py inference/test_providers.py
uvicorn inference.api:app --host 127.0.0.1 --port 8000 --no-access-log
```

For local API discovery set `VITE_API_BASE_URL=http://127.0.0.1:8000` in
`.env.local` and restart Vite. By default, provider configuration is empty and
generation stays disabled. Allowed origins default to localhost and 127.0.0.1
on port 5173. One worker is required for in-memory quotas and job isolation.
A production inference service needs isolated workers, hard timeouts, durable
quotas, privacy/retention review, and independent mask-quality validation.

The analyzer loads Face Landmarker, Pose Landmarker and Image Segmenter from
explicit local paths and never downloads assets at inference time. Its masks
are conservative research proposals and may reject uncertain inputs. Tests do
not establish reliable coverage for diverse poses, glasses, hair, lighting,
skin tones or garment categories. These require representative consented or
synthetic samples and human review before customer use.

## Optional future providers

Hugging Face ZeroGPU remains an optional future research provider only. This
project does not depend on account-age eligibility, does not upload customer
portraits to a public Space and does not treat ZeroGPU as an always-on service.
Any future hosted provider needs a separate privacy, quota, reliability and
security review. Paid API integrations remain disabled and are out of scope.

## Release gates

Before a customer-facing model endpoint is enabled: run compatible local model
benchmarks; validate output quality and mask coverage on a diverse dataset;
pass strict protected-pixel checks for every delivered image; review privacy,
retention and model licenses; add hard resource limits; and verify the complete
consented flow. Saree draping, blouse and fabric-design generation remain
unsupported. No verified face-lock badge is shown for unavailable or rejected
generation.

## Apple Silicon showroom

The launcher enables a single loopback worker and offline weights. The opt-in
local shop keeps up to 20 garments in RAM for an hour and issues a separate
revocation secret. Public catalog reads use Firestore single-document access
under the public rules and an allowlisted Supabase path without admin access.
The local shop never writes a listing to either cloud service.

The MPS adapter uses BF16 weights and computes rotary position embeddings on
CPU. The local parser runs on CPU with the same cv2 supplied by OpenCV contrib.
MediaPipe and parser labels determine a proposed top region. The session and
reviewed input are bound to the mask confirmation. A changed photo or mask
fails before sampling. After rendering, pose checks, inward blending and a PNG
round-trip check run before release. Only pixels outside that mask are guaranteed
unchanged. Test results from a single upstream example do not establish coverage
or appearance across other people, garments or poses.
