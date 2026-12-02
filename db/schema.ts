import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
const id = () => text("id").primaryKey();
const created = () => text("created_at").notNull();
export const members = sqliteTable("members", {
  id: id(), email: text("email").notNull().unique(), name: text("name").notNull(),
  role: text("role").notNull(), active: integer("active").notNull().default(1),
  permissions: text("permissions").notNull().default("[]"), salaryType: text("salary_type").default("daily"),
  salaryRate: real("salary_rate").notNull().default(0), createdAt: created(),
});
export const products = sqliteTable("products", {
  id: id(), code: text("code").notNull().unique(), name: text("name").notNull(),
  category: text("category").notNull().default("General"), supplier: text("supplier").notNull().default(""),
  capital: real("capital").notNull().default(0), price: real("price").notNull().default(0),
  stock: integer("stock").notNull().default(0), incoming: integer("incoming").notNull().default(0),
  lowAt: integer("low_at").notNull().default(5), isFreebie: integer("is_freebie").notNull().default(0), createdAt: created(),
});
export const stockMoves = sqliteTable("stock_moves", {
  id: id(), productId: text("product_id").notNull(), quantity: integer("quantity").notNull(),
  kind: text("kind").notNull(), reference: text("reference"), note: text("note"),
  actor: text("actor").notNull(), createdAt: created(),
});
export const customers = sqliteTable("customers", {
  id: id(), name: text("name").notNull(), facebook: text("facebook").notNull().default(""),
  phone: text("phone").notNull().default(""), address: text("address").notNull().default(""),
  restricted: integer("restricted").notNull().default(0), notes: text("notes").notNull().default(""), createdAt: created(),
});
export const orders = sqliteTable("orders", {
  id: id(), ref: text("ref").notNull().unique(), customerId: text("customer_id").notNull(),
  channel: text("channel").notNull().default("Direct PM"), paymentMode: text("payment_mode").notNull().default("GCash"),
  status: text("status").notNull().default("Confirmed"), seller: text("seller").notNull().default(""),
  shippingFee: real("shipping_fee").notNull().default(0), discount: real("discount").notNull().default(0),
  total: real("total").notNull().default(0), capital: real("capital").notNull().default(0),
  tracking: text("tracking").notNull().default(""), courier: text("courier").notNull().default(""),
  shippedAt: text("shipped_at"), deliveredAt: text("delivered_at"),
  stockRestored: integer("stock_restored").notNull().default(0), notes: text("notes").notNull().default(""), createdAt: created(),
});
export const orderItems = sqliteTable("order_items", {
  id: id(), orderId: text("order_id").notNull(), productId: text("product_id").notNull(),
  name: text("name").notNull(), code: text("code").notNull(), quantity: integer("quantity").notNull(),
  price: real("price").notNull(), capital: real("capital").notNull(), freebie: integer("freebie").notNull().default(0),
});
export const payments = sqliteTable("payments", {
  id: id(), orderId: text("order_id").notNull(), amount: real("amount").notNull(),
  method: text("method").notNull(), status: text("status").notNull().default("Pending"),
  reference: text("reference").notNull().default(""), proofKey: text("proof_key"),
  verifiedBy: text("verified_by"), createdAt: created(),
});
export const cod = sqliteTable("cod", {
  id: id(), orderId: text("order_id").notNull().unique(), expected: real("expected").notNull().default(0),
  dueAt: text("due_at"), remarks: text("remarks").notNull().default(""),
});
export const remittances = sqliteTable("remittances", {
  id: id(), codId: text("cod_id").notNull(), amount: real("amount").notNull(),
  deduction: real("deduction").notNull().default(0), reference: text("reference").notNull().default(""),
  proofKey: text("proof_key"), date: text("date").notNull(), actor: text("actor").notNull(), createdAt: created(),
});
export const expenses = sqliteTable("expenses", {
  id: id(), date: text("date").notNull(), category: text("category").notNull(),
  description: text("description").notNull(), amount: real("amount").notNull(),
  kind: text("kind").notNull().default("expense"), receiptKey: text("receipt_key"), actor: text("actor").notNull(), createdAt: created(),
});
export const attendance = sqliteTable("attendance", {
  id: id(), memberId: text("member_id").notNull(), date: text("date").notNull(),
  status: text("status").notNull(), timeIn: text("time_in"), timeOut: text("time_out"),
  corrected: integer("corrected").notNull().default(0), approvedBy: text("approved_by"), note: text("note"), createdAt: created(),
});
export const payroll = sqliteTable("payroll", {
  id: id(), memberId: text("member_id").notNull(), periodStart: text("period_start").notNull(),
  periodEnd: text("period_end").notNull(), base: real("base").notNull(), bonus: real("bonus").notNull().default(0),
  incentive: real("incentive").notNull().default(0), advance: real("advance").notNull().default(0),
  deduction: real("deduction").notNull().default(0), net: real("net").notNull(),
  releasedAt: text("released_at"), createdAt: created(),
});
export const returns = sqliteTable("returns", {
  id: id(), orderId: text("order_id").notNull(), kind: text("kind").notNull(),
  reason: text("reason").notNull(), amount: real("amount").notNull().default(0),
  shippingCost: real("shipping_cost").notNull().default(0), status: text("status").notNull().default("Pending"),
  inventoryRestored: integer("inventory_restored").notNull().default(0), evidenceKey: text("evidence_key"),
  note: text("note").notNull().default(""), approvedBy: text("approved_by"), createdAt: created(),
});
export const concerns = sqliteTable("concerns", {
  id: id(), customerId: text("customer_id"), orderId: text("order_id"),
  description: text("description").notNull(), status: text("status").notNull().default("Open"), createdAt: created(),
});
export const audit = sqliteTable("audit", {
  id: id(), actor: text("actor").notNull(), action: text("action").notNull(),
  target: text("target").notNull(), detail: text("detail").notNull().default(""), createdAt: created(),
});
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(), value: text("value").notNull(),
});
