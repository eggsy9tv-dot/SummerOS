import { collection, doc, getDoc, getDocs, query, where, runTransaction, type Firestore, type Transaction } from "firebase/firestore";
import { amount, choice, money, required, str, type Member } from "./permissions";
import { isActiveOrder, paymentModes, paymentParts, paymentTimestamp, requestedLines, trackingNumbers, validDate, type CommerceRow as Row } from "./commerce";

export const commerceActions = new Set(["order","editOrder","reservation","editReservation","reservationStatus","orderStatus","payment","editPayment","verifyPayment","collectibleDetails"]);
const uuid=()=>crypto.randomUUID();
export const summary=(o:Row)=>Object.fromEntries(["id","ref","customer_id","channel","payment_mode","status","shipping_fee","discount","total","verified_total","tracking","courier","shipped_at","delivered_at","created_at","tracking_numbers"].filter(k=>k in o).map(k=>[k,o[k]]));

// All business changes in a workflow share a transaction. A stable request ID
// makes retrying a submitted form safe even after a lost network response.
export async function commerceAct(db: Firestore, m: Member, action: string, body: Row): Promise<{ok:true;ref?:string}> {
  const actor=m.email, owner=["Owner","Super Admin"].includes(m.role), t=new Date().toISOString();
  const ref=(table:string,id:string)=>doc(db,table,id);
  const log=(tx:Transaction,event:string,target:string,detail="")=>{const id=uuid();tx.set(ref("audit",id),{id,actor,action:event,target,detail,created_at:t})};
  const owned=(o:Row)=>{if(m.role==="Live Seller"&&o.seller!==actor)throw Error("Only your own orders and reservations may be changed.")};
  const list=async(table:string,field:string,id:string)=>(await getDocs(query(collection(db,table),where(field,"==",id)))).docs;
  const pendingFor=async(orderId:string)=>(await list("payments","order_id",orderId)).filter(p=>p.data().status==="Pending").reduce((s,p)=>s+Number(p.data().amount),0);
  const paymentRows=(orderId:string,parts:Row[],down:boolean,reservationId?:string)=>parts.map((p,i)=>({id:down?(orderId+"-initial"+(i?"-"+i:"")):body.requestId+"-"+i,order_id:orderId,...p,status:"Pending",proof_key:null,verified_by:null,created_at:t,is_down_payment:down?1:0,...(reservationId?{reservation_id:reservationId}:{})}));

  if(["order","reservation","editOrder","editReservation"].includes(action)) {
    const editing=action.startsWith("edit"), reserved=action.toLowerCase().includes("reservation");
    const key=required(editing?(reserved?body.reservationId:body.orderId):body.requestId,"Request ID",100);
    const requested=requestedLines(body), table=reserved?"reservations":"orders";
    const oldItems=editing&&!reserved?await list("order_items","order_id",key):[];
    // Needed only when adopting a record made by an older app version.
    const beforeEdit=editing?(await getDoc(ref(table,key))).data():null;
    const oldOrderId=reserved?beforeEdit?.order_id:key;
    const legacyPending=editing&&beforeEdit?.pending_total===undefined&&oldOrderId?await pendingFor(oldOrderId):0;
    const parts=editing?[]:paymentParts(body), initial=money(parts.reduce((s,p)=>s+p.amount,0));
    return runTransaction(db,async tx=>{
      const target=ref(table,key), previous=await tx.get(target);
      if(!editing&&previous.exists()) { owned(previous.data()); return {ok:true,ref:previous.data().ref}; }
      if(editing&&!previous.exists())throw Error("Record not found.");
      const old=previous.data();
      if(old) {
        owned(old);
        if(Number(old.revision||0)!==Number(body.revision||0))throw Error("This record changed. Close the form and reopen it before saving.");
        if(reserved?old.status!=="Held":!["Confirmed","Paid"].includes(old.status)||!!old.stock_restored)throw Error("Only held reservations or unshipped active orders can be edited.");
      }
      const customerId=required(body.customerId,"Customer",100), customer=await tx.get(ref("customers",customerId));
      if(!customer.exists()||!customer.data().phone||!customer.data().address)throw Error("Choose a customer with a complete address and contact number.");
      if(customer.data().restricted&&!owner)throw Error("Restricted customer. Owner review required.");
      const oldLines:Row[]=reserved?(old?.lines||[]):oldItems.map(d=>({...d.data(),id:d.id}));
      // Read the items inside the transaction too, so stock is calculated from
      // the same version of the order as its edits, payments and cancellation.
      const itemSnaps=await Promise.all(oldItems.map(d=>tx.get(d.ref)));
      if(itemSnaps.some(d=>!d.exists()))throw Error("Order items changed. Reopen the form.");
      const pids=[...new Set([...requested.map(l=>l.product_id),...oldLines.map(l=>l.product_id)])];
      const snaps=await Promise.all(pids.map(pid=>tx.get(ref("products",pid))));
      const cod=editing&&!reserved&&old?.payment_mode==="COD"?await tx.get(ref("cod",key)):null;
      const mode=choice(body.paymentMode,reserved?paymentModes.filter(m=>m!=="Pay later"):paymentModes,"payment mode");
      if(editing&&mode!==old!.payment_mode)throw Error("The payment arrangement cannot change after creation. Record additional methods using Split Payment.");
      const prepared=requested.map(line=>{
        const p=snaps[pids.indexOf(line.product_id)];if(!p.exists())throw Error("Product no longer exists.");
        const prior=oldLines.find(l=>l.product_id===line.product_id);
        return {...line,code:p.data().code,name:p.data().name,price:line.freebie?0:(prior&&!prior.freebie?prior.price:p.data().price)};
      });
      const shipping=amount(body.shippingFee,true), discount=amount(body.discount,true);
      const total=money(prepared.reduce((s,p)=>s+p.price*p.quantity,0)+shipping-discount);
      const pending=old?money(old.pending_total??legacyPending):initial;
      if(total<0)throw Error("The total cannot be negative.");
      if(!editing&&!reserved&&total>0&&initial<=0&&!['COD','Pay later'].includes(mode))throw Error("Record a full or partial payment before creating this order.");
      const adjustments=pids.map((pid,i)=>{
        if(!snaps[i].exists())throw Error("Product no longer exists.");
        const before=oldLines.find(l=>l.product_id===pid),after=prepared.find(l=>l.product_id===pid);
        const held=before?(reserved?Number(before.allocated_quantity??before.quantity):before.quantity):0;
        const available=Number(snaps[i].data()!.stock)+held;
        const allocated=after?(reserved?Math.min(after.quantity,available):after.quantity):0;
        if(allocated>available)throw Error(`Not enough stock for ${snaps[i].data()!.code}.`);
        if(after&&reserved)Object.assign(after,{allocated_quantity:allocated});
        return {pid,snap:snaps[i],delta:held-allocated};
      });
      const recordRef=old?.ref||`${reserved?"RES":"SUM"}-${t.slice(0,10).replaceAll("-","")}-${key.slice(0,8).toUpperCase()}`;
      const seller=old?.seller||(m.role==="Live Seller"?actor:str(body.seller)||actor);
      const fields={customer_id:customerId,channel:choice(body.channel,["Live selling","Direct PM"],"sales channel"),payment_mode:mode,seller,shipping_fee:shipping,discount,total,notes:str(body.notes,1000),revision:Number(old?.revision||0)+1,pending_total:pending};
      let record:Row;
      if(reserved) {
        const eta=body.releaseTiming==="Pending release date"?"Pending release date":validDate(body.reservedUntil,"ETA / release date");
        record={...old,...fields,id:key,ref:recordRef,lines:prepared,status:"Held",reserved_until:eta,order_id:old?.order_id||"reservation-"+key,down_payment:old?.down_payment||initial,verified_total:old?.verified_total||0,created_at:old?.created_at||t};
      } else {
        const collectible=mode==="Pay later"?{released_at:validDate(body.releasedAt,"Date released"),due_at:validDate(body.dueAt,"Payment due date"),remarks:str(body.remarks,1000)}:undefined;
        if(collectible&&collectible.due_at<collectible.released_at)throw Error("Payment due date cannot precede release.");
        const status=old?.status==="Paid"&&Number(old.verified_total)<total?"Confirmed":old?.status||"Confirmed";
        record={...old,...fields,id:key,ref:recordRef,status,verified_total:old?.verified_total||0,tracking:old?.tracking||"",courier:old?.courier||"",shipped_at:old?.shipped_at||null,delivered_at:old?.delivered_at||null,stock_restored:0,created_at:old?.created_at||t,...(collectible?{collectible}:{})};
      }
      tx.set(target,record);
      if(!reserved) {
        tx.set(ref("order_summaries",key),summary(record));
        oldItems.forEach(d=>{if(!prepared.some(p=>p.product_id===d.data().product_id))tx.delete(d.ref)});
        prepared.forEach(p=>{const existing=oldItems.find(d=>d.data().product_id===p.product_id),id=existing?.id||uuid();tx.set(ref("order_items",id),{id,order_id:key,...p})});
        if(mode==="COD")tx.set(ref("cod",key),{id:key,order_id:key,expected:money(Math.max(Number(cod?.data()?.remitted_total||0),total-Number(record.verified_total))),remitted_total:cod?.data()?.remitted_total||0,due_at:cod?.data()?.due_at||null,remarks:cod?.data()?.remarks||""});
      }
      adjustments.forEach(({pid,snap,delta})=>{if(!delta)return;tx.update(snap.ref,{stock:Number(snap.data()!.stock)+delta});const id=uuid();tx.set(ref("stock_moves",id),{id,product_id:pid,quantity:delta,kind:editing?"Edit allocation":reserved?"Reservation":"Order",reference:recordRef,note:editing?"Stock difference only":"",actor,created_at:t})});
      paymentRows(reserved?record.order_id:key,parts,true,reserved?key:undefined).forEach(p=>tx.set(ref("payments",p.id),p));
      log(tx,(reserved?"reservation":"order")+(editing?".edited":".created"),recordRef);
      return {ok:true,ref:recordRef};
    });
  }

  if(action==="reservationStatus") {
    const key=required(body.reservationId,"Reservation",100),status=choice(body.status,["Confirmed","Cancelled"],"reservation action");
    return runTransaction(db,async tx=>{
      const r=await tx.get(ref("reservations",key));if(!r.exists())throw Error("Reservation not found.");
      const old=r.data();owned(old);
      if(old.status===status)return {ok:true};
      if(old.status!=="Held")throw Error("Reservation is no longer held.");
      const orderId=old.order_id||"reservation-"+key,order=await tx.get(ref("orders",orderId));
      if(order.exists())throw Error("A linked order already exists. Open it in Orders.");
      const initial=await tx.get(ref("payments",orderId+"-initial"));
      if(status==="Cancelled"&&(Number(old.pending_total||0)>0||Number(old.verified_total||0)>0||initial.exists()&&initial.data().status!=="Rejected"))throw Error("This reservation has payments. Confirm it and use the order refund and cancellation flow.");
      const products=await Promise.all(old.lines.map((l:Row)=>tx.get(ref("products",l.product_id))));
      const deltas=old.lines.map((l:Row,i:number)=>{
        const held=Number(l.allocated_quantity??l.quantity),delta=status==="Cancelled"?held:held-l.quantity;
        if(!products[i].exists()||Number(products[i].data()!.stock)+delta<0)throw Error(`Awaiting stock for ${l.code}. Add stock before confirming.`);
        return delta;
      });
      if(status==="Confirmed") {
        const orderRef=`SUM-${t.slice(0,10).replaceAll("-","")}-${orderId.replace("reservation-","").slice(0,8).toUpperCase()}`;
        const record={id:orderId,ref:orderRef,reservation_id:key,customer_id:old.customer_id,channel:old.channel,payment_mode:old.payment_mode,seller:old.seller,shipping_fee:old.shipping_fee,discount:old.discount,total:old.total,notes:old.notes,status:"Confirmed",verified_total:old.verified_total||0,pending_total:old.pending_total??(initial.exists()&&initial.data().status==="Pending"?initial.data().amount:0),revision:1,tracking:"",courier:"",shipped_at:null,delivered_at:null,stock_restored:0,created_at:t,...(old.collectible?{collectible:old.collectible}:{})};
        if(old.payment_mode==="Pay later")throw Error("Choose a payment arrangement for this reservation before confirming.");
        tx.set(ref("orders",orderId),record);tx.set(ref("order_summaries",orderId),summary(record));
        old.lines.forEach((l:Row)=>{const id=uuid();const line={...l};delete line.allocated_quantity;tx.set(ref("order_items",id),{id,order_id:orderId,...line})});
        if(old.payment_mode==="COD")tx.set(ref("cod",orderId),{id:orderId,order_id:orderId,expected:money(Math.max(0,old.total-(old.verified_total||0))),remitted_total:0,due_at:null,remarks:""});
      }
      products.forEach((p,i)=>{if(!deltas[i])return;tx.update(p.ref,{stock:Number(p.data()!.stock)+deltas[i]});const id=uuid();tx.set(ref("stock_moves",id),{id,product_id:old.lines[i].product_id,quantity:deltas[i],kind:status==="Cancelled"?"Reservation cancelled":"Advance order",reference:old.ref,note:status==="Cancelled"?"Held boxes released":"Only unallocated boxes deducted",actor,created_at:t})});
      tx.update(r.ref,{status,order_id:orderId});log(tx,"reservation."+status.toLowerCase(),old.ref);
      return {ok:true};
    });
  }

  if(action==="payment") {
    const orderId=required(body.orderId,"Order",100),requestId=required(body.requestId,"Request ID",100);
    const parts=body.splitPayment?paymentParts({...body,paymentMode:"Split Payment"}):[{amount:amount(body.amount),method:choice(body.method,["GCash","Bank transfer","Cash"],"method"),reference:str(body.reference,100),paid_at:paymentTimestamp(body.paymentDate,body.paymentTime)}];
    const total=money(parts.reduce((s,p)=>s+p.amount,0));
    const beforePayment=(await getDoc(ref("orders",orderId))).data();
    const legacy=beforePayment?.pending_total===undefined?await pendingFor(orderId):0;
    return runTransaction(db,async tx=>{
      const o=await tx.get(ref("orders",orderId)),marker=await tx.get(ref("payments",requestId+"-0"));
      if(marker.exists()){if(marker.data().order_id!==orderId)throw Error("Request already used.");return {ok:true};}
      if(!o.exists()||!isActiveOrder(o.data()))throw Error("Choose an active order.");
      const old=o.data();
      const pending=money(old.pending_total??legacy);
      tx.update(o.ref,{pending_total:money(pending+total)});
      paymentRows(orderId,parts,false).forEach(p=>tx.set(ref("payments",p.id),p));log(tx,"payment.recorded",orderId);
      return {ok:true};
    });
  }

  if(action==="editPayment") {
    const paymentId=required(body.paymentId,"Payment",100), requestId=required(body.requestId,"Request ID",100);
    const changes={amount:amount(body.amount),method:choice(body.method,["GCash","Bank transfer","Cash"],"method"),reference:str(body.reference,100),paid_at:paymentTimestamp(body.paymentDate,body.paymentTime)};
    const reason=required(body.reason,"Reason for editing",500);
    const before=(await getDoc(ref("payments",paymentId))).data();
    const legacy=before?await pendingFor(before.order_id):0;
    return runTransaction(db,async tx=>{
      const p=await tx.get(ref("payments",paymentId));
      if(!p.exists())throw Error("Payment not found.");
      const oldPayment=p.data();
      if(oldPayment.edit_request_id===requestId)return {ok:true};
      if(Number(oldPayment.revision||0)!==Number(body.revision||0))throw Error("This payment changed. Close the form and reopen it before saving.");
      const o=await tx.get(ref("orders",oldPayment.order_id));
      const r=!o.exists()&&oldPayment.reservation_id?await tx.get(ref("reservations",oldPayment.reservation_id)):null;
      const old=o.exists()?o.data():r?.data();
      if(!old||!o.exists()&&old.status!=="Held")throw Error("The payment's order or held reservation was not found.");
      const cod=o.exists()&&old.payment_mode==="COD"?await tx.get(ref("cod",o.id)):null;
      const delta=money(changes.amount-Number(oldPayment.amount));
      const verified=money(Number(old.verified_total||0)+(oldPayment.status==="Verified"?delta:0));
      const pending=money(Number(old.pending_total??legacy)+(oldPayment.status==="Pending"?delta:0));
      if(verified<0||pending<0)throw Error("Payment totals need review before this correction can be saved.");
      const fields={verified_total:verified,pending_total:pending,payment_event:paymentId};
      const updated={...changes,revision:Number(oldPayment.revision||0)+1,edited_at:t,edited_by:actor,edit_reason:reason,edit_request_id:requestId};
      tx.update(p.ref,updated);
      if(o.exists()) {
        const status=old.payment_mode!=="COD"&&["Confirmed","Paid"].includes(old.status)?(verified>=old.total?"Paid":"Confirmed"):old.status;
        tx.update(o.ref,{...fields,status});tx.update(ref("order_summaries",o.id),{verified_total:verified,status});
        if(cod?.exists())tx.update(cod.ref,{expected:money(Math.max(Number(cod.data().remitted_total||0),old.total-verified))});
      } else if(r) {
        tx.update(r.ref,{...fields,...(oldPayment.is_down_payment===1?{down_payment:money(Number(old.down_payment||0)+delta)}:{})});
      }
      const pick=(v:Row)=>Object.fromEntries(["amount","method","reference","paid_at","status"].map(k=>[k,v[k]??null]));
      log(tx,"payment.edited",paymentId,JSON.stringify({reason,before:pick(oldPayment),after:pick({...oldPayment,...changes})}));
      return {ok:true};
    });
  }

  if(action==="verifyPayment") {
    const beforeReview=(await getDoc(ref("payments",required(body.paymentId,"Payment",100)))).data();
    const legacy=beforeReview?await pendingFor(beforeReview.order_id):0;
    return runTransaction(db,async tx=>{
      const p=await tx.get(ref("payments",required(body.paymentId,"Payment",100)));
      if(!p.exists())throw Error("Payment not found.");
      const next=body.verified?"Verified":"Rejected";
      if(p.data().status===next)return {ok:true};
      if(p.data().status!=="Pending")throw Error("Payment no longer pending.");
      const payment=p.data(),o=await tx.get(ref("orders",payment.order_id));
      const r=!o.exists()&&payment.reservation_id?await tx.get(ref("reservations",payment.reservation_id)):null;
      const old=o.exists()?o.data():r?.data();
      if(!old||o.exists()&&!isActiveOrder(old)&&body.verified||!o.exists()&&old.status!=="Held")throw Error("Choose an active order or held reservation.");
      const cod=o.exists()&&old.payment_mode==="COD"?await tx.get(ref("cod",o.id)):null;
      const verified=money(Number(old.verified_total||0)+(body.verified?payment.amount:0));
      const pending=money(Math.max(0,Number(old.pending_total??legacy)-payment.amount));
      const fields={verified_total:verified,payment_event:p.id,pending_total:pending};
      tx.update(p.ref,{status:next,verified_by:actor});
      if(o.exists()) {
        const status=next==="Verified"&&old.payment_mode!=="COD"&&old.status==="Confirmed"&&verified>=old.total?"Paid":old.status;
        tx.update(o.ref,{...fields,status});tx.update(ref("order_summaries",o.id),{verified_total:verified,status});
        if(cod?.exists()&&body.verified)tx.update(cod.ref,{expected:money(Math.max(Number(cod.data().remitted_total||0),old.total-verified))});
      } else if(r)tx.update(r.ref,fields);
      log(tx,"payment.reviewed",p.id,next);return {ok:true};
    });
  }

  if(action==="orderStatus") {
    const orderId=required(body.orderId,"Order",100),status=choice(body.status,["Confirmed","Paid","Shipped","Delivered","Cancelled","RTS"],"order status");
    const beforeStatus=(await getDoc(ref("orders",orderId))).data();
    const lineRefs=await list("order_items","order_id",orderId);
    const legacyPending=status==="Shipped"&&beforeStatus?.pending_total===undefined?await pendingFor(orderId):0;
    return runTransaction(db,async tx=>{
      const snap=await tx.get(ref("orders",orderId));if(!snap.exists())throw Error("Order not found.");
      const o=snap.data();owned(o);
      if(Number(o.revision||0)!==Number(beforeStatus?.revision||0))throw Error("Order items changed. Reopen its shipment details.");
      if(!isActiveOrder(o)){if(o.status===status)return {ok:true};throw Error("A closed order cannot be changed.");}
      if(status==="Paid"&&o.verified_total<o.total)throw Error("Verify the full payment first.");
      if(status==="RTS"&&!["Shipped","Delivered"].includes(o.status))throw Error("Only shipped orders can be marked RTS.");
      const lines=(await Promise.all(lineRefs.map(l=>tx.get(l.ref)))).map(l=>{if(!l.exists())throw Error("Order changed. Reopen its shipment details.");return l.data()});
      const tracks=trackingNumbers(body.trackingNumbers??body.tracking??o.tracking_numbers??o.tracking);
      if(status==="Shipped") {
        if(Number(o.pending_total??legacyPending)>0)throw Error("Review pending payments before shipping so the courier balance is accurate.");
        if(!tracks.length||tracks.length!==lines.reduce((s,i)=>s+Number(i.quantity),0))throw Error("Enter one unique tracking number for each box in this order.");
      }
      const restore=["Cancelled","RTS"].includes(status)&&!o.stock_restored&&(status==="Cancelled"||Boolean(body.restoreStock));
      const products=restore?await Promise.all(lines.map(l=>tx.get(ref("products",l.product_id)))):[];
      if(products.some(p=>!p.exists()))throw Error("A product is missing. Restore the product before returning stock.");
      const fields={status,tracking:tracks[0]||o.tracking,tracking_numbers:tracks,courier:str(body.courier,100)||o.courier,shipped_at:status==="Shipped"?o.shipped_at||t:o.shipped_at,delivered_at:status==="Delivered"?o.delivered_at||t:o.delivered_at,stock_restored:restore?1:o.stock_restored};
      tx.update(snap.ref,fields);const publicFields={status:fields.status,tracking:fields.tracking,tracking_numbers:fields.tracking_numbers,courier:fields.courier,shipped_at:fields.shipped_at,delivered_at:fields.delivered_at};tx.update(ref("order_summaries",orderId),publicFields);
      if(restore)lines.forEach((l,i)=>{tx.update(products[i].ref,{stock:Number(products[i].data()!.stock)+l.quantity});const id=uuid();tx.set(ref("stock_moves",id),{id,product_id:l.product_id,quantity:l.quantity,kind:status,reference:o.ref,note:"Stock returned once",actor,created_at:t})});
      log(tx,"order.status",o.ref,status);return {ok:true};
    });
  }

  if(action==="collectibleDetails") {
    return runTransaction(db,async tx=>{
      const o=await tx.get(ref("orders",required(body.orderId,"Order",100)));
      if(!o.exists()||o.data().payment_mode!=="Pay later"||!isActiveOrder(o.data()))throw Error("Choose an active collectible.");
      const old=o.data();owned(old);
      const collectible={released_at:validDate(body.releasedAt,"Date released"),due_at:validDate(body.dueAt,"Payment due date"),remarks:str(body.remarks,1000)};
      if(collectible.due_at<collectible.released_at)throw Error("Payment due date cannot precede release.");
      tx.update(o.ref,{collectible});log(tx,"collectible.updated",old.ref);return {ok:true};
    });
  }
  throw Error("Unknown commerce action.");
}
