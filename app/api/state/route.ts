import { allowed, bad, db, member } from "@/lib/server";
import { seedDemoData } from "@/lib/demo";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const user = await member(request);
  if (!user) return bad("Access is restricted. Ask the owner to add your account.", 403);
  if (user.role === "Owner") await seedDemoData(user.email, true);
  const q = async (sql: string) => (await db().prepare(sql).all()).results;
  const can = (scope: string) => allowed(user, scope);
  const rawOrders = can("orders") || can("orders-read") ? await q("SELECT * FROM orders ORDER BY created_at DESC LIMIT 1000") : [];
  const rawItems = rawOrders.length ? await q("SELECT * FROM order_items ORDER BY rowid DESC LIMIT 3000") : [];
  const orders = user.role === "Live Seller" ? rawOrders.filter((o:any)=>o.seller===user.email) : rawOrders;
  const items = rawItems.filter((i:any)=>orders.some((o:any)=>o.id===i.order_id)).map((i:any)=>user.role==="Owner"?i:(({capital,...rest}:any)=>rest)(i));
  const rawPayments = can("payments") || can("payments-read") || can("orders") ? await q("SELECT * FROM payments ORDER BY created_at DESC LIMIT 3000") : [];
  const scopedPayments = user.role === "Live Seller" ? rawPayments.filter((p:any)=>orders.some((o:any)=>o.id===p.order_id)) : rawPayments;
  const payments = user.role==="Client Viewer" ? scopedPayments.map((p:any)=>({id:p.id,order_id:p.order_id,amount:p.amount,method:p.method,status:p.status,created_at:p.created_at})) : scopedPayments;
  const rawCod = can("cod") || can("cod-read") ? await q("SELECT * FROM cod") : [];
  const cod = user.role==="Client Viewer" ? rawCod.map((c:any)=>({id:c.id,order_id:c.order_id,expected:c.expected,due_at:c.due_at})) : rawCod;
  const rawRemittances = can("cod") || can("cod-read") ? await q("SELECT * FROM remittances ORDER BY created_at DESC LIMIT 3000") : [];
  const remittances = user.role==="Client Viewer" ? rawRemittances.map((r:any)=>({id:r.id,cod_id:r.cod_id,amount:r.amount,deduction:r.deduction,date:r.date,created_at:r.created_at})) : rawRemittances;
  const expenses = user.role==="Owner" ? await q("SELECT * FROM expenses ORDER BY created_at DESC LIMIT 3000") : can("expenses") ? await q("SELECT * FROM expenses WHERE kind='expense' ORDER BY created_at DESC LIMIT 3000") : [];
  return Response.json({
    me: {id:user.id,name:user.name,email:user.email,role:user.role,permissions:JSON.parse(user.permissions||"[]")},
    products: can("inventory") || can("inventory-read") || can("orders") ? (await q("SELECT * FROM products ORDER BY name")).map((p:any)=>user.role==="Owner"?p:(({capital,...rest}:any)=>rest)(p)) : [],
    stockMoves: can("inventory") ? await q("SELECT * FROM stock_moves ORDER BY created_at DESC LIMIT 500") : [],
    customers: can("customers") || can("customers-read") || can("orders") || can("orders-read") ? (await q("SELECT * FROM customers ORDER BY created_at DESC LIMIT 1000")).map((c:any)=>user.role==="Client Viewer"?{id:c.id,name:c.name,restricted:c.restricted,created_at:c.created_at}:c) : [],
    orders: orders.map((o:any)=>user.role==="Owner"?o:user.role==="Client Viewer"?(({capital,notes,...rest}:any)=>rest)(o):(({capital,...rest}:any)=>rest)(o)), items, payments, cod, remittances, expenses,
    members: user.role === "Owner" ? await q("SELECT * FROM members ORDER BY created_at DESC") : [],
    attendance: user.role === "Owner" ? await q("SELECT * FROM attendance ORDER BY date DESC LIMIT 1000") : await db().prepare("SELECT * FROM attendance WHERE member_id=? ORDER BY date DESC LIMIT 100").bind(user.id).all().then(r=>r.results),
    payroll: user.role === "Client Viewer" ? [] : user.role === "Owner" || can("payroll") ? await q("SELECT * FROM payroll ORDER BY period_end DESC LIMIT 500") : await db().prepare("SELECT * FROM payroll WHERE member_id=? ORDER BY period_end DESC LIMIT 100").bind(user.id).all().then(r=>r.results),
    returns: can("returns") || can("returns-read") ? (await q("SELECT * FROM returns ORDER BY created_at DESC LIMIT 500")).map((r:any)=>user.role==="Client Viewer"?{id:r.id,order_id:r.order_id,kind:r.kind,amount:r.amount,shipping_cost:r.shipping_cost,status:r.status,created_at:r.created_at}:r) : [],
    concerns: can("concerns") ? await q("SELECT * FROM concerns ORDER BY created_at DESC LIMIT 500") : [],
    audit: user.role === "Owner" ? await q("SELECT * FROM audit ORDER BY created_at DESC LIMIT 500") : user.role === "Warehouse" ? await q("SELECT * FROM audit WHERE action='order.packed' ORDER BY created_at DESC LIMIT 500") : [],
    settings: can("orders") ? await q("SELECT * FROM settings") : [],
    serverTime: new Date().toISOString(),
  }, {headers:{"Cache-Control":"no-store"}});
}
