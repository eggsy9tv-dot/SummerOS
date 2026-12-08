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
Employees can register a username and password without Gmail, then the owner
assigns that username in **Team & Access**. Existing email accounts still work
and require email verification. Registration never grants business access.
Username accounts use a reserved, non-deliverable Auth address internally, so
Firebase email password-reset links cannot reach them. If a username password
is lost, the employee registers a new username; the owner deactivates the old
account and assigns the new one. A Client Viewer sees limited operational details without
contact information, capital, or payroll. The owner can insert and clear a
clearly labeled sample dataset in Settings.

**Reservations** support advance orders even with zero available stock. Any
available boxes are held immediately; missing boxes remain awaiting stock.
Staff can set an ETA or mark the release date as pending and update it later.
Before conversion to an order, missing boxes must be received into inventory;
conversion deducts only those boxes and never deducts held boxes twice.
Cancellation releases only boxes that were held. Optional down payments appear
in Payments for review and carry into the converted order. Reservations stay
outside sales until confirmed. Reservations with a pending or verified down
payment must be converted and handled through the order refund flow.

`andreaalexiscalope@gmail.com` is assigned **Super Admin**. Super Admin has the
same business module and approval access as Owner, including capital, profit,
payroll, and team permissions. The original Owner account stays separate.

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
