# Deployment guidance

The approved build was deployed to [arewaah.web.app](https://arewaah.web.app).
Real AI generation remains disabled. The deployed production build was compiled
with live catalog writes enabled after explicit approval.

1. Confirm the target remains `arewaah` and review the live Firebase Hosting
   site before each future release.
2. Keep the public Firebase and Supabase build configuration current. The
   deployed bundle currently allows account and catalog writes.
3. Verify the merchant email in Firebase and grant the owner approved claim
   using [the trusted bootstrap process](FIREBASE.md).
4. Run [the full test set](TESTING.md), inspect the build and deploy Hosting only
   with a fresh release approval.

```sh
VITE_ENABLE_LIVE_WRITES=true npm run build
npx firebase deploy --only hosting --project arewaah
```

A Hosting deployment can replace the live site release. The command above does
not deploy Firestore or Storage rules. Live writes are enabled by this build
command, so use it only for an approved release.
[Firebase Hosting quickstart](https://firebase.google.com/docs/hosting/quickstart)

Verify direct navigation to `/try/:slug`, authentication, a merchant upload,
QR sharing and revocation in a separate browser or device. Camera access
requires HTTPS or localhost. A localhost QR code cannot be opened on another
device. Use the deployed HTTPS origin for real sharing. Public catalog images
can remain accessible by URL after revocation.

Do not configure a public inference endpoint until the gates in
[Inference](INFERENCE.md) pass. Review privacy, retention, provider licenses and
cost limits before any customer image leaves the browser. Git commits and
pushes require separate approval.
