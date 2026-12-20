# Testing

Checks run on 20 December 2026

- TypeScript, ESLint, seven Vitest tests and the Vite production build passed.
- Twelve Python tests passed across inference, vision, provider and claim helpers.
- Firestore and Storage emulator authorization tests passed, including denied
  cross-tenant operations, deletion, invalid references and revocation.
- Chrome route checks passed at 360, 390, 768 and 1440 pixels.
  A local emulator workflow passed account creation, verification-email resend,
  sign-in, profile, listing preview, publish, QR, public inquiry, edit and revoke.
- Production npm dependency audit reported zero vulnerabilities. The full
  development dependency audit reported moderate advisories in CLI tooling.

The emulator tests can print expected permission-denied errors. They do not
exercise the live project. Real uploads, hosted links, camera permissions on
physical devices and model output remain unverified.

## Commands

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm run test:rules
source inference/.venv/bin/activate
python -m pytest -q tests/test_inference_api.py tests/test_vision.py \
  inference/test_providers.py scripts/test_bootstrap_merchant.py
```

The current Firebase CLI requires Java 25. Install a compatible JDK and set
`JAVA_HOME` and `PATH` in the terminal. The first emulator run downloads
Firebase emulator binaries. Stop other emulators using the same ports first.

## Chrome workflow

Start the isolated emulators with `npm run emulators`. In another terminal
run `npm run seed:emulator` followed by `npm run dev:emulator -- --port 5174`.
Then run

```sh
TEST_EMULATOR_WORKFLOW=1 APP_URL=http://127.0.0.1:5174 npm run test:chrome
```

This uses a synthetic local test account and catalog fixture. It creates and
revokes an emulator record. Set `CHROME_PATH` to the installed Chrome executable
if needed. For a non-emulator route smoke test, start `npm run dev` and run
`npm run test:chrome`. Screenshots are saved in [screenshots](screenshots/).
No live Firebase data is written by the emulator workflow.
