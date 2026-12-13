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

**Orders and reservations** share one payment history. Orders can be edited
before shipment; only the difference in quantities is deducted or returned.
Held reservations can be edited, including their products, quantities, customer,
channel, charges, notes and ETA. Confirmation creates one linked order and
carries all deposits across, including pending verification. Repeating a
confirmation does not deduct stock or create sales a second time. Confirmed
reservations display the current linked order and provide payment entry.

Reservations allow zero-stock advance orders: available boxes are held now;
missing boxes must be received before confirmation. Cancellation releases only
held boxes. Reservations with payments must be confirmed and handled through
the order refund/cancellation flow. Existing records without balance counters
are adopted when edited or when payments are recorded/reviewed.

**Split Payment** accepts up to five entries using Cash, GCash or Bank transfer.
Each method is recorded once in Payments and awaits verification. Total paid
and remaining balance use verified receipts; pending amounts are shown separately
and reduce the displayed balance available to encode. Excess receipts remain allowed. A stable
submission ID protects creation/payment retries after a lost network response.
COD remittances remain separate and reduce outstanding courier collections.

**Collectibles** lists Orders with the **Pay later** arrangement. Releasing boxes
creates one sale and stock deduction, visible in both Orders and Collectibles.
Release date, due date and remarks are editable. Payments use the existing
Payments ledger; there is no second collection or duplicate sale. The tab
shows customer, products/box quantities, total, paid, balance, methods and
Unpaid/Partially Paid/Fully Paid/Overdue status, plus total outstanding balances.
Cancelled/RTS orders are excluded. A fully paid account is never overdue.

**Inventory and reporting**: Owner/Super Admin see live Total Inventory Cost
(available stock × capital), profit per item and total potential profit.
Incoming fields are removed from forms, tables and exports; the legacy stored
field remains for compatibility. Performance groups boxes sold by sales channel
and item code, excluding cancelled/RTS orders and freebies. Orders have date and
status filters, and date sorting. Shipment entry accepts one distinct tracking
number per box. Concerns use a standalone Facebook name and complaint field;
older concern records remain readable.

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

## Revision checks

Run `npm run test:unit`, `npm run test:ui`, `npx tsc --noEmit`, and `npm run build:firebase`.
The UI suite renders the production workspace with in-memory records and checks
the requested forms, columns, filters, balances, screenshot changes and role
restrictions. It never connects to production services.
With Java 21+ installed, `npm run test:firestore` starts local Auth/Firestore
emulators and runs the existing permissions/auth suite plus the commerce
transaction regressions. No production records or login credentials are used.
Deploy Hosting **and** Firestore rules together after these checks.

### Payment corrections and excess receipts

Payments can exceed the order balance, including initial/split payments and reservation deposits. The full receipt is retained; remaining balance is floored at zero and the excess is shown as an overpayment. Actual cash received includes the receipt; sales and profit continue to use the order total. Overpayments are informational until the business records any refund separately; they are not automatically transferred to another order or returned.

Users with Payments access can edit an existing payment amount, method, reference and receipt date/time. A reason is required. Status stays Pending, Verified or Rejected; a verified correction updates the existing order/reservation counters and summary immediately. Each correction logs original/new values and the editor. Revision checks reject stale edits; request IDs make retries idempotent. No new sale, receipt or inventory movement is created by an edit. COD expectations are floored at prior settlements and never become negative. Fully blank split rows are ignored, while partially entered rows still require valid payment details.

Split payment rows each have their own receipt date and time (Asia/Manila), including order creation, reservation deposits and additional/collectible payments. The Payments ledger and date-filtered cash reports use each receipt timestamp. Older request payloads with one shared timestamp remain supported; explicit invalid or future per-row dates are rejected.
