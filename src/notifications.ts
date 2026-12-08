type Row = Record<string,any>;
export type BusinessNotification = {id:string;module:string;title:string;detail:string;at:string;attention?:boolean};
const fmt=(v:unknown)=>new Intl.NumberFormat("en-PH",{style:"currency",currency:"PHP"}).format(Number(v)||0);
const timestamp=(v:any):string=>typeof v==="string"&&Number.isFinite(Date.parse(v))?v:v?.toDate?v.toDate().toISOString():"";
export function buildNotifications(data:Row,allowed:string[],owner:boolean):BusinessNotification[] {
 const events=new Map<string,BusinessNotification>(),can=(module:string)=>allowed.includes(module),rows=(key:string):Row[]=>Array.isArray(data[key])?data[key]:[];
 const add=(id:string,module:string,title:string,detail:string,at:any,attention=false)=>{if(can(module))events.set(id,{id,module,title,detail,at:timestamp(at),attention})};
 const orders=rows("orders"),orderRef=(id:string)=>orders.find(o=>o.id===id)?.ref||id||"Order";
 for(const o of orders){
  add("order:"+o.id,"Orders","New sale / order",o.ref+(data.me?.role==="Warehouse"?"":" / "+fmt(o.total)),o.created_at);
  if(o.shipped_at)add("shipped:"+o.id,"Orders","Order shipped",o.ref,o.shipped_at);
  if(o.delivered_at)add("delivered:"+o.id,"Orders","Order delivered",o.ref,o.delivered_at);
  if(["Cancelled","RTS"].includes(o.status))add("order-status:"+o.id+":"+o.status,"Orders","Order "+o.status,o.ref,o.created_at,true);
 }
 for(const p of rows("payments")){
  add("payment:"+p.id,"Payments","Payment recorded",orderRef(p.order_id)+" / "+fmt(p.amount),p.created_at||p.paid_at,p.status==="Pending");
  if(p.status!=="Pending")add("payment-status:"+p.id+":"+p.status,"Payments","Payment "+String(p.status).toLowerCase(),orderRef(p.order_id)+" / "+fmt(p.amount),p.created_at,p.status==="Rejected");
 }
 for(const p of rows("products")){
  add("product:"+p.id,"Inventory","Product added",p.code+" / "+p.name,p.created_at);
  if(Number(p.stock)<=Number(p.low_at))add("stock-alert:"+p.id+":"+p.stock,"Inventory",Number(p.stock)===0?"Sold out":"Low stock",p.code+" / "+p.stock+" boxes remaining",p.created_at,true);
 }
 for(const m of rows("stockMoves"))add("stock:"+m.id,"Inventory","Stock movement",m.kind+" / "+m.quantity+" boxes",m.created_at);
 for(const c of rows("cod"))if(c.due_at&&Date.parse(c.due_at)<Date.now()&&Number(c.expected)>Number(c.remitted_total))add("cod-overdue:"+c.id+":"+c.due_at,"COD Tracking","COD overdue",orderRef(c.order_id)+" / "+fmt(Number(c.expected)-Number(c.remitted_total)),c.due_at,true);
 for(const r of rows("remittances"))add("remit:"+r.id,"COD Tracking","COD remittance recorded",fmt(r.amount)+" received",r.created_at||r.date);
 for(const c of rows("customers"))add("customer:"+c.id,"Customers","Customer added",c.name||"Customer record",c.created_at);
 for(const e of rows("expenses"))add("expense:"+e.id,"Expenses","Financial entry recorded",e.kind+" / "+fmt(e.amount),e.created_at);
 for(const a of rows("attendance")){
  const name=rows("members").find(m=>m.id===a.member_id)?.name||(a.member_id===data.me?.id?"Your attendance":"Employee attendance");
  for(const [field,label] of [["time_in_at","Time In"],["lunch_out_at","Lunch Out"],["lunch_in_at","Lunch In"],["time_out_at","Time Out"]])if(a[field])add("attendance:"+a.id+":"+field,"Attendance",label+" recorded",name,a[field]);
  if(a.corrected)add("attendance-correction:"+a.id,"Attendance","Attendance corrected",name+" / "+a.date,a.created_at);
 }
 for(const p of rows("payroll")){
  add("payroll:"+p.id,"Payroll","Payslip generated",p.period_start+" to "+p.period_end,p.created_at);
  if(p.released_at)add("payroll-release:"+p.id,"Payroll","Salary released",p.period_start+" to "+p.period_end,p.released_at);
 }
 for(const r of rows("returns"))add("return:"+r.id+":"+r.status,"Returns & RTS",r.kind+" / "+r.status,orderRef(r.order_id),r.created_at,r.status==="Pending");
 for(const c of rows("concerns"))add("concern:"+c.id+":"+c.status,"Concerns","Concern "+String(c.status).toLowerCase(),c.order_id?orderRef(c.order_id):"Customer concern",c.created_at,c.status==="Open");
 const day=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 for(const t of rows("tasks")){
  if(!owner&&t.assignee!==data.me?.email)continue;
  const assigned=timestamp(t.assigned_at),updated=timestamp(t.updated_at);
  add("task-assigned:"+t.id+":"+assigned,"Tasks",owner?"Task assigned":"New task assigned to you",t.title+" / Due "+t.due_date,t.assigned_at,true);
  if(updated&&updated!==assigned){
   const reviewed=timestamp(t.reviewed_at),isReview=Boolean(reviewed)&&reviewed===updated;
   const title=t.status==="Under review"?(owner?"Task awaiting your review":"Task submitted for review"):isReview&&t.status==="Completed"?"Task approved":isReview&&t.status==="In progress"?"Task returned for revision":"Task "+String(t.status).toLowerCase();
   add("task-update:"+t.id+":"+updated,"Tasks",title,t.title+(isReview&&t.review_note?" / "+t.review_note:""),t.updated_at,t.status==="Under review"||(isReview&&t.status==="In progress"));
  }
  if(!["Completed","Cancelled"].includes(t.status)&&t.due_date<day)add("task-overdue:"+t.id+":"+t.due_date,"Tasks","Overdue task",t.title+" / Due "+t.due_date,t.updated_at,true);
 }
 if(owner){
  for(const r of rows("passwordRequests"))if(r.status==="Pending")add("password-request:"+r.email+":"+timestamp(r.requested_at),"Settings","Password reset requested",r.email,r.requested_at,true);
  for(const r of rows("accessRequests"))if(!rows("members").some(m=>m.email===r.email))add("access-request:"+r.email,"Settings","New account access requested",r.email,r.requested_at,true);
 }
 // Owner-like users already have authorized audit access. Use audit times for changes where the records do not store a change timestamp.
 if(owner){
  for(const a of rows("audit")){
   const o=orders.find(o=>o.ref===a.target),p=rows("payments").find(p=>p.id===a.target);
   if(a.action==="order.created"&&o){add("order:"+o.id,"Orders","New sale / order",o.ref+(data.me?.role==="Warehouse"?"":" / "+fmt(o.total)),a.created_at);continue}
   if(a.action==="order.status"&&o){const status=String(a.detail);const id=status==="Shipped"?"shipped:"+o.id:status==="Delivered"?"delivered:"+o.id:"order-status:"+o.id+":"+status;add(id,"Orders","Order "+status,o.ref,a.created_at,["Cancelled","RTS"].includes(status));continue}
   if(a.action==="payment.reviewed"&&p){add("payment-status:"+p.id+":"+a.detail,"Payments","Payment "+String(a.detail).toLowerCase(),orderRef(p.order_id)+" / "+fmt(p.amount),a.created_at,a.detail==="Rejected");continue}
   if(a.action==="return.reviewed"){const r=rows("returns").find(r=>r.id===a.target);if(r){add("return:"+r.id+":"+a.detail,"Returns & RTS",r.kind+" / "+a.detail,orderRef(r.order_id),a.created_at);continue}}
   if(a.action==="concern.updated"){const c=rows("concerns").find(c=>c.id===a.target);if(c){add("concern:"+c.id+":"+c.status,"Concerns","Concern "+String(c.status).toLowerCase(),orderRef(c.order_id),a.created_at);continue}}
   const auditModules:Record<string,[string,string]>={"member.saved":["Team & Access","Employee account updated"],"order.packed":["Orders","Parcel packed"],"customer.restriction":["Customers","Customer access updated"],"cod.updated":["COD Tracking","COD record updated"],"invoice.template":["Settings","Invoice template updated"],"demo.seeded":["Settings","Sample data loaded"],"demo.cleared":["Settings","Sample data cleared"]};
   const mapped=auditModules[a.action];if(mapped)add("audit:"+a.id,mapped[0],mapped[1],String(a.target||""),a.created_at);
  }
 }
 return [...events.values()].sort((a,b)=>b.at.localeCompare(a.at)||b.id.localeCompare(a.id)).slice(0,100);
}
