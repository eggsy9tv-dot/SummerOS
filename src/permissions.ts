export type Member = { id: string; email: string; name: string; role: string; active: number; permissions: string; salary_type: string; salary_rate: number };
export const ownerEmail = "eggsy9tv@gmail.com";
const base: Record<string, string[]> = {
  Admin: ["dashboard", "orders", "customers", "payments", "cod", "returns", "concerns", "reports"],
  "Live Seller": ["dashboard", "inventory-read", "orders", "reports"],
  Warehouse: ["dashboard", "inventory", "orders-read", "returns-read"],
  Accounting: ["dashboard", "payments", "cod", "expenses", "reports", "returns-read"],
  "Client Viewer": ["dashboard", "orders-read", "inventory-read", "customers-read", "payments-read", "cod-read", "returns-read", "reports-read"],
};
export function can(m: Member, scope: string) {
  if (m.role === "Owner") return true;
  const extra = JSON.parse(m.permissions || "[]") as string[];
  return (base[m.role] || []).includes(scope) || extra.includes(scope);
}
export const required = (v: unknown, label: string, max = 250) => {
  const s = String(v ?? "").trim().slice(0, max);
  if (!s) throw Error(`${label} is required.`);
  return s;
};
export const str = (v: unknown, max = 250) => String(v ?? "").trim().slice(0, max);
export const money = (v: unknown) => Math.round(Number(v || 0) * 100) / 100;
export const amount = (v: unknown, allowZero = false) => {
  const n = Number(v || 0);
  if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0) || n > 1e9) throw Error("Enter a valid amount.");
  return money(n);
};
export const qty = (v: unknown, allowNegative = false) => {
  const n = Number(v);
  if (!Number.isInteger(n) || Math.abs(n) > 1e6 || (!allowNegative && n < 0)) throw Error("Enter a valid quantity.");
  return n;
};
export const choice = (v: unknown, options: string[], label: string) => {
  const s = String(v || "");
  if (!options.includes(s)) throw Error(`Invalid ${label}.`);
  return s;
};
