import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import ts from "typescript";

// Compile the actual business modules, without a test-only reimplementation.
mkdirSync("work/commerce-tests",{recursive:true});
for(const name of ["permissions","commerce","commerce-actions"]) {
 const js=ts.transpileModule(readFileSync(`src/${name}.ts`,"utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replaceAll('"./permissions"','"./permissions.js"').replaceAll('"./commerce"','"./commerce.js"');
 writeFileSync(`work/commerce-tests/${name}.js`,js);
}
const {inventoryValue,potentialProfit,paymentBalance,trackingNumbers,salesPerformance,paymentParts,validDate,manilaDay}=await import("../work/commerce-tests/commerce.js");
assert.equal(inventoryValue([{stock:4,capital:250},{stock:0,capital:500},{stock:3,capital:100}]),1300);
assert.equal(potentialProfit({stock:4,capital:250,price:400}),600);
assert.equal(potentialProfit({stock:2,capital:100,price:0}),-200);
assert.equal(paymentBalance({id:"o",total:1000,verified_total:200,pending_total:300}).available,500);
assert.equal(paymentBalance({id:"o",total:1000,verified_total:200,collectible:{due_at:"2026-01-01"}},[],0,"2026-01-02").status,"Overdue");
assert.equal(paymentBalance({id:"o",total:1000,verified_total:1000,collectible:{due_at:"2026-01-01"}},[],0,"2026-01-02").status,"Fully Paid");
assert.equal(paymentBalance({id:"o",total:1000,verified_total:200,collectible:{due_at:"2026-01-02"}},[],0,"2026-01-02").status,"Partially Paid");
assert.equal(paymentBalance({id:"o",total:1000},[{order_id:"o",status:"Pending",amount:300}]).available,700);
assert.equal(paymentBalance({id:"o",total:1000,verified_total:1200,pending_total:50}).overpayment,200);
assert.equal(paymentBalance({id:"o",total:1000,verified_total:1200,pending_total:50}).projectedOverpayment,250);
assert.equal(paymentBalance({id:"o",total:1000,verified_total:1200}).remaining,0);
assert.equal(paymentBalance({id:"o",total:1000,verified_total:800},[],300).overpayment,100);
assert.equal(paymentParts({paymentMode:"Split Payment",paymentDate:"2026-01-01",paymentTime:"12:00",paymentParts:[{amount:400,method:"GCash"},{amount:4898,method:"GCash"},{amount:"",method:"",reference:""}]}).length,2);
assert.throws(()=>paymentParts({paymentMode:"Split Payment",paymentDate:"2026-01-01",paymentTime:"12:00",paymentParts:[{amount:"",method:"GCash"}]}),/valid amount/);
const datedParts=paymentParts({paymentMode:"Split Payment",paymentParts:[{amount:400,method:"GCash",paymentDate:"2026-01-01",paymentTime:"09:15"},{amount:4898,method:"GCash",paymentDate:"2026-01-02",paymentTime:"18:45"},{amount:"",method:"",paymentDate:"2026-01-03",paymentTime:"12:00"}]});
assert.deepEqual(datedParts.map(p=>p.paid_at),["2026-01-01T01:15:00.000Z","2026-01-02T10:45:00.000Z"]);
assert.throws(()=>paymentParts({paymentMode:"Split Payment",paymentParts:[{amount:1,method:"Cash",paymentDate:"2099-01-01",paymentTime:"12:00"}]}),/future/);
assert.throws(()=>paymentParts({paymentMode:"Split Payment",paymentDate:"2026-01-01",paymentTime:"12:00",paymentParts:[{amount:1,method:"Cash",paymentDate:"",paymentTime:"12:00"}]}),/required/);
assert.equal(manilaDay("2026-12-11T17:00:00Z"),"2026-12-12");
assert.throws(()=>trackingNumbers("A\nA"),/unique/);
assert.deepEqual(trackingNumbers("A\nB\nC\nD"),["A","B","C","D"]);
assert.throws(()=>validDate("2026-02-30","Date"),/valid/);
assert.throws(()=>paymentParts({paymentMode:"Split Payment",paymentParts:[{amount:-1}]}),/valid amount/);
const performance=salesPerformance([{id:"a",status:"Confirmed",channel:"Live selling"},{id:"b",status:"Cancelled",channel:"Direct PM"},{id:"c",status:"Delivered",channel:"Direct PM"}],[{order_id:"a",code:"KIDS",quantity:32},{order_id:"b",code:"KIDS",quantity:50},{order_id:"c",code:"KIDS",quantity:4},{order_id:"a",code:"FREE",quantity:1,freebie:1}]);
assert.deepEqual(performance.channels,[["Live selling",32],["Direct PM",4]]);
assert.equal(performance.codes.length,2);
console.log("Inventory capital/profit, payment balances/statuses, tracking validation, Manila dates and sales aggregation passed.");

if(!process.env.FIRESTORE_EMULATOR_HOST)process.exit(0);
const {initializeTestEnvironment,assertFails}=await import("@firebase/rules-unit-testing");
const {commerceAct}=await import("../work/commerce-tests/commerce-actions.js");
const env=await initializeTestEnvironment({projectId:"summeros-commerce-test",firestore:{rules:readFileSync("firestore.rules","utf8")}});
const email="admin@example.com",member={id:email,email,role:"Admin",active:1,permissions:"[]"};
const compat=env.authenticatedContext(email,{email,email_verified:true}).firestore(),db=compat._delegate;
const read=async(table,id)=>(await compat.doc(table+"/"+id).get()).data();
const rows=async(table)=>(await compat.collection(table).get()).docs.map(d=>d.data());
const stamp=new Date().toISOString(), local=new Date(Date.now()-120000+28800000).toISOString();
const base={customerId:"c",channel:"Direct PM",paymentMode:"GCash",shippingFee:0,discount:0,lines:[{productId:"KIDS",quantity:2}],initialAmount:200,paymentDate:local.slice(0,10),paymentTime:local.slice(11,16),releaseTiming:"Pending release date"};
const act=async(action,body)=>{try{return await commerceAct(db,member,action,body)}catch(e){throw new Error(action+": "+e.message,{cause:e})}};
try {
 await env.withSecurityRulesDisabled(async ctx=>{
  const f=ctx.firestore();
  for(const [who,role] of [[email,"Admin"],["seller@example.com","Live Seller"],["accountant@example.com","Accounting"],["viewer@example.com","Client Viewer"]])await f.doc("members/"+who).set({id:who,email:who,role,active:1,permissions:"[]",permission_scopes:[],salary_type:"daily",salary_rate:0,name:role,created_at:stamp});
  await f.doc("customers/c").set({id:"c",name:"Customer",phone:"09123456789",address:"Shipping address",facebook:"FB",restricted:0,notes:"",created_at:stamp});
  for(const [code,price,stock] of [["KIDS",500,10],["ZERO",300,0],["OTHER",400,10]])await f.doc("products/"+code).set({id:code,code,name:code,price,stock,incoming:0,low_at:1,is_freebie:0,category:"Boxes",supplier:"",created_at:stamp});
 });
 // Reserve 2 boxes; edit to 3, then 1, then replace one product entirely.
 await act("reservation",{...base,requestId:"reservation-one"});
 assert.equal((await read("products","KIDS")).stock,8);
 await act("reservation",{...base,requestId:"reservation-one"});
 assert.equal((await read("products","KIDS")).stock,8);
 let r=await read("reservations","reservation-one");
 const editReservation=async(lines)=>{await act("editReservation",{...base,lines,reservationId:r.id,linkedOrderId:r.order_id,revision:r.revision});r=await read("reservations",r.id)};
 await editReservation([{productId:"KIDS",quantity:3}]);assert.equal((await read("products","KIDS")).stock,7);
 await editReservation([{productId:"KIDS",quantity:1}]);assert.equal((await read("products","KIDS")).stock,9);
 await assert.rejects(act("editReservation",{...base,reservationId:r.id,linkedOrderId:r.order_id,revision:1}),/changed/);
 await assert.rejects(act("reservationStatus",{reservationId:r.id,status:"Cancelled"}),/payments/);
 await act("verifyPayment",{paymentId:r.order_id+"-initial",verified:true});
 await act("reservationStatus",{reservationId:r.id,status:"Confirmed"});
 await act("reservationStatus",{reservationId:r.id,status:"Confirmed"});
 assert.equal((await rows("orders")).length,1);assert.equal((await read("products","KIDS")).stock,9);
 let o=await read("orders",r.order_id);assert.equal(o.verified_total,200);assert.equal(o.pending_total,0);
 await act("payment",{...base,orderId:o.id,requestId:"balance-payment",amount:300,method:"Cash"});
 await act("payment",{...base,orderId:o.id,requestId:"balance-payment",amount:300,method:"Cash"});
 assert.equal((await rows("payments")).length,2);
 await act("payment",{...base,orderId:o.id,requestId:"overpay",amount:1,method:"Cash"});
 await act("verifyPayment",{paymentId:"overpay-0",verified:false});
 await act("verifyPayment",{paymentId:"balance-payment-0",verified:true});
 await act("verifyPayment",{paymentId:"balance-payment-0",verified:true});
 o=await read("orders",o.id);assert.equal(o.verified_total,500);assert.equal(o.status,"Paid");
 // Editing paid orders preserves receipts, and only adjusts changed boxes.
 await act("editOrder",{...base,orderId:o.id,revision:o.revision,lines:[{productId:"KIDS",quantity:2}]});
 o=await read("orders",o.id);assert.equal(o.status,"Confirmed");assert.equal(o.total,1000);assert.equal(o.verified_total,500);assert.equal((await read("products","KIDS")).stock,8);
 await act("editOrder",{...base,orderId:o.id,revision:o.revision,lines:[{productId:"OTHER",quantity:2}]});
 o=await read("orders",o.id);assert.equal(o.total,800);assert.equal((await read("products","KIDS")).stock,10);assert.equal((await read("products","OTHER")).stock,8);
 assert.equal((await rows("order_items")).filter(i=>i.order_id===o.id).length,1);
 await act("editOrder",{...base,orderId:o.id,revision:o.revision,lines:[{productId:"OTHER",quantity:1}]});
 o=await read("orders",o.id);assert.equal(paymentBalance(o).overpayment,100);
 await act("editOrder",{...base,orderId:o.id,revision:o.revision,lines:[{productId:"OTHER",quantity:2}]});
 o=await read("orders",o.id);
 // Concurrent receipts both persist, even if their sum exceeds the balance.
 const results=await Promise.allSettled(["race-a","race-b"].map(requestId=>act("payment",{...base,orderId:o.id,requestId,amount:200,method:"Cash"})));
 assert.equal(results.filter(r=>r.status==="fulfilled").length,2);
 assert.equal((await read("orders",o.id)).pending_total,400);
 for(const paymentId of ["race-a-0","race-b-0"])await act("verifyPayment",{paymentId,verified:false});assert.equal((await read("orders",o.id)).pending_total,0);
 // Advance reservations hold only available boxes. Confirmation is all-or-nothing.
 await act("reservation",{...base,requestId:"advance-zero",initialAmount:0,lines:[{productId:"ZERO",quantity:2}]});
 await assert.rejects(act("reservationStatus",{reservationId:"advance-zero",status:"Confirmed"}),/Awaiting stock/);
 await env.withSecurityRulesDisabled(ctx=>ctx.firestore().doc("products/ZERO").update({stock:2}));
 await act("reservationStatus",{reservationId:"advance-zero",status:"Confirmed"});assert.equal((await read("products","ZERO")).stock,0);
 // A split deposit confirmed while pending carries to one order, then verifies.
 await act("reservation",{...base,requestId:"split-reserve",paymentMode:"Split Payment",paymentParts:[{amount:100,method:"GCash",paymentDate:"2026-01-01",paymentTime:"09:15"},{amount:150,method:"Cash",paymentDate:"2026-01-02",paymentTime:"18:45"}]});
 r=await read("reservations","split-reserve");
 assert.equal((await read("payments",r.order_id+"-initial")).paid_at,"2026-01-01T01:15:00.000Z");
 assert.equal((await read("payments",r.order_id+"-initial-1")).paid_at,"2026-01-02T10:45:00.000Z");
 await act("verifyPayment",{paymentId:r.order_id+"-initial",verified:true});
 await act("reservationStatus",{reservationId:r.id,status:"Confirmed"});
 await act("verifyPayment",{paymentId:r.order_id+"-initial-1",verified:true});
 o=await read("orders",r.order_id);assert.equal(o.verified_total,250);assert.equal(o.pending_total,0);
 // Pay-later boxes use Orders and Payments; no second inventory or sales entry.
 const before=(await read("products","OTHER")).stock;
 await act("order",{...base,requestId:"collect-one",paymentMode:"Pay later",initialAmount:0,lines:[{productId:"OTHER",quantity:1}],releasedAt:"2026-12-01",dueAt:"2026-12-10",remarks:"Pay later"});
 o=await read("orders","collect-one");assert.equal(o.total,400);assert.equal((await read("products","OTHER")).stock,before-1);
 assert.equal(paymentBalance(o,[],0,"2026-12-12").status,"Overdue");
 await act("payment",{...base,requestId:"collect-part",orderId:o.id,splitPayment:true,paymentParts:[{amount:100,method:"GCash",paymentDate:"2026-01-03",paymentTime:"07:00"},{amount:300,method:"Cash",paymentDate:"2026-01-04",paymentTime:"15:30"}]});
 assert.equal((await read("payments","collect-part-0")).paid_at,"2026-01-02T23:00:00.000Z");
 assert.equal((await read("payments","collect-part-1")).paid_at,"2026-01-04T07:30:00.000Z");
 await act("verifyPayment",{paymentId:"collect-part-0",verified:true});
 await act("verifyPayment",{paymentId:"collect-part-1",verified:true});
 o=await read("orders",o.id);assert.equal(paymentBalance(o).status,"Fully Paid");assert.equal((await read("products","OTHER")).stock,before-1);
 await act("collectibleDetails",{orderId:o.id,releasedAt:"2026-12-01",dueAt:"2026-12-20",remarks:"Settled"});
 assert.equal((await read("orders",o.id)).collectible.remarks,"Settled");
 // Overpayments are real receipts. Corrections change one existing row and
 // transactionally apply only its delta, including retries and stale editors.
 const receiptCount=(await rows("payments")).length,stockAtPayment=(await read("products","OTHER")).stock;
 await act("payment",{...base,requestId:"extra-receipt",orderId:o.id,amount:50.25,method:"Cash"});
 await act("verifyPayment",{paymentId:"extra-receipt-0",verified:true});
 o=await read("orders",o.id);assert.equal(o.verified_total,450.25);assert.equal(paymentBalance(o).overpayment,50.25);assert.equal(paymentBalance(o).remaining,0);
 const correction={...base,paymentId:"collect-part-1",requestId:"correct-receipt",revision:0,amount:350.50,method:"Bank transfer",reference:"corrected reference",reason:"Correct receipt amount and method"};
 await act("editPayment",correction);await act("editPayment",correction);
 o=await read("orders",o.id);assert.equal(o.verified_total,500.75);assert.equal(o.status,"Paid");assert.equal(paymentBalance(o).overpayment,100.75);
 assert.equal((await read("order_summaries",o.id)).verified_total,500.75);
 let receipt=await read("payments","collect-part-1");assert.equal(receipt.method,"Bank transfer");assert.equal(receipt.status,"Verified");assert.equal(receipt.revision,1);
 assert.equal((await rows("payments")).length,receiptCount+1);assert.equal((await read("products","OTHER")).stock,stockAtPayment);
 await assert.rejects(act("editPayment",{...correction,requestId:"stale-edit",amount:1}),/changed/);
 await act("editPayment",{...correction,requestId:"lower-receipt",revision:1,amount:50});
 o=await read("orders",o.id);assert.equal(o.verified_total,200.25);assert.equal(o.status,"Confirmed");assert.equal(paymentBalance(o).remaining,199.75);
 let auditRows=[];await env.withSecurityRulesDisabled(async ctx=>{auditRows=(await ctx.firestore().collection("audit").get()).docs.map(d=>d.data())});
 assert.ok(auditRows.some(a=>a.action==="payment.edited"&&JSON.parse(a.detail).before.amount===300));
 // Editing a pending receipt changes pending only; rejecting and editing it
 // again cannot turn it into a second paid receipt.
 await act("payment",{...base,requestId:"pending-edit",orderId:o.id,amount:300,method:"GCash"});
 await act("editPayment",{...base,paymentId:"pending-edit-0",requestId:"pending-correct",amount:325,method:"Cash",reason:"Correct pending receipt"});
 o=await read("orders",o.id);assert.equal(o.pending_total,325);assert.equal(o.verified_total,200.25);
 await act("verifyPayment",{paymentId:"pending-edit-0",verified:false});
 await act("editPayment",{...base,paymentId:"pending-edit-0",requestId:"rejected-correct",revision:1,amount:350,method:"Cash",reason:"Correct rejected record"});
 assert.equal((await read("orders",o.id)).pending_total,0);assert.equal((await read("orders",o.id)).verified_total,200.25);
 // A held deposit may exceed its total and be corrected before conversion.
 await act("reservation",{...base,requestId:"over-deposit",initialAmount:1200});
 r=await read("reservations","over-deposit");
 await act("editPayment",{...base,paymentId:r.order_id+"-initial",requestId:"deposit-correct",amount:1400,method:"Cash",reason:"Actual deposit received"});
 r=await read("reservations",r.id);assert.equal(r.down_payment,1400);assert.equal(r.pending_total,1400);
 await act("verifyPayment",{paymentId:r.order_id+"-initial",verified:true});
 await act("editPayment",{...base,paymentId:r.order_id+"-initial",requestId:"deposit-verified-correct",revision:1,amount:1300,method:"Cash",reason:"Verified receipt correction"});
 r=await read("reservations",r.id);assert.equal(r.verified_total,1300);assert.equal(r.down_payment,1300);
 await act("reservationStatus",{reservationId:r.id,status:"Confirmed"});
 assert.equal(paymentBalance(await read("orders",r.order_id)).overpayment,300);
 // Creation also accepts excess receipts, including split payments.
 await act("order",{...base,requestId:"initial-over",initialAmount:1100});
 await act("verifyPayment",{paymentId:"initial-over-initial",verified:true});
 assert.equal(paymentBalance(await read("orders","initial-over")).overpayment,100);
 // Existing COD settlements remain represented when a corrected direct payment
 // brings total receipts beyond the sale. Expected courier balance never goes negative.
 await env.withSecurityRulesDisabled(async ctx=>{
  const f=ctx.firestore(),c={...o,id:"cod-edit",ref:"COD-EDIT",payment_mode:"COD",total:1000,verified_total:100,pending_total:0};
  const {summary}=await import("../work/commerce-tests/commerce-actions.js");
  await f.doc("orders/cod-edit").set(c);await f.doc("order_summaries/cod-edit").set(summary(c));
  await f.doc("cod/cod-edit").set({id:c.id,order_id:c.id,expected:900,remitted_total:300,due_at:null,remarks:""});
  await f.doc("payments/cod-edit-payment").set({id:"cod-edit-payment",order_id:c.id,amount:100,method:"Cash",reference:"",status:"Verified",verified_by:email,proof_key:null,created_at:stamp});
 });
 await act("editPayment",{...base,paymentId:"cod-edit-payment",requestId:"cod-correct",amount:800,method:"Cash",reason:"Actual direct receipt"});
 assert.equal((await read("cod","cod-edit")).expected,300);
 assert.equal(paymentBalance(await read("orders","cod-edit"),[],300).overpayment,100);
 // Rules deny an isolated ledger edit that would leave verified totals stale.
 receipt=await read("payments","collect-part-1");
 await assertFails(compat.doc("payments/"+receipt.id).update({amount:999,revision:receipt.revision+1,edited_by:email,edited_at:stamp,edit_reason:"Must update parent too",edit_request_id:"forged"}));
 // Four boxes can ship with four independent tracking numbers. Repeat RTS
 // handling restores stock once, and cancellation never repeats deductions.
 await act("order",{...base,requestId:"four-boxes",paymentMode:"COD",initialAmount:0,lines:[{productId:"OTHER",quantity:4}]});
 await assert.rejects(act("orderStatus",{orderId:"four-boxes",status:"Shipped",trackingNumbers:"ONE"}),/each box/);
 await act("orderStatus",{orderId:"four-boxes",status:"Shipped",trackingNumbers:"A\nB\nC\nD",courier:"Courier"});
 assert.deepEqual((await read("orders","four-boxes")).tracking_numbers,["A","B","C","D"]);
 const reduced=(await read("products","OTHER")).stock;
 await act("orderStatus",{orderId:"four-boxes",status:"RTS",restoreStock:true});
 await act("orderStatus",{orderId:"four-boxes",status:"RTS",restoreStock:true});
 assert.equal((await read("products","OTHER")).stock,reduced+4);
 await act("order",{...base,requestId:"cancel-me",paymentMode:"COD",initialAmount:0,lines:[{productId:"OTHER",quantity:2}]});
 const beforeCancel=(await read("products","OTHER")).stock;
 await act("orderStatus",{orderId:"cancel-me",status:"Cancelled"});
 await act("orderStatus",{orderId:"cancel-me",status:"Cancelled"});
 assert.equal((await read("products","OTHER")).stock,beforeCancel+2);
 // Adopt a legacy order without counters and reserve its existing pending payment.
 await env.withSecurityRulesDisabled(async ctx=>{
  const f=ctx.firestore();const old={...o,id:"legacy",ref:"LEGACY",payment_mode:"Cash",verified_total:0,status:"Confirmed",total:400};
  delete old.pending_total;delete old.payment_event;delete old.collectible;
  await f.doc("orders/legacy").set(old);
  const {summary}=await import("../work/commerce-tests/commerce-actions.js");
  await f.doc("order_summaries/legacy").set(summary(old));
  await f.doc("payments/legacy-initial").set({id:"legacy-initial",order_id:"legacy",amount:100,method:"Cash",status:"Pending",reference:"",proof_key:null,verified_by:null,created_at:stamp,is_down_payment:1});
 });
 await act("payment",{...base,orderId:"legacy",requestId:"legacy-more",amount:200,method:"Cash"});
 assert.equal((await read("orders","legacy")).pending_total,300);
 await act("verifyPayment",{paymentId:"legacy-initial",verified:true});
 assert.equal((await read("orders","legacy")).pending_total,200);
 assert.equal((await read("orders","legacy")).verified_total,100);
 // The full supported 20-product order commits atomically.
 await env.withSecurityRulesDisabled(async ctx=>{
  for(let i=0;i<20;i++)await ctx.firestore().doc("products/MANY"+i).set({id:"MANY"+i,code:"MANY"+i,name:"Box",price:1,stock:2,incoming:0,low_at:0,is_freebie:0,category:"Boxes",supplier:"",created_at:stamp});
 });
 await act("order",{...base,requestId:"twenty-products",initialAmount:1,lines:Array.from({length:20},(_,i)=>({productId:"MANY"+i,quantity:1}))});
 assert.equal((await rows("order_items")).filter(i=>i.order_id==="twenty-products").length,20);
 // A seller may create, edit and confirm only their own reservations.
 const sellerEmail="seller@example.com",sellerDB=env.authenticatedContext(sellerEmail,{email:sellerEmail,email_verified:true}).firestore()._delegate;
 const seller={...member,id:sellerEmail,email:sellerEmail,role:"Live Seller"};
 await commerceAct(sellerDB,seller,"reservation",{...base,requestId:"seller-res",initialAmount:0,lines:[{productId:"OTHER",quantity:1}]});
 await commerceAct(sellerDB,seller,"reservationStatus",{reservationId:"seller-res",status:"Confirmed"});
 await assert.rejects(commerceAct(sellerDB,seller,"editOrder",{...base,orderId:"collect-one",revision:1}));
 await assert.rejects(commerceAct(sellerDB,seller,"editPayment",{...correction,requestId:"seller-correction",revision:2,amount:10}));
 const accountingEmail="accountant@example.com",accountingDB=env.authenticatedContext(accountingEmail,{email:accountingEmail,email_verified:true}).firestore()._delegate;
 await commerceAct(accountingDB,{...member,email:accountingEmail,id:accountingEmail,role:"Accounting"},"editPayment",{...correction,requestId:"accounting-correction",revision:2,amount:60});
 const viewer=env.authenticatedContext("viewer@example.com",{email:"viewer@example.com",email_verified:true}).firestore();
 await assertFails(viewer.doc("orders/collect-one").update({total:1}));
 await assertFails(compat.doc("order_summaries/collect-one").update({total:1}));
 console.log("Commerce transactions passed: reservation edits/conversion, idempotent retries, payment review, concurrent receipts, overpayment and audited payment corrections, stock differences, split deposits, collectibles and role restrictions.");
} finally {await env.cleanup();}
