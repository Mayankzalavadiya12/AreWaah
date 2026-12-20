# AreWaah
AreWaah

AreyWaah is a mobile-first virtual trial-room pilot. Merchants can prepare
catalog listings and share trial links. Customers can prepare a photo and select
a style. Real AI generation is currently unavailable while the model and
protected-image checks await a real benchmark.

## Quick start

Install Node.js 22, npm, Git and Google Chrome. Open this directory in VS Code
and run

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. The development prompt viewer is at
`/dev/prompt` and is excluded from production. The original documents and brand
assets are in [docs/starter-pack](docs/starter-pack/).

## Local emulator workflow

Install Java 25 for the pinned Firebase CLI. Set `JAVA_HOME` and add its
`bin` directory to `PATH`. Start the emulators in one terminal

```sh
npm run emulators
```

In another terminal

```sh
npm run seed:emulator
npm run dev:emulator -- --port 5174
```

Open the local URL. The emulator banner confirms the isolated environment.
The local-only merchant is `merchant@arewaah.test` with password
`LocalTest123!`. Publish a listing, open its share panel and use the trial
link. Emulator records disappear when the emulator stops. The seed account is
only for local testing.

## Live configuration

The approved Firebase project is `arewaah`. Its Email/Password authentication,
Mumbai Firestore and approved rules are configured. Supabase Free supplies
merchant image storage with Firebase identity. See
[Firebase and catalog storage](docs/FIREBASE.md) for the exact boundaries.

```sh
cp -n .env.example .env.local
```

Enter the public Firebase Web App values, Supabase URL and publishable key.
Never enter a service-role key, password or private key in a `VITE_` variable.
The existing local configuration is ignored by Git. Keep
`VITE_ENABLE_LIVE_WRITES=false` until the owner approves a controlled live
test. Live account creation and catalog operations affect real services.
A verified merchant UID needs separate approval and a trusted admin claim
assignment. Follow the instructions in [Firebase integration](docs/FIREBASE.md).

## Verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:rules
```

The rules tests start isolated emulators and may download their binaries.
Stop other emulators first. For the Chrome workflow, see
[Testing](docs/TESTING.md). Screenshots are in
[docs/screenshots](docs/screenshots/).

For Python checks, install Python 3.12 and run

```sh
python3.12 -m venv inference/.venv
source inference/.venv/bin/activate
python -m pip install -r inference/requirements.lock.txt
python -m pytest -q tests/test_inference_api.py tests/test_vision.py \
  inference/test_providers.py scripts/test_bootstrap_merchant.py
```

The Python API and model research are described in
[Inference](docs/INFERENCE.md). A default local API can be started with
`uvicorn inference.api:app --host 127.0.0.1 --port 8000 --no-access-log`.
It reports generation unavailable until a verified renderer is connected.

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Home and how it works |
| `/try-now` | Personal garment and photo preparation |
| `/try/:slug` | Anonymous active merchant trial |
| `/business`, `/login` | Merchant introduction and authentication |
| `/dashboard`, `/dashboard/profile` | Catalog and private store profile |
| `/dashboard/catalog/new`, `/dashboard/catalog/:id/edit` | Listing editor |
| `/showroom`, `/showroom/:slug` | Fullscreen showroom and reset |
| `/privacy`, `/terms`, `/help` | Information and guidance |
| `/dev/prompt` | Development-only prompt viewer |

## Project structure

```text
src/
  assets/          Brand artwork and licensed photograph
  components/      Layout, icons and image picker
  context/         Language and authentication state
  locales/         English, Hindi and Gujarati
  models/          Catalog types and style labels
  pages/           Application routes
  services/        Firebase, catalog storage and inference client
  styles/          Responsive CSS
  utils/           Image preparation and pixel checks
firebase/          Firestore rules, local Storage rules, Supabase policy
inference/         Python API, job limits, vision and model adapters
research/zerogpu/  Public-example-only Gradio research Space files
scripts/           Emulator seed, Chrome checks and merchant bootstrap
tests/             Unit, authorization and inference tests
docs/              Starter pack, plans, test evidence and runbooks
```

## Build and deployment

```sh
npm run build
npm run preview
```

The output is `dist/`. The Hosting SPA rewrite is in `firebase.json`.
The approved production release is live at
[arewaah.web.app](https://arewaah.web.app). It was built with catalog writes
enabled. Firebase still reports the approved merchant account as unverified,
which blocks its publishing permission. Future Hosting releases require a fresh
release review. Follow [Deployment](docs/DEPLOYMENT.md). Do not deploy rules
through an unrestricted command.

## Project status

See [Starter status](docs/STARTER_STATUS.md) for the acceptance matrix and
[Execution plan](docs/EXECUTION_PLAN.md) for remaining steps. Real model
generation, live merchant upload verification and hosted cross-device checks
remain pending. The approved free Hugging Face research Space was not created
because ZeroGPU hosting requires a verified account older than 30 days. The
account was verified on 20 December 2026; retry after 19 January 2027 if it
remains eligible. No paid upgrade was made.

## GitHub

This checkout retains the history of
[the existing repository](https://github.com/Mayankzalavadiya12/AreWaah).
Use `git status` and `git diff` to review changes. New files are untracked.
Commit and push only after owner approval. No commit or push has been performed.

## Credits

The homepage photograph is by
[Sanjeev Nagaraj on Unsplash](https://unsplash.com/photos/9vBvBSmQTaM), under
the [Unsplash License](https://unsplash.com/license). Brand artwork comes from
the supplied starter pack. Model licenses and limitations are described in
[Inference](docs/INFERENCE.md).
