# Starter pack status

The starter pack is included in [`starter-pack/`](starter-pack/). The existing
React/Firebase project is being extended in place. The previous release is
deployed at [arewaah.web.app](https://arewaah.web.app) and pushed to the
existing GitHub repository. The current development batch is prepared for the
existing GitHub remote; Firebase Hosting deployment remains pending.

| Acceptance area | Status | Remaining work |
| --- | --- | --- |
| AW-01 Branding and languages | Implemented | Responsive branding and English, Hindi and Gujarati flows. Native-language and production logo review remain advisable. |
| AW-02 Merchant authorization | Implemented; live owner gate pending | Firestore rules and emulator authorization tests are in place. Current recorded live Firebase check reported the approved account unverified; confirm verification and claim status before publication. |
| AW-03 Catalog | Implemented; live upload not verified | Merchant listing, image validation, optional references, private details, edit and Firebase/Supabase integration are implemented. Live owner-gated upload still needs a controlled test. |
| AW-04 Public share, QR and revoke | Implemented; hosted cross-device test pending | Local/emulator share, QR, edit and revoke flow passed. Public image URLs may remain accessible after a link is revoked. |
| AW-05 Customer and showroom | Implemented | Photo/camera flow, consent, catalog selection, multilingual UI, reset and showroom. Physical-device camera permission check remains. |
| AW-06 AI provider | Local-first adapters prepared; generation honestly unavailable | Provider-neutral contract, FASHN VTON 1.5 and Qwen Image Edit 2509 local research adapters exist. No compatible CUDA model runtime/weights are provisioned or verified. Paid activation is rejected by API startup policy. |
| AW-07 Face/pixel protection | Pixel comparison tested; segmentation quality pending | Exact decoded RGB comparison across protected pixels, PNG round-trip and tamper detection are tested independently. Actual face/head/hair/hand mask coverage needs model-backed diverse review. |
| AW-08 Privacy and limits | Implemented; production review pending | Local API input limits, short-lived scoped jobs, no-store responses, deletion and unavailable-by-default behavior are implemented. Hosted inference privacy, retention and resource isolation require review before activation. |
| AW-09 Handover and build | Existing release deployed; current batch awaits verification | Setup, Firebase, deployment and inference docs exist. Run the current full test/build set before the next release. |

## AI research and provider policy

`notebooks/AreWaah_Local_AI_Benchmark.ipynb` creates synthetic images, runs an
independent strict pixel-lock/tamper test and has optional manual FASHN/Qwen
benchmark cells for an available free Colab or Kaggle GPU. No GPU is rented,
no paid API or key is used, and weights stay in the temporary notebook runtime.
Hugging Face ZeroGPU is optional and is not a blocker for this work. See
[Inference](INFERENCE.md) for model IDs, setup and release gates.

No generated output is fabricated. Before live generation, the exact model
must produce a candidate on a compatible local GPU; mask coverage and garment
quality must be reviewed on representative samples; each delivered image must
pass the protected-pixel comparison; and the resource/privacy gates must pass.
Saree drape, blouse and fabric-design generation remain unsupported.

## Firebase, Supabase and deployment

The project uses only Firebase project `arewaah` for Authentication, Firestore
and Hosting. Supabase Free is used for merchant catalog image storage. Existing
approved rules and provider setup are in place; this task makes no live cloud
changes. The previous Hosting release is live. Merchant publishing still needs
the live verified-email/claim gate and controlled upload/link/revoke test.
Current uncommitted local changes are not deployed.

## Exact blockers and next steps

1. Run the current npm, Python and Firebase emulator test/build commands and
   fix any failures.
2. Resolve any test/build issues, then review the local diff.
3. Verify the approved merchant email and claim status in Firebase; perform the
   previously approved controlled live upload/link/edit/revoke check.
4. For AI: run the notebook on an available compatible free GPU runtime; record
   model revision, GPU/VRAM, errors, latency and human mask/quality findings.
   If no compatible GPU session is available, live generation stays blocked.
5. Provision and test local weights/vision assets on a compatible GPU, then
   configure the local provider and review production resource/privacy controls.
6. Only after tests and release review, deploy Hosting. This development batch
   still needs a commit/push action if the owner wants it published to GitHub.
