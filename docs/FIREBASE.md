# Firebase and catalog storage

## Current services

The project is `arewaah`. The registered Web App supplies public SDK configuration
in the ignored `.env.local`. Email/password authentication and the default
Firestore database in Mumbai (`asia-south1`) were enabled with owner approval.
The project remains on Spark. The console confirmed publication of the approved
style update in `firebase/firestore.rules`. A copy of that release is
`firebase/firestore.published-v3.rules`.

The separately approved Supabase Free project AreyWaah
(`rbnliqvuydqpgbobfbhk`, Mumbai) supplies catalog image storage. Firebase
third-party authentication is configured for `arewaah`. The bucket and insert
policy in `firebase/supabase-catalog.sql` were applied in its SQL editor.
See [Supabase Firebase authentication](https://supabase.com/docs/guides/auth/third-party/firebase-auth).
No Firebase Storage, Realtime Database or Cloud Functions were provisioned.
The Firebase Storage rules in this repository support local emulator testing.

## Data and access

| Path | Contents |
| --- | --- |
| `merchants/{uid}` | Private store profile, optional phone and sharing consent |
| `merchants/{uid}/garments/{slug}` | Owner's catalog, image references, styles and optional private details |
| `publicTryLinks/{slug}` | Sanitized active trial metadata |
| `publicShopContacts/{slug}` | Optional phone shared with consent for an active link |

Slugs are 160 random bits. Individual active links are readable without login;
listing is denied. Approved merchants require a verified email and custom claim
`merchant: true`. Catalog and link changes are batched and checked for matching
fields. Revocation disables new link reads. The rules deny deletion and
reactivation. Public contact reads also require current profile consent.

The public `arewaah-catalog` bucket stores merchant garment references under
`merchants/{uid}/catalog/{random}.webp`. Its policy checks the Firebase issuer,
audience, verified email, merchant claim and UID prefix. Inserts cannot overwrite
existing files. Public image URLs can remain accessible after revocation or
withdrawal of contact consent. Failed publishing can leave an orphaned image.
There is no automatic cleanup. Review and approve a cleanup process separately.
Customer portraits never belong in this bucket or Firestore.

## Web configuration

Copy `.env.example` to `.env.local` and use the public web configuration from
Project settings → Your apps in the `arewaah` console. Use the Supabase project's
URL and publishable key. Never put a service-role key, admin private key or
password in a `VITE_` variable. Only `arewaah` is accepted by the app.

`VITE_ENABLE_LIVE_WRITES` is false by default. Enabling it permits real account
and catalog operations. Obtain approval for a live test before enabling it.
The local emulator mode uses isolated services and enables local writes.

## Merchant approval

No live merchant claim has been assigned. Create an account through the app,
verify its email, then approve the specific UID before granting the claim.
The admin script requires the Firebase Admin Python SDK and authorized
Application Default Credentials in a trusted local environment. With local
Google user credentials, set `GOOGLE_CLOUD_QUOTA_PROJECT=arewaah` for the API
request if required. Use a credential
with appropriate Firebase Authentication permissions. Do not share credentials
in chat or place them in the repository.

```sh
source inference/.venv/bin/activate
python scripts/bootstrap_merchant.py --uid APPROVED_UID
# Only after approval of this specific UID
python scripts/bootstrap_merchant.py --uid APPROVED_UID --apply --confirm-uid APPROVED_UID
```

The first command is a read-only eligibility check. The second preserves other
claims and adds `role: authenticated` and `merchant: true`. The script rejects
unverified or disabled accounts and refuses emulator credentials. Sign out and
back in after assignment to refresh the token. If credentials are unavailable,
use a secure authorized administrative environment. Never export a key into the
frontend.

The owner approved the newly registered merchant account, but the latest
server-side check still returned `email_verified: false`. No claim was assigned.
The temporary local Google credential was removed. Verify the latest AreyWaah
email and recheck before granting access.

## Merchant activity

Use the Firebase console collection `merchantAccounts`. The document key is
the Auth UID. Each document has email, verification, disabled and approval
snapshots, creation and last sign-in timestamps, loginCount and imageCount.
The events subcollection records signups, profile snapshots, observed logins
and successful images. The links subcollection counts images by trial slug.
Shop profile fields remain in merchants. Changing the approval snapshot does
not grant access. Publishing still requires a verified merchant claim.

The loopback launcher enables a private SQLite outbox. It activates sync when
the dedicated Google application default credentials exist in
`~/.config/arewaah-gcloud`. Never put these credentials in the workspace.
The CLI's cloud-platform scope is for local development. Use a separate
least-privilege workload identity for a hosted service. Stop the API and
revoke the dedicated login when no longer needed with

```sh
CLOUDSDK_CONFIG="$HOME/.config/arewaah-gcloud" .tools/google-cloud-sdk/bin/gcloud auth application-default revoke
```

While running, the worker scans Auth every five minutes and flushes up to
50 pending events every 30 seconds. Local sign-ins are observed via a verified
Firebase ID token. Retries use the same event ID and transaction. Two sign-ins
in the same second are treated as one. Auth only supplies the latest sign-in
for the initial import or between scans, so the totals are observed counts.
The local dashboard reports this server's history. The console has synced data.
Reopening an image does not increment counts. Anonymous direct previews have
no merchant. The server attributes linked previews to the listing owner.

Firebase Web SDK configuration, network traffic and the signed-in user's
own session remain observable in their browser. Never send admin credentials,
outbox data or another merchant's private events to clients. This checkout
does not deploy Hosting or provision a persistent cloud worker.
