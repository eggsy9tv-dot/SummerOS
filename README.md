# Summer OS

Private business workspace for Summer Preloved. Responsive light pastel UI with yellow, purple and pink accents.

This `firebase-auth-migration` branch is an unpublished adapter for Firebase
Authentication. The live Site still runs the original ChatGPT sign-in and
Cloudflare D1/R2 backend. See [MIGRATION.md](MIGRATION.md) before deploying.

## Current workflows

- Products, stock movements, low stock, customer records, orders, packing and Messenger invoices
- Payment proof upload, verification, COD remittances, expense receipts, returns and concerns
- Attendance, fixed salary payroll, payslips, team permissions, reports and audit activity
- Cloudflare D1 for records and R2 for attachments; authenticated employee operations are checked on the server

New Sites are owner private. The first authenticated visitor becomes the owner only while the Site is private and the member table is empty. Add employee emails in **Team & Access** and grant those accounts access to the Site before they can sign in.

For a client review, add their sign-in email as **Client Viewer** in Team & Access, then invite that email in the Site's Share settings. The viewer can inspect operational samples but cannot change records; customer contact details, product capital, payroll, internal notes, and payment proofs are withheld by the API.

The first owner visit loads clearly labeled demonstration data once. Settings can remove all demo records together and prevent automatic reloading. The owner can load them again manually. The cleanup refuses to delete demo products or customers if a real order references them.

## Financial definitions

Sales exclude cancelled and RTS orders and approved refunds. Actual cash received is verified payments plus courier remittances less approved refunds. Outstanding COD subtracts verified down payments and recorded remittances and deductions. Product capital is charged through cost of boxes sold; capital purchase entries and owner withdrawals do not reduce operating profit.

## Development

`npm ci`, `npm run db:generate` after schema changes, then `npm run dev`. Apply pending SQL migrations to local D1 with Wrangler before testing. `npm run build` creates the Sites Worker. The deployed environment has separate data from the local preview.

The initial dashboard and CSV exports load bounded record windows (up to 1,000 orders and 3,000 payments). Server-side aggregate reporting, payable settlement, refund payout state, and courier discrepancy resolution need a later accounting pass before use at large volume.
