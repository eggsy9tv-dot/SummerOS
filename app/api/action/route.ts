import { allowed, amount, audit, bad, db, member, money, now, oneOf, required, str, uid } from "@/lib/server";
import { clearDemoData, seedDemoData } from "@/lib/demo";

export const dynamic = "force-dynamic";
type Data = Record<string, unknown>;
const item = async <T>(sql:string, ...args:unknown[]) => db().prepare(sql).bind(...args).first<T>();
const run = async (sql:string, ...args:unknown[]) => db().prepare(sql).bind(...args).run();
const batch = async (statements: D1PreparedStatement[]) => db().batch(statements);
const number = (v:unknown) => {
  const n=Number(v);
  if(!Number.isInteger(n)||n<0||n>1000000) throw new Error("Enter a valid quantity.");
  return n;
};
const nvalue = (v:unknown) => Number(v)||0;
const auditRow = (m:{email:string}, action:string,target:string,detail="")=>audit(m.email,action,target,detail);

export async function POST(request: Request) {
  const m = await member(request);
  if (!m) return bad("Access is restricted.",403);
  if (m.role === "Client Viewer") return bad("Client Viewer access is read only.",403);
  let body: Data;
  try { body = await request.json() as Data; } catch { return bad("Invalid request."); }
  const action = String(body.action||"");
  const scope: Record<string,string> = {
    product:"inventory", stock:"inventory", customer:"customers", restrict:"customers",
    order:"orders", orderStatus:"orders", packed:"orders-read", payment:"payments", verifyPayment:"payments",
    codUpdate:"cod", remittance:"cod", bulkRemittance:"cod", expense:"expenses", member:"owner",
    attendance:"attendance", attendanceCorrection:"owner", payroll:"payroll",
    releasePayroll:"payroll", return:"returns", approveReturn:"owner",
    concern:"concerns", concernStatus:"concerns", invoiceTemplate:"owner",
    seedDemo:"owner", clearDemo:"owner",
  };
  if (!scope[action] || !(scope[action]==="owner" ? m.role==="Owner" : allowed(m,scope[action]) || action==="attendance" && m.role!=="Client Viewer")) return bad("You do not have permission for this action.",403);
  try {
    const t=now(), id=uid();
    switch(action) {
      case "seedDemo": {
        await seedDemoData(m.email);
        break;
      }
      case "clearDemo": {
        if (body.confirm !== "REMOVE") throw new Error("Type REMOVE to confirm sample data removal.");
        await clearDemoData(m.email);
        break;
      }
      case "product": {
        const code=required(body.code,"Product code",40).toUpperCase();
        await batch([
          db().prepare("INSERT INTO products (id,code,name,category,supplier,capital,price,stock,incoming,low_at,is_freebie,created_at) VALUES (?,?,?,?,?,?,?,0,?,?,?,?)")
            .bind(id,code,required(body.name,"Product name"),str(body.category)||"General",str(body.supplier),amount(body.capital,true),amount(body.price,true),number(body.incoming||0),number(body.lowAt||5),body.isFreebie?1:0,t),
          auditRow(m,"product.created",code),
        ]);
        break;
      }
      case "stock": {
        const product=await item<{stock:number,code:string}>("SELECT stock,code FROM products WHERE id=?",body.productId);
        if(!product) throw new Error("Product not found.");
        const kind=oneOf(body.kind,["Stock in","Stock out","Damage","Missing","Correction"],"stock movement");
        const delta=Number(body.quantity);
        if(!Number.isInteger(delta)||!delta||Math.abs(delta)>1000000) throw new Error("Enter a nonzero whole-number stock change.");
        if(kind==="Stock in"&&delta<0||["Stock out","Damage","Missing"].includes(kind)&&delta>0) throw new Error("Check the stock change direction.");
        if(product.stock+delta<0) throw new Error("Insufficient stock.");
        await batch([
          db().prepare("UPDATE products SET stock=stock+? WHERE id=?").bind(delta,body.productId),
          db().prepare("INSERT INTO stock_moves (id,product_id,quantity,kind,reference,note,actor,created_at) VALUES (?,?,?,?,?,?,?,?)").bind(id,body.productId,delta,kind,"",str(body.note),m.email,t),
          auditRow(m,"stock.adjusted",product.code,`${kind}: ${delta}`),
        ]);
        break;
      }
      case "customer": {
        await batch([
          db().prepare("INSERT INTO customers (id,name,facebook,phone,address,restricted,notes,created_at) VALUES (?,?,?,?,?,0,?,?)")
            .bind(id,required(body.name,"Customer name"),str(body.facebook),required(body.phone,"Contact number",40),required(body.address,"Shipping address",500),str(body.notes,1000),t),
          auditRow(m,"customer.created",id),
        ]);
        break;
      }
      case "restrict": {
        await batch([
          db().prepare("UPDATE customers SET restricted=? WHERE id=?").bind(body.restricted?1:0,body.customerId),
          auditRow(m,"customer.restriction",str(body.customerId),String(!!body.restricted)),
        ]);
        break;
      }
      case "order": {
        const customer=await item<{id:string,restricted:number,address:string,phone:string}>("SELECT id,restricted,address,phone FROM customers WHERE id=?",body.customerId);
        if(!customer) throw new Error("Choose a customer.");
        if(!customer.address||!customer.phone) throw new Error("Customer contact number and complete shipping address are required.");
        if(customer.restricted && m.role!=="Owner") throw new Error("Restricted customer. Owner review required.");
        const lines=Array.isArray(body.lines)?body.lines as Data[]:[];
        if(!lines.length||lines.length>30) throw new Error("Add at least one product.");
        const requested=new Map<string,number>();
        const freebies=new Set<string>();
        for(const l of lines) { const pid=String(l.productId); const qty=number(l.quantity); if(qty<1) throw new Error("Quantity must be at least one."); if(requested.has(pid)) throw new Error("Choose each product only once per order."); requested.set(pid,qty); if(l.freebie) freebies.add(pid); }
        const prepared: {id:string;code:string;name:string;stock:number;price:number;capital:number;qty:number;freebie:boolean}[]=[];
        for(const [pid,qty] of requested) {
          const p=await item<{id:string;code:string;name:string;stock:number;price:number;capital:number}>("SELECT * FROM products WHERE id=?",pid);
          if(!p) throw new Error("Product no longer exists.");
          if(p.stock<qty) throw new Error(`Not enough stock for ${p.code}.`);
          prepared.push({...p,qty,freebie:freebies.has(pid)});
        }
        const shipping=amount(body.shippingFee,true), discount=amount(body.discount,true);
        const subtotal=prepared.reduce((s,p)=>s+(p.freebie?0:p.price*p.qty),0);
        const total=money(subtotal+shipping-discount);
        if(total<0) throw new Error("Discount exceeds the order total.");
        const capital=money(prepared.reduce((s,p)=>s+p.capital*p.qty,0));
        const mode=oneOf(body.paymentMode,["GCash","Bank transfer","Cash","COD"],"payment mode");
        const channel=oneOf(body.channel,["Live selling","Direct PM"],"sales channel");
        const ref=`SUM-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${id.slice(0,8).toUpperCase()}`;
        const stmts:D1PreparedStatement[]=[
          db().prepare("INSERT INTO orders (id,ref,customer_id,channel,payment_mode,status,seller,shipping_fee,discount,total,capital,tracking,courier,stock_restored,notes,created_at) VALUES (?,?,?,?,?,'Confirmed',?,?,?,?,?,'','',0,?,?)")
            .bind(id,ref,customer.id,channel,mode,str(body.seller)||m.email,shipping,discount,total,capital,str(body.notes,1000),t),
        ];
        for(const p of prepared) {
          stmts.push(db().prepare("INSERT INTO order_items (id,order_id,product_id,name,code,quantity,price,capital,freebie) VALUES (?,?,?,?,?,?,?,?,?)")
            .bind(uid(),id,p.id,p.name,p.code,p.qty,p.freebie?0:p.price,p.capital,p.freebie?1:0));
          stmts.push(db().prepare("UPDATE products SET stock=stock-? WHERE id=?").bind(p.qty,p.id));
          stmts.push(db().prepare("INSERT INTO stock_moves (id,product_id,quantity,kind,reference,note,actor,created_at) VALUES (?,?,?,'Order',?,'',?,?)")
            .bind(uid(),p.id,-p.qty,ref,m.email,t));
        }
        if(mode==="COD") stmts.push(db().prepare("INSERT INTO cod (id,order_id,expected,remarks) VALUES (?,?,?,'')").bind(uid(),id,total));
        stmts.push(auditRow(m,"order.created",ref));
        await batch(stmts);
        return Response.json({ok:true,ref});
      }
      case "orderStatus": {
        const o=await item<{id:string,ref:string,status:string,stock_restored:number,payment_mode:string,total:number}>("SELECT * FROM orders WHERE id=?",body.orderId);
        if(!o) throw new Error("Order not found.");
        const status=oneOf(body.status,["Confirmed","Paid","Shipped","Delivered","Cancelled","RTS"],"status");
        if(["Cancelled","RTS"].includes(o.status)) throw new Error("A closed order cannot be changed.");
        if(status==="Paid") {
          const verified=await item<{total:number}>("SELECT coalesce(sum(amount),0) AS total FROM payments WHERE order_id=? AND status='Verified'",o.id);
          if((verified?.total||0)<o.total) throw new Error("Verify the full payment before marking this order Paid.");
        }
        if(status==="Shipped" && !str(body.tracking)) throw new Error("Enter a tracking number.");
        if(status==="RTS" && !["Shipped","Delivered"].includes(o.status)) throw new Error("Only shipped orders can be marked RTS.");
        const stmts:D1PreparedStatement[]=[
          db().prepare("UPDATE orders SET status=?,tracking=CASE WHEN ?='' THEN tracking ELSE ? END,courier=CASE WHEN ?='' THEN courier ELSE ? END,shipped_at=CASE WHEN ?='Shipped' THEN ? ELSE shipped_at END,delivered_at=CASE WHEN ?='Delivered' THEN ? ELSE delivered_at END WHERE id=?")
            .bind(status,str(body.tracking,100),str(body.tracking,100),str(body.courier,100),str(body.courier,100),status,t,status,t,o.id),
        ];
        if(["Cancelled","RTS"].includes(status) && !o.stock_restored && (status==="Cancelled" || !!body.restoreStock)) {
          const lines=(await db().prepare("SELECT product_id,quantity FROM order_items WHERE order_id=?").bind(o.id).all()).results as {product_id:string;quantity:number}[];
          for(const line of lines) {
            stmts.push(db().prepare("UPDATE products SET stock=stock+? WHERE id=?").bind(line.quantity,line.product_id));
            stmts.push(db().prepare("INSERT INTO stock_moves (id,product_id,quantity,kind,reference,note,actor,created_at) VALUES (?,?,?,?,?,?,?,?)")
              .bind(uid(),line.product_id,line.quantity,status,o.ref,"Stock returned",m.email,t));
          }
          stmts.push(db().prepare("UPDATE orders SET stock_restored=1 WHERE id=?").bind(o.id));
        }
        stmts.push(auditRow(m,"order.status",o.ref,status));
        await batch(stmts);
        break;
      }
      case "packed": {
        const o=await item<{id:string,ref:string,status:string}>("SELECT id,ref,status FROM orders WHERE id=?",body.orderId);
        if(!o||["Cancelled","RTS","Delivered"].includes(o.status)) throw new Error("Order is not awaiting packing.");
        const packed=await item<{id:string}>("SELECT id FROM audit WHERE action='order.packed' AND target=?",o.ref);
        if(packed) throw new Error("Order already marked packed.");
        await auditRow(m,"order.packed",o.ref).run();
        break;
      }
      case "payment": {
        const o=await item<{id:string,status:string}>("SELECT id,status FROM orders WHERE id=?",body.orderId);
        if(!o||["Cancelled","RTS"].includes(o.status)) throw new Error("Choose an active order.");
        await batch([
          db().prepare("INSERT INTO payments (id,order_id,amount,method,status,reference,proof_key,created_at) VALUES (?,?,?,?,'Pending',?,?,?)")
            .bind(id,o.id,amount(body.amount),oneOf(body.method,["GCash","Bank transfer","Cash"],"method"),str(body.reference,100),str(body.proofKey,200)||null,t),
          auditRow(m,"payment.recorded",o.id),
        ]);
        break;
      }
      case "verifyPayment": {
        const p=await item<{id:string,status:string,order_id:string,amount:number}>("SELECT * FROM payments WHERE id=?",body.paymentId);
        if(!p||p.status!=="Pending") throw new Error("Payment is no longer pending.");
        const next=body.verified?"Verified":"Rejected";
        const o=await item<{total:number,payment_mode:string,status:string}>("SELECT total,payment_mode,status FROM orders WHERE id=?",p.order_id);
        const existing=await item<{total:number}>("SELECT coalesce(sum(amount),0) AS total FROM payments WHERE order_id=? AND status='Verified'",p.order_id);
        if(next==="Verified"&&o&&nvalue(existing?.total)+p.amount>o.total+0.001) throw new Error("Verified payments exceed the order total.");
        const fullyPaid=next==="Verified"&&o?.payment_mode!=="COD"&&o?.status==="Confirmed"&&nvalue(existing?.total)+p.amount>=nvalue(o?.total);
        await batch([
          db().prepare("UPDATE payments SET status=?,verified_by=? WHERE id=?").bind(next,m.email,p.id),
          db().prepare("UPDATE cod SET expected=max(0,expected-?) WHERE order_id=? AND ?='Verified'").bind(p.amount,p.order_id,next),
          ...(fullyPaid?[db().prepare("UPDATE orders SET status='Paid' WHERE id=?").bind(p.order_id)]:[]),
          auditRow(m,"payment.reviewed",p.id,next),
        ]);
        break;
      }
      case "codUpdate": {
        const c=await item<{id:string}>("SELECT id FROM cod WHERE id=?",body.codId);
        if(!c) throw new Error("COD record not found.");
        await batch([
          db().prepare("UPDATE cod SET due_at=?,remarks=? WHERE id=?").bind(str(body.dueAt)||null,str(body.remarks,1000),c.id),
          auditRow(m,"cod.updated",c.id),
        ]);
        break;
      }
      case "remittance": {
        const c=await item<{id:string,expected:number,order_id:string}>("SELECT id,expected,order_id FROM cod WHERE id=?",body.codId);
        if(!c) throw new Error("COD record not found.");
        const o=await item<{status:string}>("SELECT status FROM orders WHERE id=?",c.order_id);
        if(o?.status!=="Delivered") throw new Error("Only delivered parcels can receive a COD remittance.");
        const prior=await item<{total:number}>("SELECT coalesce(sum(amount+deduction),0) AS total FROM remittances WHERE cod_id=?",c.id);
        const cash=amount(body.amount,true), deduction=amount(body.deduction,true);
        if(cash+deduction<=0) throw new Error("Enter a remitted amount or courier deduction.");
        if(cash+deduction>money(c.expected-nvalue(prior?.total))+0.001) throw new Error("Remittance exceeds the outstanding COD amount.");
        await batch([
          db().prepare("INSERT INTO remittances (id,cod_id,amount,deduction,reference,proof_key,date,actor,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
            .bind(id,c.id,cash,deduction,str(body.reference,100),str(body.proofKey,200)||null,required(body.date,"Remittance date",20),m.email,t),
          auditRow(m,"cod.remittance",c.id),
        ]);
        break;
      }
      case "bulkRemittance": {
        const ids=Array.isArray(body.codIds)?body.codIds.map(String).slice(0,100):[];
        if(!ids.length) throw new Error("Select delivered parcels.");
        const date=required(body.date,"Remittance date",20),ref=str(body.reference,100);
        const stmts:D1PreparedStatement[]=[];
        for(const cid of ids) {
          const c=await item<{id:string,expected:number,order_id:string}>("SELECT * FROM cod WHERE id=?",cid);
          if(!c) throw new Error("A COD record was not found.");
          const o=await item<{status:string}>("SELECT status FROM orders WHERE id=?",c.order_id);
          if(o?.status!=="Delivered") throw new Error("Bulk remittance requires delivered parcels.");
          const prior=await item<{total:number}>("SELECT coalesce(sum(amount+deduction),0) AS total FROM remittances WHERE cod_id=?",cid);
          const remaining=money(c.expected-nvalue(prior?.total));
          if(remaining<=0) throw new Error("A selected parcel is already fully remitted.");
          stmts.push(db().prepare("INSERT INTO remittances (id,cod_id,amount,deduction,reference,date,actor,created_at) VALUES (?,?,?,0,?,?,?,?)")
            .bind(uid(),cid,remaining,ref,date,m.email,t));
          stmts.push(auditRow(m,"cod.bulk_remittance",cid,ref));
        }
        await batch(stmts);
        break;
      }
      case "expense": {
        const kind=oneOf(body.kind,["expense","capital","owner withdrawal","payable"],"entry type");
        if(m.role!=="Owner" && kind!=="expense") throw new Error("Only the owner can record capital, payables or withdrawals.");
        await batch([
          db().prepare("INSERT INTO expenses (id,date,category,description,amount,kind,receipt_key,actor,created_at) VALUES (?,?,?,?,?,?,?, ?,?)")
            .bind(id,required(body.date,"Date",20),required(body.category,"Category",80),required(body.description,"Description",500),amount(body.amount),kind,str(body.receiptKey,200)||null,m.email,t),
          auditRow(m,"finance.entry",id,kind),
        ]);
        break;
      }
      case "member": {
        const email=required(body.email,"Email",200).toLowerCase();
        if(!email.includes("@")) throw new Error("Enter a valid email.");
        const role=oneOf(body.role,["Admin","Live Seller","Warehouse","Accounting","Client Viewer"],"role");
        const permissions=role==="Client Viewer"?[]:Array.isArray(body.permissions)?body.permissions.filter(x=>["cod","payroll","expenses","reports","inventory","orders","payments","customers","returns","concerns"].includes(String(x))):[];
        await batch([
          db().prepare("INSERT INTO members (id,email,name,role,active,permissions,salary_type,salary_rate,created_at) VALUES (?,?,?,?,1,?,?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name,role=excluded.role,active=1,permissions=excluded.permissions,salary_type=excluded.salary_type,salary_rate=excluded.salary_rate")
            .bind(id,email,required(body.name,"Name"),role,JSON.stringify(permissions),role==="Client Viewer"?"daily":oneOf(body.salaryType,["daily","monthly"],"salary type"),role==="Client Viewer"?0:amount(body.salaryRate,true),t),
          auditRow(m,"member.saved",email,role),
        ]);
        break;
      }
      case "attendance":
      case "attendanceCorrection": {
        const memberId=action==="attendance"?m.id:required(body.memberId,"Employee");
        const date=required(body.date,"Date",20);
        const existing=await item<{id:string}>("SELECT id FROM attendance WHERE member_id=? AND date=?",memberId,date);
        if(existing && action==="attendance") throw new Error("Attendance for this date is already recorded. Ask the owner to correct it.");
        const status=oneOf(body.status,["Present","Absent","Late","Leave","Rest day"],"attendance status");
        const fields=[status,str(body.timeIn,8)||null,str(body.timeOut,8)||null,str(body.note,500)||null];
        await batch([
          existing ? db().prepare("UPDATE attendance SET status=?,time_in=?,time_out=?,note=?,corrected=1,approved_by=? WHERE id=?").bind(...fields,m.email,existing.id)
            : db().prepare("INSERT INTO attendance (id,member_id,date,status,time_in,time_out,note,corrected,approved_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
              .bind(id,memberId,date,...fields,action==="attendanceCorrection"?1:0,action==="attendanceCorrection"?m.email:null,t),
          auditRow(m,action,memberId,date),
        ]);
        break;
      }
      case "payroll": {
        const person=await item<{salary_rate:number,salary_type:string}>("SELECT salary_rate,salary_type FROM members WHERE id=?",body.memberId);
        if(!person) throw new Error("Employee not found.");
        const start=required(body.periodStart,"Start date",20), end=required(body.periodEnd,"End date",20);
        if(start>end) throw new Error("Check the payroll period.");
        const days=await item<{n:number}>("SELECT count(*) AS n FROM attendance WHERE member_id=? AND date BETWEEN ? AND ? AND status IN ('Present','Late')",body.memberId,start,end);
        const base=person.salary_type==="daily"?money(person.salary_rate*(days?.n||0)):money(person.salary_rate);
        const bonus=amount(body.bonus,true), incentive=amount(body.incentive,true), advance=amount(body.advance,true), deduction=amount(body.deduction,true);
        const net=money(base+bonus+incentive-advance-deduction);
        if(net<0) throw new Error("Deductions exceed pay.");
        await batch([
          db().prepare("INSERT INTO payroll (id,member_id,period_start,period_end,base,bonus,incentive,advance,deduction,net,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
            .bind(id,body.memberId,start,end,base,bonus,incentive,advance,deduction,net,t),
          auditRow(m,"payroll.created",id),
        ]);
        break;
      }
      case "releasePayroll": {
        const p=await item<{id:string,released_at:string|null}>("SELECT id,released_at FROM payroll WHERE id=?",body.payrollId);
        if(!p||p.released_at) throw new Error("Payroll already released or missing.");
        await batch([db().prepare("UPDATE payroll SET released_at=? WHERE id=?").bind(t,p.id),auditRow(m,"payroll.released",p.id)]);
        break;
      }
      case "return": {
        const o=await item<{id:string,total:number}>("SELECT id,total FROM orders WHERE id=?",body.orderId);
        if(!o) throw new Error("Order not found.");
        if(amount(body.amount,true)>o.total) throw new Error("Refund exceeds the order total.");
        await batch([
          db().prepare("INSERT INTO returns (id,order_id,kind,reason,amount,shipping_cost,status,inventory_restored,evidence_key,note,created_at) VALUES (?,?,?,?,?,?,'Pending',0,?,?,?)")
            .bind(id,o.id,oneOf(body.kind,["Refund","Return","RTS","Replacement"],"return type"),required(body.reason,"Reason",500),amount(body.amount,true),amount(body.shippingCost,true),str(body.evidenceKey,200)||null,str(body.note,1000),t),
          auditRow(m,"return.requested",id),
        ]);
        break;
      }
      case "approveReturn": {
        const r=await item<{id:string,order_id:string,kind:string,status:string,inventory_restored:number}>("SELECT * FROM returns WHERE id=?",body.returnId);
        if(!r||r.status!=="Pending") throw new Error("Request is no longer pending.");
        const status=body.approved?"Approved":"Rejected";
        const stmts:D1PreparedStatement[]=[db().prepare("UPDATE returns SET status=?,approved_by=? WHERE id=?").bind(status,m.email,r.id)];
        if(status==="Approved"&&body.restoreStock&&!r.inventory_restored) {
          const o=await item<{stock_restored:number,ref:string}>("SELECT stock_restored,ref FROM orders WHERE id=?",r.order_id);
          if(o && !o.stock_restored) {
            const lines=(await db().prepare("SELECT product_id,quantity FROM order_items WHERE order_id=?").bind(r.order_id).all()).results as {product_id:string;quantity:number}[];
            for(const l of lines) {
              stmts.push(db().prepare("UPDATE products SET stock=stock+? WHERE id=?").bind(l.quantity,l.product_id));
              stmts.push(db().prepare("INSERT INTO stock_moves (id,product_id,quantity,kind,reference,note,actor,created_at) VALUES (?,?,?,?,?,?,?,?)").bind(uid(),l.product_id,l.quantity,r.kind,o.ref,"Return approved",m.email,t));
            }
            stmts.push(db().prepare("UPDATE orders SET stock_restored=1 WHERE id=?").bind(r.order_id));
            stmts.push(db().prepare("UPDATE returns SET inventory_restored=1 WHERE id=?").bind(r.id));
          }
        }
        stmts.push(auditRow(m,"return.reviewed",r.id,status));
        await batch(stmts);
        break;
      }
      case "concern": {
        await batch([
          db().prepare("INSERT INTO concerns (id,customer_id,order_id,description,status,created_at) VALUES (?,?,?,?,'Open',?)")
            .bind(id,str(body.customerId)||null,str(body.orderId)||null,required(body.description,"Concern",1000),t),
          auditRow(m,"concern.created",id),
        ]);
        break;
      }
      case "concernStatus": {
        await batch([db().prepare("UPDATE concerns SET status=? WHERE id=?").bind(oneOf(body.status,["Open","Resolved"],"status"),body.concernId),auditRow(m,"concern.updated",str(body.concernId))]);
        break;
      }
      case "invoiceTemplate": {
        const template=required(body.template,"Invoice template",3000);
        await batch([db().prepare("INSERT INTO settings (key,value) VALUES ('invoice_template',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(template),auditRow(m,"invoice.template","settings")]);
        break;
      }
    }
    return Response.json({ok:true});
  } catch(e) {
    const msg=e instanceof Error?e.message:"Could not save the change.";
    return bad(msg.includes("UNIQUE constraint")?"That code or email already exists.":msg);
  }
}
