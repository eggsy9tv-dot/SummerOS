import { amount, choice, money, qty, required, str } from "./permissions";

// Firestore records retain optional fields from earlier SummerOS versions.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type CommerceRow = Record<string, any>;
export const paymentMethods = ["GCash", "Bank transfer", "Cash"];
export const paymentModes = [...paymentMethods, "COD", "Split Payment", "Pay later"];
export const isActiveOrder = (o: CommerceRow) => !["Cancelled", "RTS"].includes(o.status);
export const manilaDay = (stamp = new Date().toISOString()) => new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Manila", year:"numeric", month:"2-digit", day:"2-digit"}).format(new Date(stamp));
export function validDate(value: unknown, label: string) {
  const day = required(value, label, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) || new Date(day+"T00:00:00Z").toISOString().slice(0,10)!==day) throw Error(`Enter a valid ${label.toLowerCase()}.`);
  return day;
}
export function paymentTimestamp(dateValue: unknown, timeValue: unknown) {
  const day=validDate(dateValue,"Payment date"), time=required(timeValue,"Payment time",5);
  const stamp=new Date(day+"T"+time+":00+08:00");
  if (!/^\d{2}:\d{2}$/.test(time) || !Number.isFinite(stamp.getTime()) || stamp.getTime()>Date.now()+60000 || new Date(stamp.getTime()+28800000).toISOString().slice(0,16)!==day+"T"+time) throw Error("Enter a valid payment date and time, not in the future.");
  return stamp.toISOString();
}
export function paymentParts(body: CommerceRow) {
  const split=body.paymentMode==="Split Payment" || body.splitPayment;
  const entered=split ? body.paymentParts : Number(body.initialAmount)>0 ? [{amount:body.initialAmount,method:paymentMethods.includes(body.paymentMode)?body.paymentMode:body.initialMethod,reference:body.initialReference}] : [];
  if (!Array.isArray(entered) || entered.length>5) throw Error("Add between 1 and 5 payment methods.");
  const parts=entered.filter((p: CommerceRow)=>[p.amount,p.method,p.reference].some(v=>String(v??"").trim()!==""));
  if (split && !parts.length) throw Error("Add between 1 and 5 payment methods.");
  return parts.map((p: CommerceRow) => ({amount:amount(p.amount),method:choice(p.method,paymentMethods,"payment method"),reference:str(p.reference,100),paid_at:paymentTimestamp(p.paymentDate??body.paymentDate,p.paymentTime??body.paymentTime)}));
}
export function requestedLines(body: CommerceRow) {
  if (!Array.isArray(body.lines)||!body.lines.length||body.lines.length>20) throw Error("Add between 1 and 20 products.");
  const seen=new Set<string>();
  return body.lines.map((line: CommerceRow) => {
    const product_id=required(line.productId,"Product",100),quantity=qty(line.quantity);
    if (!quantity||seen.has(product_id)) throw Error("Choose each product once and enter a quantity.");
    seen.add(product_id);
    return {product_id,quantity,freebie:line.freebie?1:0,note:str(line.note,500)};
  });
}
export function inventoryValue(products: CommerceRow[]) {
  return money(products.reduce((s,p)=>s+Number(p.stock||0)*Number(p.capital||0),0));
}
export function potentialProfit(p: CommerceRow) {
  return money((Number(p.price||0)-Number(p.capital||0))*Number(p.stock||0));
}
export function paymentBalance(o: CommerceRow, payments: CommerceRow[] = [], settledCOD = 0, day=manilaDay()) {
  const verified=money(Number(o.verified_total||0)+settledCOD);
  // The transaction counter protects concurrent encodings; the ledger is also
  // supported for older records created before counters were introduced.
  const pending=money(o.pending_total ?? payments.filter(p=>p.order_id===(o.order_id||o.id)&&p.status==="Pending").reduce((s,p)=>s+Number(p.amount),0));
  const remaining=money(Math.max(0,Number(o.total||0)-verified));
  const status=remaining<=0?"Fully Paid":o.collectible?.due_at&&o.collectible.due_at<day?"Overdue":verified>0?"Partially Paid":"Unpaid";
  const overpayment=money(Math.max(0,verified-Number(o.total||0)));
  const projectedOverpayment=money(Math.max(0,verified+pending-Number(o.total||0)));
  return {paid:verified,pending,remaining,overpayment,projectedOverpayment,available:money(Math.max(0,remaining-pending)),status};
}
export function trackingNumbers(value: unknown) {
  const list=(Array.isArray(value)?value:String(value||"").split(/\r?\n/)).map(v=>String(v).trim()).filter(Boolean);
  if(list.length>1000||list.some(v=>v.length>100)||new Set(list).size!==list.length) throw Error("Enter unique tracking numbers of up to 100 characters, one per box.");
  return list;
}
export function salesPerformance(orders: CommerceRow[], items: CommerceRow[]) {
  const sold=new Map(orders.filter(isActiveOrder).map(o=>[o.id,o]));
  const channels=new Map<string,number>(), codes=new Map<string,{channel:string,code:string,name:string,quantity:number}>();
  for(const i of items) {
    const o=sold.get(i.order_id); if(!o||i.freebie)continue;
    channels.set(o.channel,(channels.get(o.channel)||0)+Number(i.quantity));
    const key=JSON.stringify([o.channel,i.code]),row=codes.get(key)||{channel:o.channel,code:i.code,name:i.name,quantity:0};
    row.quantity+=Number(i.quantity); codes.set(key,row);
  }
  return {channels:[...channels].sort((a,b)=>b[1]-a[1]),codes:[...codes.values()].sort((a,b)=>b.quantity-a.quantity)};
}
