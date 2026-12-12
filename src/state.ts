import type { User } from "firebase/auth";
import { collection, doc, getDoc, getDocs, onSnapshot, query, where, type Query, type Unsubscribe } from "firebase/firestore";
import { firestore } from "../app/firebase-client";
import { can, ownerEmail, type Member } from "./permissions";
import { isUsernameEmail } from "./username";

type Row = Record<string, any>;
export type WorkspaceState = Record<string, any>;
const c = (name: string) => collection(firestore, name);
const by = (name: string, field: string, value: string) => query(c(name), where(field, "==", value));
const rows = (snapshot: { docs: Array<{ data(): Row }> }) => snapshot.docs.map(d => d.data());

export async function getMember(user: User): Promise<Member> {
  if ((!user.emailVerified && !isUsernameEmail(user.email)) || !user.email) throw Error("Verify your email first.");
  const email = user.email.toLowerCase();
  if (email === ownerEmail) return {id: email, email, name: user.displayName || email, role: "Owner", active: 1, permissions: "[]", salary_type: "daily", salary_rate: 0};
  const found = await getDoc(doc(firestore, "members", email));
  if (!found.exists() || !found.data().active) throw Error("Access is restricted. Ask the owner to add your account.");
  return found.data() as Member;
}

function visibleQueries(m: Member): Record<string, Query> {
  const owner = m.role === "Owner" || m.role === "Super Admin";
  const orderAccess = can(m, "orders") || can(m, "orders-read") || m.role === "Accounting";
  const available: Record<string, Query> = {};
  const use = (key: string, name = key) => { available[key] = c(name); };
  if (can(m, "inventory") || can(m, "inventory-read") || can(m, "orders") || m.role === "Accounting") use("products");
  if (owner) { use("productCosts", "product_costs"); use("stockMoves", "stock_moves"); }
  if (owner || can(m,"payroll")) use("members");
  else if (can(m,"inventory")) use("stockMoves", "stock_moves");
  if (can(m,"customers") || can(m,"orders") || m.role === "Warehouse") use("customers");
  else if (m.role === "Client Viewer" || m.role === "Accounting") use("customers", "customer_names");
  if (orderAccess) {
    available.orders = m.role === "Client Viewer" ? c("order_summaries") : m.role === "Live Seller" ? by("orders", "seller", m.email) : c("orders");
    use("items", "order_items");
    if (m.role !== "Client Viewer") available.reservations = m.role === "Live Seller" ? by("reservations", "seller", m.email) : c("reservations");
  }
  if (can(m,"payments") || m.role === "Live Seller") use("payments");
  if (can(m,"cod")) use("cod");
  if (can(m,"cod")) use("remittances");
  if (owner) use("expenses");
  else if (can(m,"expenses")) available.expenses = by("expenses", "kind", "expense");
  if (owner) use("attendance");
  else available.attendance = can(m,"payroll") ? c("attendance") : by("attendance", "member_id", m.id);
  if (owner || can(m,"payroll")) use("payroll");
  else if (m.role !== "Client Viewer") available.payroll = by("payroll", "member_id", m.id);
  if (m.role !== "Client Viewer" && (can(m,"returns") || can(m,"returns-read"))) use("returns");
  if (can(m,"concerns")) use("concerns");
  if (owner) use("audit");
  else if (m.role === "Warehouse") available.audit = by("audit", "action", "order.packed");
  if (owner) { use("passwordRequests","password_requests"); use("accessRequests","access_requests"); }
  if (owner) use("tasks");
  else if (can(m,"tasks")) available.tasks = by("tasks","assignee",m.email);
  if (can(m,"orders")) use("settings");
  return available;
}

function assemble(m: Member, data: Record<string, Row[]>): WorkspaceState {
  const result: WorkspaceState = { me: {...m, permissions: JSON.parse(m.permissions || "[]")}, serverTime: new Date().toISOString() };
  for (const key of ["products","stockMoves","customers","orders","reservations","items","payments","cod","remittances","expenses","members","attendance","payroll","returns","concerns","audit","settings","tasks","passwordRequests","accessRequests"]) result[key] = data[key] || [];
  if (m.role === "Owner" || m.role === "Super Admin") {
    const root = {id:ownerEmail,email:ownerEmail,name:"Owner",role:"Owner",active:1,permissions:"[]",salary_type:"daily",salary_rate:0};
    result.members = [m, ...(m.role === "Super Admin" ? [root] : []), ...result.members.filter((person: Member) => person.email !== m.email && person.email !== ownerEmail)];
    const cost = new Map((data.productCosts || []).map(p => [p.id, Number(p.capital || 0)]));
    result.products = result.products.map((p: Row) => ({...p, capital: cost.get(p.id) || 0}));
    result.items = result.items.map((i: Row) => ({...i, capital: cost.get(i.product_id) || 0}));
    result.orders = result.orders.map((o: Row) => ({...o, capital: result.items.filter((i: Row) => i.order_id === o.id).reduce((s: number, i: Row) => s + i.capital * i.quantity, 0)}));
  }
  return result;
}

export async function readState(user: User): Promise<WorkspaceState> {
  const m = await getMember(user);
  const entries = await Promise.all(Object.entries(visibleQueries(m)).map(async ([name,q]) => [name, rows(await getDocs(q))] as const));
  return assemble(m, Object.fromEntries(entries));
}

export function listenState(user: User, update: (s: WorkspaceState) => void, fail: (e: Error) => void): Unsubscribe {
  let cancelled = false;
  const listeners: Unsubscribe[] = [];
  void getMember(user).then(m => {
    if (cancelled) return;
    const data: Record<string, Row[]> = {};
    const queries = Object.entries(visibleQueries(m));
    const ready = new Set<string>();
    if (!queries.length) { update(assemble(m, data)); return; }
    for (const [name,q] of queries) listeners.push(onSnapshot(q, snapshot => {
      data[name] = rows(snapshot);
      ready.add(name);
      if (!cancelled && ready.size === queries.length) update(assemble(m, data));
    }, error => { if (!cancelled) fail(error); }));
  }).catch(fail);
  return () => { cancelled = true; listeners.forEach(unsub => unsub()); };
}
