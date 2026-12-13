import type { User } from "firebase/auth";
import { collection, doc, getDoc, getDocs, runTransaction, serverTimestamp, writeBatch } from "firebase/firestore";
import { firestore } from "../app/firebase-client";
import { amount, can, choice, money, qty, required, str } from "./permissions";
import { getMember } from "./state";
import { shippingPin } from "./customer-location";
import { loginEmail } from "./username";
import { commerceAct, commerceActions } from "./commerce-actions";

type Row = Record<string, any>;
const ref = (table: string, id: string) => doc(firestore, table, id);
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
function releaseEta(body:Row) {
  if(body.releaseTiming==="Pending release date")return "Pending release date";
  const eta=required(body.reservedUntil,"ETA / release date",10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(eta)||!Number.isFinite(Date.parse(eta))||new Date(eta+"T00:00:00Z").toISOString().slice(0,10)!==eta)throw Error("Enter a valid ETA / release date.");
  return eta;
}
const audit = (actor: string, action: string, target: string, detail = "") => ({id: id(), actor, action, target, detail, created_at: now()});

const item = async (table: string, key: string) => {
  const snap = await getDoc(ref(table,key));
  return snap.exists() ? snap.data() as Row : null;
};
const entries = async (table: string) => (await getDocs(collection(firestore,table))).docs.map(d => d.data() as Row);
const addAudit = (batch: ReturnType<typeof writeBatch>, actor: string, action: string, target: string, detail = "") => {
  const row = audit(actor,action,target,detail); batch.set(ref("audit",row.id),row);
};
const needs = (ok: boolean) => { if (!ok) throw Error("You do not have permission for this action."); };

export async function act(user: User, action: string, body: Row): Promise<{ok: true; ref?: string}> {
  const m = await getMember(user), actor = m.email, t = now(), key = id();
  needs(m.role !== "Client Viewer");
  const owner = m.role === "Owner" || m.role === "Super Admin";
  const scoped: Record<string,string> = {
    product:"owner",stock:"inventory",customer:"customers",customerPin:"customers",restrict:"customers",order:"orders",editOrder:"orders",editReservation:"orders",collectibleDetails:"orders",orderStatus:"orders",reservation:"orders",reservationStatus:"orders",reservationEta:"orders",packed:"orders-read",
    payment:"payments",editPayment:"payments",verifyPayment:"payments",codUpdate:"cod",remittance:"cod",bulkRemittance:"cod",expense:"expenses",
    task:"owner",taskProgress:"tasks",taskReview:"owner",member:"owner",attendance:"attendance",attendanceCorrection:"owner",payroll:"payroll",releasePayroll:"payroll",
    return:"returns",approveReturn:"owner",concern:"concerns",concernStatus:"concerns",invoiceTemplate:"owner",
  };
  needs(Boolean(scoped[action]) && (scoped[action] === "owner" ? owner : action === "attendance" || can(m,scoped[action])));
  if(commerceActions.has(action)) return commerceAct(firestore,m,action,body);
  const batch = writeBatch(firestore);
  switch(action) {
    case "product": {
      const code = required(body.code,"Product code",40).toUpperCase();
      if (await item("products",code)) throw Error("Product code already exists.");
      const p = {id:code,code,name:required(body.name,"Product name"),category:str(body.category)||"General",supplier:str(body.supplier),price:amount(body.price,true),stock:0,incoming:0,low_at:qty(body.lowAt||5),is_freebie:body.isFreebie?1:0,created_at:t};
      batch.set(ref("products",code),p); batch.set(ref("product_costs",code),{id:code,capital:amount(body.capital,true),created_at:t});
      addAudit(batch,actor,"product.created",code); break;
    }
    case "stock": {
      needs(can(m,"inventory"));
      const kind = choice(body.kind,["Stock in","Stock out","Damage","Missing","Correction"],"stock movement");
      const delta = qty(body.quantity,true);
      if (!delta || (kind === "Stock in" && delta < 0) || (["Stock out","Damage","Missing"].includes(kind) && delta > 0)) throw Error("Check the stock change direction.");
      await runTransaction(firestore,async tx => {
        const product = await tx.get(ref("products",String(body.productId)));
        if (!product.exists()) throw Error("Product not found.");
        if (product.data().stock + delta < 0) throw Error("Insufficient stock.");
        tx.update(product.ref,{stock:product.data().stock+delta});
        tx.set(ref("stock_moves",key),{id:key,product_id:body.productId,quantity:delta,kind,reference:"",note:str(body.note),actor,created_at:t});
        const a=audit(actor,"stock.adjusted",product.data().code,`${kind}: ${delta}`);tx.set(ref("audit",a.id),a);
      }); return {ok:true};
    }
    case "customer": {
      const c={id:key,name:required(body.name,"Customer name"),facebook:str(body.facebook),phone:required(body.phone,"Contact number",40),address:required(body.address,"Shipping address",500),restricted:0,notes:str(body.notes,1000),shipping_pin:shippingPin(body.pin),created_at:t};
      batch.set(ref("customers",key),c);batch.set(ref("customer_names",key),{id:key,name:c.name,restricted:0,created_at:t});addAudit(batch,actor,"customer.created",key);break;
    }
    case "customerPin": {
      const customerId=required(body.customerId,"Customer");
      batch.update(ref("customers",customerId),{shipping_pin:shippingPin(body.pin)});
      addAudit(batch,actor,"customer.pin.updated",customerId);break;
    }
    case "restrict": {
      needs(owner);
      const customerId=required(body.customerId,"Customer");
      batch.update(ref("customers",customerId),{restricted:body.restricted?1:0});batch.update(ref("customer_names",customerId),{restricted:body.restricted?1:0});addAudit(batch,actor,"customer.restriction",customerId);break;
    }
    case "reservationEta": {
      const reservationId=required(body.reservationId,"Reservation"),eta=releaseEta(body);
      await runTransaction(firestore,async tx=>{
        const target=ref("reservations",reservationId),snap=await tx.get(target);
        if(!snap.exists()||snap.data().status!=="Held")throw Error("Only a held reservation can change its ETA.");
        if(snap.data().reserved_until===eta)throw Error("Choose a different ETA.");
        tx.update(target,{reserved_until:eta});
        const a=audit(actor,"reservation.eta",snap.data().ref,eta);tx.set(ref("audit",a.id),a);
      });return {ok:true};
    }
    case "packed": {
      const o=await item("orders",String(body.orderId));if(!o||["Cancelled","RTS","Delivered"].includes(o.status))throw Error("Order is not awaiting packing.");
      const packedId=`packed-${o.id}`;
      batch.set(ref("audit",packedId),{id:packedId,actor,action:"order.packed",target:o.ref,detail:"",created_at:t});break;
    }
    case "codUpdate": {
      batch.update(ref("cod",required(body.codId,"COD record")),{due_at:str(body.dueAt)||null,remarks:str(body.remarks,1000)});addAudit(batch,actor,"cod.updated",String(body.codId));break;
    }
    case "remittance": {
      const cash=amount(body.amount,true),deduction=amount(body.deduction,true);if(cash+deduction<=0)throw Error("Enter cash or a courier deduction.");
      await runTransaction(firestore,async tx=>{
        const c=await tx.get(ref("cod",String(body.codId)));if(!c.exists())throw Error("COD record not found.");
        const o=await tx.get(ref("orders",c.data().order_id));if(o.data()?.status!=="Delivered")throw Error("Only delivered parcels can receive a remittance.");
        if(c.data().remitted_total+cash+deduction>c.data().expected+.001)throw Error("Remittance exceeds outstanding COD.");
        tx.update(c.ref,{remitted_total:money(c.data().remitted_total+cash+deduction)});
        tx.set(ref("remittances",key),{id:key,cod_id:c.id,amount:cash,deduction,reference:str(body.reference,100),proof_key:null,date:required(body.date,"Remittance date",20),actor,created_at:t});
        const a=audit(actor,"cod.remittance",c.id);tx.set(ref("audit",a.id),a);
      });return {ok:true};
    }
    case "bulkRemittance": {
      const ids=Array.isArray(body.codIds)?body.codIds.map(String).slice(0,20):[];if(!ids.length)throw Error("Select delivered parcels.");
      await runTransaction(firestore,async tx=>{
        const codes=await Promise.all(ids.map(cid=>tx.get(ref("cod",cid))));
        const orders=await Promise.all(codes.map(c=>c.exists()?tx.get(ref("orders",c.data().order_id)):Promise.resolve(null)));
        codes.forEach((c,i)=>{
          if(!c.exists()||orders[i]?.data()?.status!=="Delivered")throw Error("Bulk remittance requires delivered parcels.");
          const remaining=money(c.data().expected-c.data().remitted_total);if(remaining<=0)throw Error("A parcel is fully remitted.");
          const rid=id();tx.update(c.ref,{remitted_total:c.data().expected});tx.set(ref("remittances",rid),{id:rid,cod_id:c.id,amount:remaining,deduction:0,reference:str(body.reference,100),proof_key:null,date:required(body.date,"Date",20),actor,created_at:t});
          const a=audit(actor,"cod.bulk_remittance",c.id,str(body.reference,100));tx.set(ref("audit",a.id),a);
        });
      });return {ok:true};
    }
    case "expense": {
      const kind=choice(body.kind,["expense","capital","owner withdrawal","payable"],"entry type");if(!owner&&kind!=="expense")throw Error("Only the owner may record this entry type.");
      batch.set(ref("expenses",key),{id:key,date:required(body.date,"Date",20),category:required(body.category,"Category",80),description:required(body.description,"Description",500),amount:amount(body.amount),kind,receipt_key:null,actor,created_at:t});addAudit(batch,actor,"finance.entry",key,kind);break;
    }
    case "task": {
      const taskId=body.taskId?required(body.taskId,"Task",100):key;
      const assignee=required(body.assignee,"Employee",200).toLowerCase();
      const title=required(body.title,"Task title",150),description=str(body.description,2000);
      const dueDate=required(body.dueDate,"Deadline",10);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)||!Number.isFinite(Date.parse(dueDate))||new Date(dueDate+"T00:00:00Z").toISOString().slice(0,10)!==dueDate)throw Error("Enter a valid deadline.");
      const priority=choice(body.priority,["Low","Normal","High","Urgent"],"priority");
      const status=choice(body.status||"To do",["To do","In progress","Under review","Completed","Cancelled"],"status");
      await runTransaction(firestore,async tx=>{
        const target=ref("tasks",taskId),existing=body.taskId?await tx.get(target):null;
        const person=await tx.get(ref("members",assignee));
        if(!person.exists()||person.data().active!==1||person.data().role==="Client Viewer")throw Error("Choose an active employee.");
        if(existing&&!existing.exists())throw Error("Task not found.");
        if(!existing){
          tx.set(target,{id:taskId,title,description,assignee,priority,due_date:dueDate,status:"To do",progress_note:"",review_note:"",reviewed_by:null,reviewed_at:null,created_by:actor,updated_by:actor,created_at:serverTimestamp(),assigned_at:serverTimestamp(),updated_at:serverTimestamp()});
        }else{
          const old=existing.data()!,changed=old.assignee!==assignee;
          if(!changed&&status!==old.status&&status!=="Cancelled")throw Error("Use the task review or progress action to change status.");
          tx.update(target,{title,description,assignee,priority,due_date:dueDate,status:changed?"To do":status,progress_note:changed?"":old.progress_note,assigned_at:changed?serverTimestamp():old.assigned_at,...(changed?{review_note:"",reviewed_by:null,reviewed_at:null}:{}),updated_by:actor,updated_at:serverTimestamp()});
        }
        const event=audit(actor,existing?"task.updated":"task.created",taskId,title);tx.set(ref("audit",event.id),event);
      });return {ok:true};
    }
    case "taskProgress": {
      const taskId=required(body.taskId,"Task",100),status=choice(body.status,["To do","In progress","Under review"],"status");
      const progress_note=str(body.progressNote,1000);
      await runTransaction(firestore,async tx=>{
        const target=ref("tasks",taskId),existing=await tx.get(target);
        if(!existing.exists())throw Error("Task not found.");
        const old=existing.data();
        if(old.assignee!==actor||!["To do","In progress"].includes(old.status))throw Error("Only your own open tasks can be updated. Submitted work must be reviewed first.");
        if(old.status===status&&old.progress_note===progress_note)throw Error("No changes to save.");
        tx.update(target,{status,progress_note,updated_by:actor,updated_at:serverTimestamp()});
        const event=audit(actor,"task.progress",taskId,status);tx.set(ref("audit",event.id),event);
      });return {ok:true};
    }
    case "taskReview": {
      const taskId=required(body.taskId,"Task",100),decision=choice(body.decision,["Approve","Return for revision"],"review decision");
      const review_note=decision==="Approve"?str(body.reviewNote,1000):required(body.reviewNote,"Revision feedback",1000);
      await runTransaction(firestore,async tx=>{
        const target=ref("tasks",taskId),existing=await tx.get(target);
        if(!existing.exists()||existing.data().status!=="Under review")throw Error("Only tasks submitted for review can be approved or returned.");
        const status=decision==="Approve"?"Completed":"In progress";
        tx.update(target,{status,review_note,reviewed_by:actor,reviewed_at:serverTimestamp(),updated_by:actor,updated_at:serverTimestamp()});
        const event=audit(actor,decision==="Approve"?"task.approved":"task.returned",taskId,review_note);tx.set(ref("audit",event.id),event);
      });return {ok:true};
    }
    case "member": {
      const email=loginEmail(required(body.email,"Username or email",200));if(email==="eggsy9tv@gmail.com")throw Error("The original owner cannot be reassigned.");
      const role=choice(body.role,["Super Admin","Admin","Live Seller","Warehouse","Accounting","Client Viewer"],"role");
      const existing=await item("members",email);if(email===actor&&(!existing||role!==existing.role))throw Error("Your own role must remain unchanged.");
      const permissions=role==="Client Viewer"?[]:Array.isArray(body.permissions)?body.permissions.filter((x:unknown)=>["cod","payroll","expenses","reports","inventory","orders","payments","customers","returns","concerns","attendance"].includes(String(x))):[];
      const active=existing?(body.active===false?0:body.active===true?1:existing.active):1;
      if(email===actor&&active!==existing!.active)throw Error("You cannot change your own account status.");
      batch.set(ref("members",email),{id:email,email,name:required(body.name,"Name"),role,active,permissions:email===actor?existing!.permissions:JSON.stringify(permissions),permission_scopes:email===actor?existing!.permission_scopes:permissions,salary_type:role==="Client Viewer"?"daily":choice(body.salaryType,["daily","monthly"],"salary basis"),salary_rate:role==="Client Viewer"?0:amount(body.salaryRate,true),created_at:existing?.created_at||t});addAudit(batch,actor,"member.saved",email,role);break;
    }
    case "attendance": {
      needs(can(m,"attendance"));
      const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
      const recordId=m.id+"_"+date,punch=choice(body.punch,["in","lunch_out","lunch_in","out"],"attendance action");
      await runTransaction(firestore,async tx=>{
        const target=ref("attendance",recordId),existing=await tx.get(target);
        if(punch==="in"){
          if(existing.exists())throw Error("Attendance is already recorded for today.");
          tx.set(target,{id:recordId,member_id:m.id,date,status:"Present",time_in:null,time_out:null,note:null,corrected:0,approved_by:null,created_at:t,time_in_at:serverTimestamp(),time_out_at:null});
        }else{
          if(!existing.exists()||!existing.data().time_in_at||existing.data().time_out_at||existing.data().corrected)throw Error("An open automatic time-in record is required.");
          const current=existing.data();
          if(punch==="lunch_out"&&(current.lunch_out_at||current.lunch_in_at))throw Error("Lunch break is already recorded.");
          if(punch==="lunch_in"&&(!current.lunch_out_at||current.lunch_in_at))throw Error("Record Lunch Out first; return can only be recorded once.");
          if(punch==="out"&&current.lunch_out_at&&!current.lunch_in_at)throw Error("Record Lunch In before Time Out.");
          tx.update(target,{[punch==="lunch_out"?"lunch_out_at":punch==="lunch_in"?"lunch_in_at":"time_out_at"]:serverTimestamp()});
        }
        const event=audit(actor,"attendance."+(punch==="in"?"time_in":punch==="out"?"time_out":punch),recordId);tx.set(ref("audit",event.id),event);
      });return {ok:true};
    }
    case "attendanceCorrection": {
      const memberId=required(body.memberId,"Employee"),date=required(body.date,"Date",20),recordId=memberId+"_"+date;
      const existing=await item("attendance",recordId);
      const fields={id:recordId,member_id:memberId,date,status:choice(body.status,["Present","Absent","Late","Leave","Rest day"],"attendance status"),time_in:str(body.timeIn,8)||null,time_out:str(body.timeOut,8)||null,note:required(body.note,"Correction reason",500),corrected:1,approved_by:actor,created_at:existing?.created_at||t};
      batch.set(ref("attendance",recordId),fields,{merge:true});addAudit(batch,actor,"attendanceCorrection",memberId,date);break;
    }
    case "payroll": {
      const person=await item("members",String(body.memberId));if(!person)throw Error("Employee not found.");
      const start=required(body.periodStart,"Start date",20),end=required(body.periodEnd,"End date",20);if(start>end)throw Error("Check the payroll period.");
      const days=(await entries("attendance")).filter(a=>a.member_id===person.id&&a.date>=start&&a.date<=end&&["Present","Late"].includes(a.status)).length;
      const base=person.salary_type==="daily"?money(person.salary_rate*days):money(person.salary_rate),bonus=amount(body.bonus,true),incentive=amount(body.incentive,true),advance=amount(body.advance,true),deduction=amount(body.deduction,true);
      const otherAmount=amount(body.otherAmount,true),otherKind=otherAmount?choice(body.otherKind,["Addition","Deduction"],"other adjustment"):"None",otherNote=otherAmount?required(body.otherNote,"Other adjustment notes",500):"";
      const net=money(base+bonus+incentive-advance-deduction+(otherKind==="Addition"?otherAmount:otherKind==="Deduction"?-otherAmount:0));
      if(net<0)throw Error("Deductions exceed pay.");
      batch.set(ref("payroll",key),{id:key,member_id:person.id,period_start:start,period_end:end,base,bonus,incentive,advance,deduction,net,other_amount:otherAmount,other_kind:otherKind,other_note:otherNote,released_at:null,created_at:t});addAudit(batch,actor,"payroll.created",key);break;
    }
    case "releasePayroll": {
      const p=await item("payroll",String(body.payrollId));if(!p||p.released_at)throw Error("Payroll already released or missing.");
      batch.update(ref("payroll",p.id),{released_at:t});addAudit(batch,actor,"payroll.released",p.id);break;
    }
    case "return": {
      const o=await item("orders",String(body.orderId));if(!o)throw Error("Order not found.");const refund=amount(body.amount,true);if(refund>o.total)throw Error("Refund exceeds order total.");
      batch.set(ref("returns",key),{id:key,order_id:o.id,kind:choice(body.kind,["Refund","Return","RTS","Replacement"],"return type"),reason:required(body.reason,"Reason",500),amount:refund,shipping_cost:amount(body.shippingCost,true),status:"Pending",inventory_restored:0,evidence_key:null,note:str(body.note,1000),approved_by:null,created_at:t});addAudit(batch,actor,"return.requested",key);break;
    }
    case "approveReturn": {
      const record=await item("returns",String(body.returnId));if(!record||record.status!=="Pending")throw Error("Request no longer pending.");
      const restoreOrder=body.restoreStock?await item("orders",record.order_id):null;
      const lines=body.restoreStock?(await entries("order_items")).filter(i=>i.order_id===record.order_id):[];
      await runTransaction(firestore,async tx=>{
        const r=await tx.get(ref("returns",record.id));const o=await tx.get(ref("orders",record.order_id));if(!r.exists()||r.data().status!=="Pending")throw Error("Request no longer pending.");
        if(restoreOrder&&Number(o.data()?.revision||0)!==Number(restoreOrder.revision||0))throw Error("Order items changed. Reopen the return review.");
        const restore=Boolean(body.approved&&body.restoreStock&&o.exists()&&!o.data().stock_restored);
        const products=restore?await Promise.all(lines.map(i=>tx.get(ref("products",i.product_id)))):[];
        tx.update(r.ref,{status:body.approved?"Approved":"Rejected",approved_by:actor,inventory_restored:restore?1:0});
        if(restore){tx.update(o.ref,{stock_restored:1});lines.forEach((line,i)=>{if(!products[i].exists())return;tx.update(products[i].ref,{stock:products[i].data()!.stock+line.quantity});const mid=id();tx.set(ref("stock_moves",mid),{id:mid,product_id:line.product_id,quantity:line.quantity,kind:record.kind,reference:o.data()!.ref,note:"Return approved",actor,created_at:t})})}
        const a=audit(actor,"return.reviewed",r.id,body.approved?"Approved":"Rejected");tx.set(ref("audit",a.id),a);
      });return {ok:true};
    }
    case "concern": {
      batch.set(ref("concerns",key),{id:key,customer_id:null,order_id:null,facebook_name:required(body.facebookName,"Facebook name",250),description:required(body.description,"Concern",1000),status:"Open",created_at:t});addAudit(batch,actor,"concern.created",key);break;
    }
    case "concernStatus": {
      batch.update(ref("concerns",required(body.concernId,"Concern")),{status:choice(body.status,["Open","Resolved"],"status")});addAudit(batch,actor,"concern.updated",String(body.concernId));break;
    }
    case "invoiceTemplate": {
      batch.set(ref("settings","invoice_template"),{key:"invoice_template",value:required(body.template,"Invoice template",3000)});addAudit(batch,actor,"invoice.template","settings");break;
    }
    case "seedDemo": {
      await seedDemo(actor);return {ok:true};
    }
    case "clearDemo": {
      if(body.confirm!=="REMOVE")throw Error("Type REMOVE to confirm.");await clearDemo(actor);return {ok:true};
    }
  }
  await batch.commit();return {ok:true};
}

async function seedDemo(actor: string) {
  if((await item("settings","demo_seed_state"))?.value==="seeded")return;
  const batch=writeBatch(firestore),t=now();
  const products=[
    ["DEMO-LINEN","Demo Linen Top","Tops",390,180,18],["DEMO-DENIM","Demo Denim Jacket","Outerwear",850,420,12],
    ["DEMO-DRESS","Demo Printed Dress","Dresses",690,300,18],["DEMO-SHORTS","Demo Summer Shorts","Bottoms",490,230,14],
    ["DEMO-BABY","Demo Baby Clothes Bundle","Kidswear",780,360,8],["DEMO-PIN","Demo Thank-you Pin","Freebies",0,12,30],
  ] as const;
  products.forEach(([code,name,category,price,capital,stock],i)=>{const pid=`demo-product-${i}`;batch.set(ref("products",pid),{id:pid,code,name,category,supplier:"Demo supplier",price,stock,incoming:0,low_at:5,is_freebie:i===5?1:0,created_at:t});batch.set(ref("product_costs",pid),{id:pid,capital,created_at:t})});
  const names=["Demo Maya Santos","Demo Liza Cruz","Demo Ana Reyes","Demo Rio Garcia"];
  names.forEach((name,i)=>{const cid=`demo-customer-${i}`;batch.set(ref("customers",cid),{id:cid,name,facebook:`demo.${i}`,phone:"09000000000",address:"Sample address only, Philippines",restricted:0,notes:"Demo record",created_at:t});batch.set(ref("customer_names",cid),{id:cid,name,restricted:0,created_at:t})});
  const oid="demo-order-1",orderRef="DEMO-SUM-001";
  batch.set(ref("orders",oid),{id:oid,ref:orderRef,customer_id:"demo-customer-0",channel:"Live selling",payment_mode:"COD",status:"Delivered",seller:actor,shipping_fee:80,discount:0,total:470,verified_total:100,tracking:"DEMO-TRACK-001",courier:"Sample courier",shipped_at:t,delivered_at:t,stock_restored:0,notes:"Demo order",created_at:t});
  batch.set(ref("order_summaries",oid),{id:oid,ref:orderRef,customer_id:"demo-customer-0",channel:"Live selling",payment_mode:"COD",status:"Delivered",shipping_fee:80,discount:0,total:470,verified_total:100,tracking:"DEMO-TRACK-001",courier:"Sample courier",shipped_at:t,delivered_at:t,created_at:t});
  batch.set(ref("order_items","demo-item-1"),{id:"demo-item-1",order_id:oid,product_id:"demo-product-0",name:"Demo Linen Top",code:"DEMO-LINEN",quantity:1,price:390,freebie:0});
  batch.set(ref("cod",oid),{id:oid,order_id:oid,expected:370,remitted_total:0,due_at:null,remarks:"Demo COD"});
  batch.set(ref("payments","demo-payment-1"),{id:"demo-payment-1",order_id:oid,amount:100,method:"GCash",status:"Verified",reference:"DEMO-PAY-001",proof_key:null,verified_by:actor,created_at:t});
  batch.set(ref("expenses","demo-expense-1"),{id:"demo-expense-1",date:t.slice(0,10),category:"Packaging",description:"Demo packing materials",amount:50,kind:"expense",receipt_key:null,actor,created_at:t});
  batch.set(ref("settings","demo_seed_state"),{key:"demo_seed_state",value:"seeded"});addAudit(batch,actor,"demo.seeded","sample data");await batch.commit();
}

async function clearDemo(actor: string) {
  const collections=["products","product_costs","customers","customer_names","orders","order_items","payments","cod","remittances","expenses","stock_moves","returns","concerns","attendance","payroll","order_summaries"];
  const all=await Promise.all(collections.map(entries));
  const demoProducts=new Set(all[0].filter(p=>String(p.id).startsWith("demo-")).map(p=>p.id));
  const demoCustomers=new Set(all[2].filter(p=>String(p.id).startsWith("demo-")).map(p=>p.id));
  if(all[4].some(o=>!String(o.id).startsWith("demo-")&&demoCustomers.has(o.customer_id))||all[5].some(i=>!String(i.id).startsWith("demo-")&&demoProducts.has(i.product_id)))throw Error("Real records reference demo data; remove those links first.");
  const batch=writeBatch(firestore);collections.forEach((table,i)=>all[i].filter(row=>String(row.id).startsWith("demo-")).forEach(row=>batch.delete(ref(table,row.id))));
  batch.set(ref("settings","demo_seed_state"),{key:"demo_seed_state",value:"cleared"});addAudit(batch,actor,"demo.cleared","sample data");await batch.commit();
}
