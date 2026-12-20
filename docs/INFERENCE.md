# Inference and image safety

## Current state

The application has a private FastAPI job interface, typed provider adapters,
image validation, short-lived job tokens, bounded in-memory jobs, quotas and
lossless protected-pixel composition. The default API deliberately reports
generation unavailable. No customer photo is sent to a hosted service.

`FashnMaxProvider` now implements FASHN Try-On Max as an opt-in API candidate
provider. It sends normalized images as in-memory data URIs, requests a
single 1k fast PNG result as base64, and keeps the API key server-side. The
`FaceLockedCandidateRenderer` runs the existing local pose/face/segmentation
checks and composes only the proposed garment region into the original PNG.
This is still a candidate pipeline: real output quality and mask coverage must
be reviewed on consented or synthetic samples before enabling it for customers.
Saree, blouse and fabric generation remain unsupported.

FASHN integration is disabled by default. To enable a controlled server after
review, set `ENABLE_PAID_PROVIDERS=true`, `AREWAAH_FASHN_REVIEWED=true`, and
provide `FASHN_API_KEY` as a server secret. Point `AREWAAH_VISION_MODELS` at
the locally provisioned MediaPipe model directory. The review flag is an
operator release gate; it must not be set until a synthetic result and its
mask overlay have been visually reviewed. Never put `FASHN_API_KEY` in a
`VITE_` variable, browser storage, source control or a Firebase client config.

FASHN's current Try-On Max API requires purchased credits before it issues an
API key. The configured `fast`/`1k`/one-image request is listed as 1 credit;
credits currently cost USD $0.075 each with a USD $7.50 minimum purchase.
No account, credit purchase or live request has been made by this project.
The adapter tests use an in-memory HTTP mock and do not contact FASHN.
The API returns base64 results for a shorter output availability window; this
does not replace AreyWaah's own short-lived in-memory job cleanup.

### One controlled candidate run

The ignored local `inference/.env` file is prepared from the example. Add the
key there as `FASHN_API_KEY='…'` and keep both paid-server/review flags false.
Then run from the project root:

```sh
set -a
source inference/.env
set +a
inference/.venv/bin/python -m scripts.run_fashn_candidate \
  --person inference/private/upstream/model.webp \
  --garment inference/private/upstream/garment.webp \
  --category tops \
  --output inference/private/upstream/fashn-max-candidate.png
inference/.venv/bin/python -m inference.review \
  --person inference/private/upstream/model.webp \
  --candidate inference/private/upstream/fashn-max-candidate.png \
  --models inference/weights/vision \
  --output-dir inference/private/upstream/fashn-max-review-001
```

The first command makes one paid request with the upstream test pair already
in the private project folder. The second command writes a mask overlay and a
lossless composite into a new private folder. Inspect both before enabling the
customer endpoint. Never use customer photos for this first review.

The local MediaPipe analyzer loads Face Landmarker, Pose Landmarker and the
multiclass Image Segmenter from explicit local paths. It proposes a narrow
upper-body clothing mask, preserves every pixel outside that mask and checks
candidate geometry. It rejects uncertain inputs. Its masks are research
proposals. Coverage and garment quality still require review on a diverse
consented or synthetic test set. The pixel check establishes equality only
inside the selected protected region.

## Local API

Use Python 3.12 from the project root.

```sh
python3.12 -m venv inference/.venv
source inference/.venv/bin/activate
python -m pip install -r inference/requirements.lock.txt
python scripts/fetch_vision_models.py
python -m pytest -q tests/test_inference_api.py tests/test_vision.py inference/test_providers.py
uvicorn inference.api:app --host 127.0.0.1 --port 8000 --no-access-log
```

For local API discovery set `VITE_API_BASE_URL=http://127.0.0.1:8000` in
`.env.local` and restart Vite. The default renderer remains disabled.
Allowed origins default to localhost and 127.0.0.1 on port 5173. The
`AREYWAAH_ALLOWED_ORIGINS` variable accepts a comma-separated list for
controlled development. Keep `ENABLE_PAID_PROVIDERS=false`. A single worker
is required for the in-memory quotas and job isolation. A thread cannot
forcibly terminate a hung model, so a production service needs isolated
workers with hard timeouts and durable quotas.

## Vision assets

The setup script downloads the three official Google assets into the ignored
`inference/weights/vision/` directory and verifies the SHA-256 values recorded
in `inference/vision-models.sha256`. It leaves existing files untouched and
stops if a checksum differs. The analyzer never downloads assets.
Native MediaPipe initialization and rejection of a blank synthetic image were
tested on the local Apple M1. Native graphics initialization required running
outside the restricted shell sandbox. The upstream macOS wheel reports an
incorrect architecture tag to pip check despite its universal binary working
on this machine. Verify installation and native initialization on each target.

For a local research candidate, provision FASHN weights and its dependencies
in a separate environment after reviewing their licenses. The pinned upstream
revision is `194a30deb69ebf9acc445a13a8695a0d85aa16ea`. The
[FASHN model card](https://huggingface.co/fashn-ai/fashn-vton-1.5) identifies
Apache-2.0 and the upstream repository lists additional component licenses.
The weights are about 2 GB before dependencies and the human parser. The
local machine has 8 GB RAM and no NVIDIA CUDA GPU. CPU inference can require
substantially more memory and time. No full local render has been verified.

```sh
python -m inference.candidate --person inference/private/person.png \
  --garment inference/private/garment.png --weights inference/weights/fashn \
  --category tops --output inference/private/candidate.png
python -m inference.review --person inference/private/person.png \
  --candidate inference/private/candidate.png --models inference/weights/vision \
  --output-dir inference/private/review-001
```

The candidate command requires a separately installed upstream package and
pre-provisioned parser assets. Review creates a new private directory and
refuses to overwrite existing files. Only use consented or synthetic images.
Inspect the mask overlay, head/hair/hand coverage, alignment and garment
quality. Failed checks reject the candidate. A passing geometric check alone
does not establish visual quality or complete head coverage.

## Research GPU

`research/zerogpu/` contains a Gradio benchmark limited to FASHN's upstream
example pair. It has no upload input. The approved public Space has not been
created because the account does not yet meet Hugging Face's current
verified-email plus 30-day account-age requirement. If the account remains in
good standing, retry after 19 January 2027. Its code and example outputs are
public. No paid plan or Hugging Face credits are enabled by this project. The
Space is not a customer inference service. Model startup, output quality and
GPU compatibility need a real benchmark.

## Release gates

A real supported render, human mask/garment review, multi-angle and
accessory tests, original-resolution PNG equality, privacy and retention review,
and a reviewed renderer integration are still required. Saree draping,
blouse and fabric design are unsupported for generation. No verified badge is
shown. Do not enable a customer-facing endpoint until these gates pass.
