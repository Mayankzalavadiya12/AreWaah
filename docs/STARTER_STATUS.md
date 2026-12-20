# Starter pack status

The original [starter pack](starter-pack/) is included for reference. Its
requirements are tracked below. A controlled pilot is still awaiting the
release gates. No paid services, Git commits or pushes were made.

| Acceptance area | Status | Evidence or remaining work |
| --- | --- | --- |
| AW-01 Branding | Implemented and checked | Responsive branding, favicon, three languages and routes. Production vector tracing and native-language review remain advisable. |
| AW-02 Merchant authorization | Implemented and emulator-tested | Verified merchant claim and ownership checks. Live merchant approval and real upload remain pending. |
| AW-03 Catalog | Implemented and emulator-tested | Image validation, preview, type/style selection, optional references and private details, share links and QR. Live Supabase upload untested. |
| AW-04 Public sharing | Implemented and emulator-tested | Anonymous link, edit and revoke passed in Chrome locally. Separate-device hosted test pending. Public image URLs persist after revocation. |
| AW-05 Customer flow | Implemented | Upload, camera controls, style options, consent and reset. Real device camera permission checks remain pending. |
| AW-06 Provider | Adapter implemented; live render blocked | FASHN Try-On Max server adapter now uses private in-memory inputs and base64 output. Mock API tests pass. User says a FASHN key/credits are available but the local ignored env file is still empty. A synthetic output and mask still need human review before enabling the paid renderer. |
| AW-07 Preservation | Implemented and unit-tested | MediaPipe proposal, conservative mask, alignment checks and exact PNG protected-region comparison. Human coverage and real output validation remain pending. |
| AW-08 Privacy | Implemented and unit-tested | Scoped job tokens, expiration, deletion, limits, in-memory handling and disabled default renderer. Production hardening and privacy review remain pending. |
| AW-09 Handover | Local checks passed | Typecheck, lint, unit tests, Python tests, build, rules and local Chrome workflow passed. Hosting and live verification pending. |

## Additional scope

Saree drape, blouse and fabric-design controls are available for catalog
selection. Their real generation requires separate model and quality validation.
The FASHN adapter accepts ready-made categories as research candidates.
No successful verified generation is claimed. The default API reports generation
unavailable. Showroom fullscreen, carousel and session reset are implemented.
WhatsApp inquiry shares text and a link after a merchant opts in.

Analytics, subscriptions, payments, bulk catalog, native apps and advanced video
remain later-stage work as specified in the starter pack.

## Cloud state

Firebase `arewaah` has Email/Password, a registered web app, Mumbai Firestore
and the approved published rules. Supabase Free has the catalog bucket and
Firebase third-party identity configuration. No customer photos were uploaded
for testing. The production write switch is off locally. The owner approved
the newly registered merchant UID. The latest server check still reported
its email unverified, so no merchant claim was assigned.
Hosting is deployed at [arewaah.web.app](https://arewaah.web.app) with live
catalog writes enabled. Chrome route checks passed against it. The merchant
verification gate still blocks publication. No Hugging Face Space was created,
and no Hugging Face billing upgrade or credits were activated. Current
ZeroGPU rules require a verified personal account older than 30 days; this
account was verified on 20 December 2026. The local public-example-only Space
template now omits platform-managed Gradio/Spaces pins. Hosting should be
retried after 19 January 2027 if the account remains eligible.

## Release gates

1. Complete Firebase email verification and assign the already approved merchant claim.
2. Perform the approved controlled live upload, link, edit and revoke test.
3. Create/provide a FASHN API key with credits; run one synthetic Try-On Max
   request, review its mask overlay and garment output, then enable only the
   reviewed backend configuration.
4. Provision a private Python API host and server secret. Firebase Hosting
   currently serves only the React frontend; it does not host the inference API.
5. Review provider privacy/retention and verify valid hosted customer flow,
   camera permissions, deletion and link revocation from a separate device.
