# Summer OS

Private business workspace for Summer Preloved. The new deployment uses Firebase
Hosting, Authentication and Firestore on the Firebase Spark plan. The existing
ChatGPT Sites application remains online separately until this deployment and
its data are reviewed. See [MIGRATION.md](MIGRATION.md) for the cutover notes.

## Run and deploy

Install dependencies with `npm ci`. Build the static app with
`npm run build:firebase`; this produces `firebase-dist`. Deploy the app and its
Firestore Security Rules with
`firebase deploy --only firestore:rules,hosting --project summeros` while
signed into the owner's Firebase account. Firebase hosts the web app and
database; no computer needs to stay on.

The first owner is the verified Firebase Auth account `eggsy9tv@gmail.com`.
Add employees under **Team & Access** using their exact sign-in email. A new
sign-up needs email verification and the owner's assigned role before it gains
workspace access. A Client Viewer sees limited operational details without
contact information, capital, or payroll. The owner can insert and clear a
clearly labeled sample dataset in Settings.

## Accounting and plan limits

Sales, verified payments and outstanding COD are separate totals. Cancelled
orders, approved refunds, courier deductions, capital entries and payroll are
handled separately. Fixed salaries do not depend on time clock duration.

On Spark, Firebase Storage uploads are unavailable, so proof of payment,
receipt and return evidence files are not collected. The app displays this
limitation by each affected form. CSV exports work locally in the browser;
print views can be saved as PDF. See [MIGRATION.md](MIGRATION.md) for validation
and remaining production review work.

Run Firestore rules tests using an available Java runtime and
`firebase emulators:exec --only firestore --project summeros-rules-test 'node tests/firestore-rules.mjs'`.
