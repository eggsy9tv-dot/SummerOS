import { db, now } from "./server";

const demo = "demo-";
const isoDay = (daysAgo: number) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);
const stamp = (daysAgo: number, hour = 10) => `${isoDay(daysAgo)}T${String(hour).padStart(2, "0")}:00:00.000Z`;
const q = (sql: string, ...values: unknown[]) => db().prepare(sql).bind(...values);

export async function seedDemoData(actor: string, automatic = false) {
  const state = await db().prepare("SELECT value FROM settings WHERE key='demo_seed_state'").first<{value:string}>();
  if (automatic && state) return false;
  if (state?.value === "seeded") return false;

  const products = [
    ["denim","DEMO-DENIM","Demo Denim Jacket","Outerwear",420,850,10,0],
    ["dress","DEMO-DRESS","Demo Printed Dress","Dresses",310,690,17,0],
    ["baby","DEMO-BABY","Demo Baby Clothes Bundle","Kidswear",250,520,7,0],
    ["linen","DEMO-LINEN","Demo Linen Top","Tops",180,390,19,0],
    ["shorts","DEMO-SHORTS","Demo Summer Shorts","Bottoms",210,450,12,0],
    ["pin","DEMO-PIN","Demo Thank-you Pin","Freebies",8,0,29,1],
  ] as const;
  const openingStock:Record<string,number>={denim:12,dress:18,baby:10,linen:20,shorts:14,pin:30};
  const customers = [
    ["maya","Demo Maya Santos","maya.demo","09170000001","12 Sample Street, Quezon City"],
    ["liza","Demo Liza Cruz","liza.demo","09170000002","84 Example Avenue, Manila"],
    ["ana","Demo Ana Reyes","ana.demo","09170000003","7 Sample Road, Pasig City"],
    ["rio","Demo Rio Garcia","rio.demo","09170000004","39 Example Lane, Makati City"],
  ] as const;
  const ref = (i:number) => `DEMO-${isoDay(0).replaceAll("-","")}-${String(i).padStart(3,"0")}`;
  const orders = [
    [1,"maya","Live selling","COD","Delivered",1770,848,120,50,"Demo Express","DEMO-TRK-001",3],
    [2,"liza","Direct PM","GCash","Paid",1100,490,100,80,"","",2],
    [3,"ana","Live selling","COD","Shipped",1660,750,100,0,"Demo Courier","DEMO-TRK-003",1],
    [4,"rio","Direct PM","Bank transfer","Confirmed",980,420,80,0,"","",0],
    [5,"maya","Direct PM","GCash","Cancelled",390,180,0,0,"","",4],
    [6,"liza","Live selling","COD","RTS",850,420,0,0,"Demo Courier","DEMO-TRK-006",5],
  ] as const;
  const lines = [
    [1,"denim",2,850,420,0],[1,"pin",1,0,8,1],
    [2,"dress",1,690,310,0],[2,"linen",1,390,180,0],
    [3,"baby",3,520,250,0],[4,"shorts",2,450,210,0],
    [5,"linen",1,390,180,0],[6,"denim",1,850,420,0],
  ] as const;
  const statements:D1PreparedStatement[]=[];
  for(const [key,code,name,category,capital,price,stock,freebie] of products) {
    statements.push(q("INSERT OR IGNORE INTO products (id,code,name,category,supplier,capital,price,stock,incoming,low_at,is_freebie,created_at) VALUES (?,?,?,?,'Demo Supplier',?,?,?,?,2,?,?)",
      `${demo}product-${key}`,code,name,category,capital,price,stock,0,freebie,stamp(6)));
    statements.push(q("INSERT OR IGNORE INTO stock_moves (id,product_id,quantity,kind,reference,note,actor,created_at) VALUES (?,?,?,'Stock in','DEMO','Sample opening inventory',?,?)",
      `${demo}stock-${key}`,`${demo}product-${key}`,openingStock[key],actor,stamp(6)));
  }
  for(const [key,name,facebook,phone,address] of customers)
    statements.push(q("INSERT OR IGNORE INTO customers (id,name,facebook,phone,address,restricted,notes,created_at) VALUES (?,?,?,?,?,0,'Sample customer; safe to remove',?)",
      `${demo}customer-${key}`,name,facebook,phone,address,stamp(6)));
  statements.push(q("INSERT OR IGNORE INTO members (id,email,name,role,active,permissions,salary_type,salary_rate,created_at) VALUES (?,?,?,'Live Seller',1,'[]','daily',500,?)",
    `${demo}member-seller`,"seller.demo@summer.invalid","Demo Live Seller",stamp(6)));
  statements.push(q("INSERT OR IGNORE INTO members (id,email,name,role,active,permissions,salary_type,salary_rate,created_at) VALUES (?,?,?,'Warehouse',1,'[]','daily',450,?)",
    `${demo}member-warehouse`,"warehouse.demo@summer.invalid","Demo Warehouse Staff",stamp(6)));
  for(const [i,customer,channel,mode,status,total,capital,shipping,discount,courier,tracking,age] of orders) {
    const id=`${demo}order-${i}`;
    statements.push(q("INSERT OR IGNORE INTO orders (id,ref,customer_id,channel,payment_mode,status,seller,shipping_fee,discount,total,capital,tracking,courier,shipped_at,delivered_at,stock_restored,notes,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      id,ref(i),`${demo}customer-${customer}`,channel,mode,status,"seller.demo@summer.invalid",shipping,discount,total,capital,tracking,courier,
      ["Shipped","Delivered","RTS"].includes(status)?stamp(age):null,status==="Delivered"?stamp(age-1):null,["Cancelled","RTS"].includes(status)?1:0,"Sample transaction — demo data",stamp(age+1)));
  }
  for(let i=0;i<lines.length;i++) {
    const [orderNo,key,qty,price,capital,freebie]=lines[i];
    const p=products.find(x=>x[0]===key)!;
    statements.push(q("INSERT OR IGNORE INTO order_items (id,order_id,product_id,name,code,quantity,price,capital,freebie) VALUES (?,?,?,?,?,?,?,?,?)",
      `${demo}line-${i+1}`,`${demo}order-${orderNo}`,`${demo}product-${key}`,p[2],p[1],qty,price,capital,freebie));
    statements.push(q("INSERT OR IGNORE INTO stock_moves (id,product_id,quantity,kind,reference,note,actor,created_at) VALUES (?,?,?,'Order',?,'Sample order deduction',?,?)",
      `${demo}stock-order-${i+1}`,`${demo}product-${key}`,-qty,ref(orderNo),actor,stamp(orders[orderNo-1][11]+1)));
    if([5,6].includes(orderNo)) statements.push(q("INSERT OR IGNORE INTO stock_moves (id,product_id,quantity,kind,reference,note,actor,created_at) VALUES (?,?,?,? ,?,'Sample stock restoration',?,?)",
      `${demo}stock-restore-${i+1}`,`${demo}product-${key}`,qty,orderNo===5?"Cancelled":"RTS",ref(orderNo),actor,stamp(orders[orderNo-1][11])));
  }
  const paymentRows = [
    ["downpayment-1",1,300,"GCash","Verified","DEMO-GC-001",3],
    ["paid-2",2,1100,"GCash","Verified","DEMO-GC-002",2],
    ["downpayment-3",3,200,"Bank transfer","Verified","DEMO-BANK-003",1],
    ["pending-4",4,100,"Bank transfer","Pending","DEMO-PENDING-004",0],
  ] as const;
  for(const [key,orderNo,amount,method,status,reference,age] of paymentRows)
    statements.push(q("INSERT OR IGNORE INTO payments (id,order_id,amount,method,status,reference,verified_by,created_at) VALUES (?,?,?,?,?,?,?,?)",
      `${demo}payment-${key}`,`${demo}order-${orderNo}`,amount,method,status,reference,status==="Verified"?actor:null,stamp(age)));
  statements.push(q("INSERT OR IGNORE INTO cod (id,order_id,expected,due_at,remarks) VALUES (?,?,?,?,?)",
    `${demo}cod-1`,`${demo}order-1`,1470,isoDay(0),"Partial sample remittance"));
  statements.push(q("INSERT OR IGNORE INTO cod (id,order_id,expected,due_at,remarks) VALUES (?,?,?,?,?)",
    `${demo}cod-3`,`${demo}order-3`,1460,isoDay(3),"In transit sample"));
  statements.push(q("INSERT OR IGNORE INTO cod (id,order_id,expected,due_at,remarks) VALUES (?,?,?,?,?)",
    `${demo}cod-6`,`${demo}order-6`,850,null,"RTS sample"));
  statements.push(q("INSERT OR IGNORE INTO remittances (id,cod_id,amount,deduction,reference,date,actor,created_at) VALUES (?,?,?,?,?,?,?,?)",
    `${demo}remittance-1`,`${demo}cod-1`,1000,50,"DEMO-REMIT-001",isoDay(0),actor,stamp(0)));
  for(const [key,category,description,value,age] of [
    ["ads","Facebook ads","Demo campaign",450,3],
    ["packaging","Packaging","Demo mailers and tape",120,2],
    ["rent","Rental","Demo partial rental expense",800,1],
  ] as const)
    statements.push(q("INSERT OR IGNORE INTO expenses (id,date,category,description,amount,kind,actor,created_at) VALUES (?,?,?,?,?,'expense',?,?)",
      `${demo}expense-${key}`,isoDay(age),category,description,value,actor,stamp(age)));
  for(const [key,memberId,age,status,timeIn,timeOut] of [
    ["seller-1","seller",2,"Present","09:00","17:00"],
    ["seller-2","seller",1,"Late","09:25","17:00"],
    ["warehouse-1","warehouse",2,"Present","08:45","17:00"],
  ] as const)
    statements.push(q("INSERT OR IGNORE INTO attendance (id,member_id,date,status,time_in,time_out,corrected,created_at) VALUES (?,?,?,?,?,?,0,?)",
      `${demo}attendance-${key}`,`${demo}member-${memberId}`,isoDay(age),status,timeIn,timeOut,stamp(age)));
  statements.push(q("INSERT OR IGNORE INTO payroll (id,member_id,period_start,period_end,base,bonus,incentive,advance,deduction,net,released_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    `${demo}payroll-seller`,`${demo}member-seller`,isoDay(3),isoDay(1),1000,100,50,100,0,1050,stamp(0),stamp(1)));
  statements.push(q("INSERT OR IGNORE INTO returns (id,order_id,kind,reason,amount,shipping_cost,status,inventory_restored,note,approved_by,created_at) VALUES (?,?, 'RTS',?,0,65,'Approved',1,?,?,?)",
    `${demo}return-rts`,`${demo}order-6`,"Courier returned parcel to sender","Sample RTS; stock already restored",actor,stamp(1)));
  statements.push(q("INSERT OR IGNORE INTO concerns (id,customer_id,order_id,description,status,created_at) VALUES (?,?,?,?,'Open',?)",
    `${demo}concern-1`,`${demo}customer-rio`,`${demo}order-4`,"Demo customer asked for a size confirmation.",stamp(0)));
  for(const i of [1,2])
    statements.push(q("INSERT OR IGNORE INTO audit (id,actor,action,target,detail,created_at) VALUES (?,?,?,?,?,?)",
      `${demo}audit-packed-${i}`,"warehouse.demo@summer.invalid","order.packed",ref(i),"Demo parcel packed",stamp(i)));
  statements.push(q("INSERT OR IGNORE INTO audit (id,actor,action,target,detail,created_at) VALUES (?,?,?,?,?,?)",
    `${demo}audit-seed`,actor,"demo.seeded","sample data","All sample records use demo IDs and labels",now()));
  statements.push(q("INSERT INTO settings (key,value) VALUES ('demo_seed_state','seeded') ON CONFLICT(key) DO UPDATE SET value='seeded'"));
  await db().batch(statements);
  return true;
}

export async function clearDemoData(actor: string) {
  const check = await db().prepare("SELECT count(*) AS n FROM order_items WHERE product_id LIKE 'demo-%' AND order_id NOT LIKE 'demo-%'").first<{n:number}>();
  const checkCustomer = await db().prepare("SELECT count(*) AS n FROM orders WHERE customer_id LIKE 'demo-%' AND id NOT LIKE 'demo-%'").first<{n:number}>();
  if ((check?.n||0)+(checkCustomer?.n||0)>0)
    throw new Error("Real orders reference demo products or customers. Reassign those records before clearing sample data.");
  const tables=["stock_moves","order_items","payments","remittances","cod","returns","concerns","attendance","payroll","expenses","orders","products","customers","members","audit"];
  const statements=tables.map(table=>q(`DELETE FROM ${table} WHERE id LIKE 'demo-%'`));
  statements.push(q("INSERT INTO settings (key,value) VALUES ('demo_seed_state','cleared') ON CONFLICT(key) DO UPDATE SET value='cleared'"));
  statements.push(q("INSERT INTO audit (id,actor,action,target,detail,created_at) VALUES (?,?,?,?,?,?)",
    crypto.randomUUID(),actor,"demo.cleared","sample data","Demo records removed",now()));
  await db().batch(statements);
}
