# Summer OS on Firebase Spark

The Firebase deployment is a static Vite web app on Firebase Hosting, with
Firebase Authentication and Firestore Standard for records and realtime updates.
The owner's PC is only a development machine; it is not a production server.
The Firebase project is `summeros`, owned by `eggsy9tv@gmail.com`. The intended
source repository is the private `eggsy9tv-dot/SummerOS` repository.

## Build and deploy

Run `npm ci`, `npm run build:firebase`, then
`firebase deploy --only firestore:rules,hosting --project summeros` using the
owner's Firebase CLI account. `firebase-dist` is the generated hosting output.
Do not deploy the older Next/Vinext Cloudflare worker from this branch.

The owner email is permitted to bootstrap without a `members` document, but
its Firebase Auth email must be verified. A verified, active Super Admin member
has full business access while the original Owner account remains separate.
Employees may register a username/password without an email address, then the
owner assigns that username, or continue using a verified email account. Firebase Auth
accounts can be registered from the sign-in screen; registering alone grants no
business access. Each role's Firestore access is enforced by `firestore.rules`,
including a Client Viewer role with sanitized order and customer snapshots.

## Spark limits and accounting boundaries

Proofs of payment, receipts, and return media cannot be uploaded on Spark with
Cloud Storage for Firebase. Upload controls should show a clear unavailable
message. These files are not silently saved elsewhere. No courier integration
or paid Firebase Functions are part of this deployment.

Product capital is held in owner-only `product_costs`; sales and actual verified
payments are separate from outstanding COD. Firestore transactions coordinate
stock changes with order creation, but financial and stock rules should receive
an additional independent security review before broad production use.

The existing ChatGPT Sites app and its D1/R2 data remain untouched. Sample data
can be inserted and cleared in the new app by the owner. Do not treat that
sample set as a migration of real customer records or attachments.

## Release checks

Verify both sign-in and sign-out, owner and staff permissions, invoice and
inventory transactions, COD reconciliation, payroll visibility, mobile layout,
and exports with test records. Keep the existing URL available until the owner
has reviewed the new site and any necessary records have been reconciled.
