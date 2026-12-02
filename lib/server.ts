import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";

export type Member = { id: string; email: string; name: string; role: string; active: number; permissions: string; salary_rate: number; salary_type: string };
export const db = () => {
  if (!env.DB) throw new Error("Database is not configured");
  return env.DB;
};
export const now = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();
export const money = (v: unknown) => Math.round(Number(v || 0) * 100) / 100;
export const amount = (v: unknown, allowZero = false) => {
  if (allowZero && (v === undefined || v === null || v === "")) return 0;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0) || n > 1000000000) throw new Error("Enter a valid amount.");
  return money(n);
};
export const str = (v: unknown, max = 250) => String(v ?? "").trim().slice(0, max);
export const required = (v: unknown, label: string, max = 250) => {
  const s = str(v, max);
  if (!s) throw new Error(`${label} is required.`);
  return s;
};
export async function member(): Promise<Member | null> {
  const user = await getChatGPTUser();
  if (!user) return null;
  let row = await db().prepare("SELECT * FROM members WHERE lower(email)=lower(?) AND active=1").bind(user.email).first<Member>();
  if (!row) {
    const count = await db().prepare("SELECT count(*) AS n FROM members").first<{n:number}>();
    if (count?.n === 0) {
      await db().prepare("INSERT OR IGNORE INTO members (id,email,name,role,active,permissions,salary_type,salary_rate,created_at) VALUES (?,?,?,?,1,'[]','daily',0,?)")
        .bind(uid(), user.email.toLowerCase(), user.displayName, "Owner", now()).run();
      row = await db().prepare("SELECT * FROM members WHERE lower(email)=lower(?) AND active=1").bind(user.email).first<Member>();
    }
  }
  return row ?? null;
}
export const allowed = (m: Member, scope: string) => {
  if (m.role === "Owner") return true;
  const base: Record<string,string[]> = {
    Admin: ["dashboard","orders","customers","payments","cod","returns","concerns","reports"],
    "Live Seller": ["dashboard","inventory-read","orders","reports"],
    Warehouse: ["dashboard","inventory","orders-read","returns-read"],
    Accounting: ["dashboard","payments","cod","expenses","reports","returns-read"],
    "Client Viewer": ["dashboard","orders-read","inventory-read","customers-read","payments-read","cod-read","returns-read","reports-read"],
  };
  return (base[m.role] || []).includes(scope) || (JSON.parse(m.permissions || "[]") as string[]).includes(scope);
};
export const bad = (message: string, status = 400) => Response.json({error:message},{status});
export const audit = (actor: string, action: string, target: string, detail = "") =>
  db().prepare("INSERT INTO audit (id,actor,action,target,detail,created_at) VALUES (?,?,?,?,?,?)")
    .bind(uid(),actor,action,target,detail,now());
export const oneOf = (value: unknown, choices: string[], label: string) => {
  const s = String(value);
  if (!choices.includes(s)) throw new Error(`Invalid ${label}.`);
  return s;
};
