# Summer OS handover to GitHub and Firebase

## Source of truth

This repository starts from the published Summer OS source at commit `a2f37af`.
The currently published site still uses ChatGPT Sites for access control and
Cloudflare D1/R2 for records and attachments. Copying this code to GitHub does
not change the live site or move its data.

## Target project

- GitHub: `eggsy9tv-dot/SummerOS` (private)
- Firebase project: `summeros`, owned by `eggsy9tv@gmail.com`
- Firebase plan: Spark; do not upgrade it automatically.

## Migration boundary

The current Next/Vinext application needs a server for `/api/state`,
`/api/action`, and `/api/file`. Firebase Hosting on Spark can host a static
front end, but cannot run that server. Firestore and Firebase Authentication
can support the new front end; Cloud Storage for Firebase requires Blaze for
attachments. Direct Firestore writes also cannot safely replace every
server-side financial and inventory transaction without a careful redesign
of transactions and Security Rules.

To preserve the complete feature set on Spark, the deployable target needs a
separately owned server and attachment store, such as Cloudflare Workers,
D1, and R2, plus Firebase Authentication and optional Firebase Hosting. The
owner of those services must control the account and deployment credentials.

## Safe cutover checklist

1. Preserve the existing published site until the replacement is verified.
2. Authenticate the Firebase CLI to `eggsy9tv@gmail.com` and GitHub CLI to
   `eggsy9tv-dot`; never commit CLI tokens or service-account keys.
3. Create or identify the backend account under the eventual owner's control.
4. Adapt the server to verify Firebase ID tokens and enforce existing roles.
5. Register a Firebase web app and connect the front end to its public config.
6. Move D1 records and R2 attachments only through a reviewed private export,
   excluding labeled demo records if the owner wishes.
7. Test every workflow, role, mobile layout, and reports against test records.
8. Deploy the replacement, verify sign-in/sign-out and live data, then cut over
   the client URL. Remove old access only after the data is reconciled.

## In-progress Firebase sign-in adapter

The `firebase-auth-migration` branch changes the API to verify Firebase ID
tokens and adds email/password or Google sign-in to the UI. It is not deployed.
The Firebase web app's public `NEXT_PUBLIC_FIREBASE_API_KEY` and
`NEXT_PUBLIC_FIREBASE_APP_ID` must be supplied at build time, and the site's
domain must be authorized for Google sign-in. Only verified accounts can read
the API. The original production Site remains unchanged while this is tested.

The Firebase project ID and web configuration are public identifiers; account
credentials, service-account keys, user records, and proofs are private.
