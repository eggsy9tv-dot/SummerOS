import { readFileSync } from 'node:fs';
import { serverTimestamp, Timestamp } from 'firebase/firestore';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';

const env = await initializeTestEnvironment({
  projectId: 'summeros-rules-test',
  firestore: { rules: readFileSync('firestore.rules', 'utf8') },
});
const now = new Date().toISOString();
const context = (email, verified = true) => env.authenticatedContext(email, { email, email_verified: verified }).firestore();
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const firestore = ctx.firestore();
    await firestore.doc('members/viewer@example.com').set({
      id: 'viewer@example.com', email: 'viewer@example.com', name: 'Viewer', role: 'Client Viewer', active: 1,
      permissions: '[]', permission_scopes: [], salary_type: 'daily', salary_rate: 0, created_at: now,
    });
    await firestore.doc('members/admin@example.com').set({
      id: 'admin@example.com', email: 'admin@example.com', name: 'Admin', role: 'Admin', active: 1,
      permissions: '[]', permission_scopes: [], salary_type: 'daily', salary_rate: 500, created_at: now,
    });
    await firestore.doc('members/accountant@example.com').set({
      id: 'accountant@example.com', email: 'accountant@example.com', name: 'Accountant', role: 'Accounting', active: 1,
      permissions: '["payroll"]', permission_scopes: ['payroll'], salary_type: 'daily', salary_rate: 500, created_at: now,
    });
    await firestore.doc('members/andreaalexiscalope@gmail.com').set({
      id: 'andreaalexiscalope@gmail.com', email: 'andreaalexiscalope@gmail.com', name: 'Andrea', role: 'Super Admin', active: 1,
      permissions: '[]', permission_scopes: [], salary_type: 'daily', salary_rate: 0, created_at: now,
    });
    await firestore.doc('products/top-01').set({
      id: 'top-01', code: 'TOP-01', name: 'Summer top', category: 'Tops', supplier: 'Sample supplier',
      price: 500, stock: 3, incoming: 0, low_at: 1, is_freebie: 0, created_at: now,
    });
    await firestore.doc('product_costs/top-01').set({ id: 'top-01', capital: 200, created_at: now });
    await firestore.doc('customers/c1').set({
      id: 'c1', name: 'Jane', facebook: 'Jane', phone: '09990000000', address: 'Private address',
      restricted: 0, notes: '', created_at: now,
    });
    await firestore.doc('customer_names/c1').set({ id: 'c1', name: 'Jane', restricted: 0, created_at: now });
  });
  const owner = context('eggsy9tv@gmail.com');
  const viewer = context('viewer@example.com');
  const admin = context('admin@example.com');
  const accountant = context('accountant@example.com');
  const superAdmin = context('andreaalexiscalope@gmail.com');
  const uninvited = context('uninvited@example.com');
  const unverifiedOwner = context('eggsy9tv@gmail.com', false);
  await assertSucceeds(owner.doc('product_costs/top-01').get());
  await assertSucceeds(owner.collection('members').get());
  await assertSucceeds(superAdmin.doc('product_costs/top-01').get());
  await assertSucceeds(superAdmin.collection('members').get());
  await assertSucceeds(superAdmin.collection('payroll').get());
  const productBatch = superAdmin.batch();
  productBatch.set(superAdmin.doc('products/andrea-product'), {id:'andrea-product',code:'ANDREA-TEST',name:'Test product',category:'Tops',supplier:'',price:200,stock:2,incoming:0,low_at:1,is_freebie:0,created_at:now});
  productBatch.set(superAdmin.doc('product_costs/andrea-product'), {id:'andrea-product',capital:100,created_at:now});
  productBatch.set(superAdmin.doc('audit/andrea-test'), {id:'andrea-test',actor:'andreaalexiscalope@gmail.com',action:'product.created',target:'andrea-product',detail:'',created_at:now});
  await assertSucceeds(productBatch.commit());
  await assertSucceeds(superAdmin.doc('products/andrea-product').get());
  await assertSucceeds(superAdmin.doc('product_costs/andrea-product').get());

  await assertSucceeds(superAdmin.doc('members/new@example.com').set({
    id: 'new@example.com', email: 'new@example.com', name: 'New employee', role: 'Admin', active: 1,
    permissions: '[]', permission_scopes: [], salary_type: 'daily', salary_rate: 0, created_at: now,
  }));
  await assertSucceeds(viewer.doc('products/top-01').get());
  await assertSucceeds(viewer.doc('customer_names/c1').get());
  await assertFails(viewer.doc('product_costs/top-01').get());
  await assertFails(viewer.doc('customers/c1').get());
  await assertFails(viewer.doc('members/admin@example.com').get());
  await assertFails(admin.doc('product_costs/top-01').get());
  await assertSucceeds(admin.doc('customers/c1').get());
  await assertSucceeds(admin.doc('members/admin@example.com').get());
  await assertFails(admin.collection('members').get());
  await assertSucceeds(accountant.collection('members').get());
  await assertSucceeds(accountant.collection('orders').get());
  await assertSucceeds(accountant.collection('products').get());
  await assertSucceeds(accountant.collection('customer_names').get());
  await assertFails(accountant.collection('customers').get());
  await assertSucceeds(owner.doc('products/another').set({
    id: 'another', code: 'OTHER', name: 'Other top', category: 'Tops', supplier: '',
    price: 200, stock: 0, incoming: 0, low_at: 1, is_freebie: 0, created_at: now,
  }));
  await assertFails(admin.doc('product_costs/top-01').update({ capital: 1 }));
  const sale = {
    id: 'sale-1', ref: 'SUM-TEST-1', customer_id: 'c1', channel: 'Direct PM', payment_mode: 'GCash',
    status: 'Confirmed', seller: 'admin@example.com', shipping_fee: 0, discount: 0, total: 500,
    verified_total: 0, tracking: '', courier: '', shipped_at: null, delivered_at: null,
    stock_restored: 0, notes: '', created_at: now,
  };
  const summary = Object.fromEntries(Object.entries(sale).filter(([key]) => !['seller', 'stock_restored', 'notes'].includes(key)));
  const saleBatch = admin.batch();
  saleBatch.set(admin.doc('orders/sale-1'), sale);
  saleBatch.set(admin.doc('order_summaries/sale-1'), summary);
  saleBatch.set(admin.doc('order_items/item-1'), {
    id: 'item-1', order_id: 'sale-1', product_id: 'top-01', name: 'Summer top', code: 'TOP-01',
    quantity: 1, price: 500, freebie: 0,
  });
  saleBatch.update(admin.doc('products/top-01'), { stock: 2 });
  saleBatch.set(admin.doc('stock_moves/move-1'), {
    id: 'move-1', product_id: 'top-01', quantity: -1, kind: 'Order', reference: 'SUM-TEST-1',
    note: '', actor: 'admin@example.com', created_at: now,
  });
  saleBatch.set(admin.doc('audit/audit-1'), {
    id: 'audit-1', actor: 'admin@example.com', action: 'order.created', target: 'SUM-TEST-1',
    detail: '', created_at: now,
  });
  saleBatch.set(admin.doc('payments/sale-1-initial'),{id:'sale-1-initial',order_id:'sale-1',amount:500,method:'GCash',status:'Pending',reference:'paid',proof_key:null,verified_by:null,created_at:now,paid_at:now,is_down_payment:1});
  await assertSucceeds(saleBatch.commit());
  const full=admin.batch();
  full.update(admin.doc('payments/sale-1-initial'),{status:'Verified',verified_by:'admin@example.com'});
  full.update(admin.doc('orders/sale-1'),{verified_total:500,status:'Paid'});
  full.update(admin.doc('order_summaries/sale-1'),{verified_total:500,status:'Paid'});
  await assertSucceeds(full.commit());
  await assertFails(admin.doc('payments/sale-1-initial').update({status:'Verified',verified_by:'admin@example.com'}));

  await assertSucceeds(viewer.doc('order_summaries/sale-1').get());
  await assertFails(viewer.doc('orders/sale-1').get());
  await assertFails(uninvited.doc('products/top-01').get());
  await assertFails(unverifiedOwner.doc('product_costs/top-01').get());
  await assertFails(context('andreaalexiscalope@gmail.com', false).doc('product_costs/top-01').get());
  const username='maria@users.summeros.invalid';
  await assertSucceeds(owner.doc('members/'+username).set({
    id:username,email:username,name:'Maria',role:'Live Seller',active:1,
    permissions:'[]',permission_scopes:[],salary_type:'daily',salary_rate:0,created_at:now,
  }));
  const usernameStaff=context(username,false);
  await assertSucceeds(usernameStaff.doc('members/'+username).get());
  await assertFails(context('stranger@users.summeros.invalid',false).doc('products/top-01').get());
  await assertFails(context('imposter@users.summeros.invalid.evil',false).doc('products/top-01').get());
  const reservation={id:'reservation-1',ref:'RES-TEST-1',customer_id:'c1',channel:'Direct PM',
    payment_mode:'COD',seller:'admin@example.com',shipping_fee:0,discount:0,total:500,
    lines:[{product_id:'top-01',name:'Summer top',code:'TOP-01',quantity:1,price:500,freebie:0,note:''}],
    status:'Held',reserved_until:now.slice(0,10),notes:'',order_id:null,created_at:now};
  const hold=admin.batch();
  hold.set(admin.doc('reservations/reservation-1'),reservation);
  hold.update(admin.doc('products/top-01'),{stock:1});
  hold.set(admin.doc('stock_moves/hold-1'),{id:'hold-1',product_id:'top-01',quantity:-1,kind:'Reservation',reference:'RES-TEST-1',note:'Stock held',actor:'admin@example.com',created_at:now});
  await assertSucceeds(hold.commit());
  await assertFails(viewer.doc('reservations/reservation-1').get());
  await assertFails(admin.doc('reservations/reservation-1').update({total:1}));
  await assertSucceeds(admin.doc('reservations/reservation-1').update({status:'Cancelled'}));
  await assertFails(admin.doc('reservations/reservation-1').update({status:'Confirmed',order_id:'order-1'}));
  // A reservation can have a pending release date and a deposit before the order exists.
  const reservationWithDeposit={...reservation,id:'reservation-2',ref:'RES-DEPOSIT',
    reserved_until:'Pending release date',order_id:'reserved-order-2',down_payment:200,verified_total:0};
  const heldDeposit={id:'reserved-order-2-initial',order_id:'reserved-order-2',reservation_id:'reservation-2',
    amount:200,method:'GCash',status:'Pending',reference:'deposit reference',proof_key:null,
    verified_by:null,created_at:now,paid_at:now,is_down_payment:1};
  const reserveWithDeposit=admin.batch();
  reserveWithDeposit.set(admin.doc('reservations/reservation-2'),reservationWithDeposit);
  reserveWithDeposit.set(admin.doc('payments/'+heldDeposit.id),heldDeposit);
  reserveWithDeposit.update(admin.doc('products/top-01'),{stock:0});
  await assertSucceeds(reserveWithDeposit.commit());
  await assertSucceeds(admin.doc('reservations/reservation-2').update({reserved_until:'2099-01-01'}));
  await assertFails(admin.doc('reservations/reservation-2').update({status:'Cancelled'}));
  await assertFails(admin.doc('reservations/reservation-2').update({verified_total:200}));
  const verifyHeld=admin.batch();
  verifyHeld.update(admin.doc('payments/'+heldDeposit.id),{status:'Verified',verified_by:'admin@example.com'});
  verifyHeld.update(admin.doc('reservations/reservation-2'),{verified_total:200});
  await assertSucceeds(verifyHeld.commit());
  const converted={...sale,id:'reserved-order-2',ref:'SUM-RESERVED-2',reservation_id:'reservation-2',
    payment_mode:'COD',verified_total:200};
  const convertedSummary=Object.fromEntries(Object.entries(converted).filter(([key])=>!['seller','stock_restored','notes','reservation_id'].includes(key)));
  const confirmHeld=admin.batch();
  confirmHeld.update(admin.doc('reservations/reservation-2'),{status:'Confirmed'});
  confirmHeld.set(admin.doc('orders/reserved-order-2'),converted);
  confirmHeld.set(admin.doc('order_summaries/reserved-order-2'),convertedSummary);
  confirmHeld.set(admin.doc('order_items/reserved-item'),{id:'reserved-item',order_id:'reserved-order-2',product_id:'top-01',name:'Summer top',code:'TOP-01',quantity:1,price:500,freebie:0,note:''});
  confirmHeld.set(admin.doc('cod/reserved-order-2'),{id:'reserved-order-2',order_id:'reserved-order-2',expected:300,remitted_total:0,due_at:null,remarks:''});
  await assertSucceeds(confirmHeld.commit());
  await assertSucceeds(admin.doc('payments/'+heldDeposit.id).get());
  // Advance reservations may start at zero stock. Only physically held boxes
  // are returned on cancellation; missing boxes are taken from later stock in.
  const advance={...reservationWithDeposit,id:'advance-1',ref:'RES-ADVANCE-1',order_id:'advance-order-1',
    total:1000,down_payment:0,verified_total:0,
    lines:[{product_id:'top-01',name:'Summer top',code:'TOP-01',quantity:2,allocated_quantity:0,price:500,freebie:0,note:''}]};
  await assertSucceeds(admin.doc('reservations/advance-1').set(advance));
  await assertSucceeds(admin.doc('reservations/advance-1').update({status:'Cancelled'}));
  const advanceToFulfill={...advance,id:'advance-2',ref:'RES-ADVANCE-2',order_id:'advance-order-2',total:500,
    lines:[{...advance.lines[0],quantity:1}]};
  await assertSucceeds(admin.doc('reservations/advance-2').set(advanceToFulfill));
  const restock=admin.batch();
  restock.update(admin.doc('products/top-01'),{stock:1});
  restock.set(admin.doc('stock_moves/restock-advance'),{id:'restock-advance',product_id:'top-01',quantity:1,kind:'Stock in',reference:'',note:'Arrived',actor:'admin@example.com',created_at:now});
  await assertSucceeds(restock.commit());
  const advanceOrder={...sale,id:'advance-order-2',ref:'SUM-ADVANCE-2',reservation_id:'advance-2'};
  const advanceSummary=Object.fromEntries(Object.entries(advanceOrder).filter(([key])=>!['seller','stock_restored','notes','reservation_id'].includes(key)));
  const fulfill=admin.batch();
  fulfill.update(admin.doc('reservations/advance-2'),{status:'Confirmed'});
  fulfill.set(admin.doc('orders/advance-order-2'),advanceOrder);
  fulfill.set(admin.doc('order_summaries/advance-order-2'),advanceSummary);
  fulfill.set(admin.doc('order_items/advance-item'),{id:'advance-item',order_id:'advance-order-2',product_id:'top-01',name:'Summer top',code:'TOP-01',quantity:1,price:500,freebie:0,note:''});
  fulfill.update(admin.doc('products/top-01'),{stock:0});
  fulfill.set(admin.doc('stock_moves/advance-fulfilled'),{id:'advance-fulfilled',product_id:'top-01',quantity:-1,kind:'Advance order',reference:'SUM-ADVANCE-2',note:'Reserved boxes fulfilled',actor:'admin@example.com',created_at:now});
  await assertSucceeds(fulfill.commit());
  await assertFails(viewer.doc('products/new').set({ id: 'new' }));
  // Super Admin can change her own salary but not alter her own privileges.
  const andreaRef=superAdmin.doc('members/andreaalexiscalope@gmail.com');
  await assertSucceeds(andreaRef.update({salary_rate:750}));
  await assertFails(andreaRef.update({role:'Admin'}));
  await assertFails(admin.doc('members/admin@example.com').update({salary_rate:900}));
  // A valid automatic punch is accepted, fabricated time and repeat punches are denied.
  const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const aid='admin@example.com_'+localDate;
  const attendance=admin.doc('attendance/'+aid);
  await assertSucceeds(attendance.get());
  const punch={id:aid,member_id:'admin@example.com',date:localDate,status:'Present',time_in:null,time_out:null,note:null,corrected:0,approved_by:null,created_at:now,time_in_at:serverTimestamp(),time_out_at:null};
  await assertFails(attendance.set({...punch,time_in_at:Timestamp.fromMillis(Date.now()-3600000)}));
  await assertSucceeds(attendance.set(punch));
  await assertFails(attendance.set(punch));
  await assertFails(attendance.update({time_out_at:Timestamp.fromMillis(Date.now()-3600000)}));
  await assertFails(attendance.update({lunch_in_at:serverTimestamp()}));
  await assertFails(attendance.update({lunch_out_at:Timestamp.fromMillis(Date.now()-3600000)}));
  await assertSucceeds(attendance.update({lunch_out_at:serverTimestamp()}));
  await assertFails(attendance.update({lunch_out_at:serverTimestamp()}));
  await assertFails(attendance.update({time_out_at:serverTimestamp()}));
  await assertFails(attendance.update({lunch_in_at:Timestamp.fromMillis(Date.now()-3600000)}));
  await assertSucceeds(attendance.update({lunch_in_at:serverTimestamp()}));
  await assertFails(attendance.update({lunch_in_at:serverTimestamp()}));
  await assertSucceeds(attendance.update({time_out_at:serverTimestamp()}));
  await assertFails(attendance.update({lunch_out_at:serverTimestamp()}));
  const noLunchId='andreaalexiscalope@gmail.com_'+localDate;
  const noLunch=superAdmin.doc('attendance/'+noLunchId);
  await assertSucceeds(noLunch.set({...punch,id:noLunchId,member_id:'andreaalexiscalope@gmail.com'}));
  await assertSucceeds(noLunch.update({time_out_at:serverTimestamp()}));
  await assertFails(attendance.update({time_out_at:serverTimestamp()}));
  await assertFails(attendance.update({time_in:'08:00',corrected:1,approved_by:'admin@example.com',note:'Fake'}));
  await assertSucceeds(superAdmin.doc('attendance/'+aid).update({time_in:'08:00',time_out:'17:00',corrected:1,approved_by:'andreaalexiscalope@gmail.com',note:'Approved correction'}));
  // Order item notes, pending deposit and COD collection are saved atomically.
  const co={...sale,id:'cod-test',ref:'COD-TEST',payment_mode:'COD',seller:'andreaalexiscalope@gmail.com',total:500};
  const cs=Object.fromEntries(Object.entries(co).filter(([key])=>!['seller','stock_restored','notes'].includes(key)));
  const deposit={id:'deposit-test',order_id:co.id,amount:200,method:'GCash',status:'Pending',reference:'reference',proof_key:null,verified_by:null,created_at:now,paid_at:now,is_down_payment:1};
  const cb=superAdmin.batch();
  cb.set(superAdmin.doc('orders/'+co.id),co);
  cb.set(superAdmin.doc('order_summaries/'+co.id),cs);
  cb.set(superAdmin.doc('order_items/cod-line'),{id:'cod-line',order_id:co.id,product_id:'top-01',name:'Summer top',code:'TOP-01',quantity:1,price:500,freebie:0,note:'A102'});
  cb.update(superAdmin.doc('products/top-01'),{stock:1});
  cb.set(superAdmin.doc('stock_moves/cod-move'),{id:'cod-move',product_id:'top-01',quantity:-1,kind:'Order',reference:co.ref,note:'',actor:co.seller,created_at:now});
  cb.set(superAdmin.doc('cod/'+co.id),{id:co.id,order_id:co.id,expected:500,remitted_total:0,due_at:null,remarks:''});
  cb.set(superAdmin.doc('payments/deposit-test'),deposit);
  cb.set(superAdmin.doc('audit/cod-audit'),{id:'cod-audit',actor:co.seller,action:'order.created',target:co.ref,detail:'',created_at:now});
  await assertSucceeds(cb.commit());
  await assertFails(superAdmin.doc('payments/extra-deposit').set({...deposit,id:'extra-deposit'}));
  const vb=superAdmin.batch();
  vb.update(superAdmin.doc('payments/deposit-test'),{status:'Verified',verified_by:co.seller});
  vb.update(superAdmin.doc('orders/'+co.id),{verified_total:200,status:'Confirmed',payment_event:'deposit-test'});
  vb.update(superAdmin.doc('order_summaries/'+co.id),{verified_total:200,status:'Confirmed'});
  vb.update(superAdmin.doc('cod/'+co.id),{expected:300});
  await assertSucceeds(vb.commit());
  await assertSucceeds(superAdmin.doc('payments/normal-payment').set({...deposit,id:'normal-payment',amount:100,is_down_payment:0}));
  await assertSucceeds(superAdmin.doc('members/new@example.com').update({permissions:'["attendance"]',permission_scopes:['attendance']}));
  await assertFails(admin.doc('members/new@example.com').update({permissions:'["attendance"]',permission_scopes:['attendance']}));
  const payroll={id:'other-payroll',member_id:'admin@example.com',period_start:localDate,period_end:localDate,base:500,bonus:50,incentive:0,advance:20,deduction:0,other_amount:100,other_kind:'Addition',other_note:'Additional allowance',net:630,released_at:null,created_at:now};
  await assertSucceeds(superAdmin.doc('payroll/other-payroll').set(payroll));
  await assertFails(admin.doc('payroll/other-payroll').update({other_amount:500}));
  await assertFails(superAdmin.doc('payroll/bad-adjustment').set({...payroll,id:'bad-adjustment',other_note:''}));
  await assertSucceeds(superAdmin.doc('payroll/deduction-payroll').set({...payroll,id:'deduction-payroll',other_kind:'Deduction',other_note:'Adjustment',net:430}));
  await assertSucceeds(superAdmin.doc('payroll/other-payroll').update({released_at:now}));
  const sellerEmail='seller@example.com';
  await assertSucceeds(superAdmin.doc('members/'+sellerEmail).set({id:sellerEmail,email:sellerEmail,name:'Seller',role:'Live Seller',active:1,permissions:'[]',permission_scopes:[],salary_type:'daily',salary_rate:500,created_at:now}));
  const seller=context(sellerEmail);
  const so={...sale,id:'seller-sale',ref:'SELLER-SALE',seller:sellerEmail,payment_mode:'Bank transfer'};
  const ss=Object.fromEntries(Object.entries(so).filter(([key])=>!['seller','stock_restored','notes'].includes(key)));
  const sp={...deposit,id:'seller-sale-initial',order_id:so.id,amount:200,method:'Bank transfer'};
  const sb=seller.batch();
  sb.set(seller.doc('orders/'+so.id),so);sb.set(seller.doc('order_summaries/'+so.id),ss);
  sb.set(seller.doc('payments/'+sp.id),sp);
  await assertSucceeds(sb.commit());
  await assertFails(seller.doc('payments/'+sp.id).update({status:'Verified',verified_by:sellerEmail}));
  await assertFails(seller.doc('payments/seller-standalone').set({...sp,id:'seller-standalone',is_down_payment:0}));
  // Tasks: owner and Super Admin assign; employees only access their own tasks.
  const task={id:'task-1',title:'Pack orders',description:'Pack all confirmed orders',assignee:'admin@example.com',priority:'High',due_date:localDate,status:'To do',progress_note:'',created_by:'andreaalexiscalope@gmail.com',updated_by:'andreaalexiscalope@gmail.com',created_at:serverTimestamp(),assigned_at:serverTimestamp(),updated_at:serverTimestamp()};
  await assertSucceeds(superAdmin.doc('tasks/task-1').set(task));
  await assertSucceeds(owner.collection('tasks').get());
  await assertSucceeds(admin.doc('tasks/task-1').get());
  await assertSucceeds(admin.collection('tasks').where('assignee','==','admin@example.com').get());
  await assertFails(admin.collection('tasks').get());
  await assertFails(seller.doc('tasks/task-1').get());
  await assertFails(viewer.doc('tasks/task-1').get());
  await assertFails(viewer.collection('tasks').where('assignee','==','viewer@example.com').get());
  await assertFails(admin.doc('tasks/unauthorized').set({...task,id:'unauthorized',created_by:'admin@example.com',updated_by:'admin@example.com'}));
  await assertFails(superAdmin.doc('tasks/viewer-task').set({...task,id:'viewer-task',assignee:'viewer@example.com'}));
  await assertFails(superAdmin.doc('tasks/missing-task').set({...task,id:'missing-task',assignee:'uninvited@example.com'}));
  const progress={status:'In progress',progress_note:'Packing underway',updated_by:'admin@example.com',updated_at:serverTimestamp()};
  await assertFails(admin.doc('tasks/task-1').update({...progress,assignee:sellerEmail}));
  await assertFails(admin.doc('tasks/task-1').update({...progress,due_date:'2099-01-01'}));
  await assertFails(admin.doc('tasks/task-1').update({...progress,status:'Cancelled'}));
  await assertFails(admin.doc('tasks/task-1').update({...progress,updated_at:Timestamp.fromMillis(Date.now()-10000)}));
  await assertSucceeds(admin.doc('tasks/task-1').update(progress));
  const review={status:'Completed',review_note:'Checked',reviewed_by:'andreaalexiscalope@gmail.com',reviewed_at:serverTimestamp(),updated_by:'andreaalexiscalope@gmail.com',updated_at:serverTimestamp()};
  await assertFails(admin.doc('tasks/task-1').update({...progress,status:'Completed'}));
  await assertFails(superAdmin.doc('tasks/task-1').update(review));
  await assertFails(superAdmin.doc('tasks/task-1').update({status:'Completed',updated_by:'andreaalexiscalope@gmail.com',updated_at:serverTimestamp()}));
  await assertSucceeds(admin.doc('tasks/task-1').update({...progress,status:'Under review',progress_note:'Packed all orders'}));
  await assertFails(admin.doc('tasks/task-1').update(progress));
  await assertFails(admin.doc('tasks/task-1').update({...review,reviewed_by:'admin@example.com',updated_by:'admin@example.com'}));
  await assertFails(superAdmin.doc('tasks/task-1').update({...review,status:'In progress',review_note:''}));
  await assertFails(superAdmin.doc('tasks/task-1').update({...review,title:'Changed task during approval'}));
  await assertSucceeds(superAdmin.doc('tasks/task-1').update({...review,status:'In progress',review_note:'Check packing labels'}));
  await assertSucceeds(admin.doc('tasks/task-1').update({...progress,status:'Under review',progress_note:'Labels checked'}));
  await assertFails(admin.doc('tasks/task-1').update({...progress,review_note:'Altered feedback'}));
  await assertSucceeds(superAdmin.doc('tasks/task-1').update(review));
  await assertFails(admin.doc('tasks/task-1').update(progress));
  await assertSucceeds(superAdmin.doc('tasks/task-1').update({assignee:sellerEmail,status:'To do',progress_note:'',review_note:'',reviewed_by:null,reviewed_at:null,assigned_at:serverTimestamp(),updated_at:serverTimestamp(),updated_by:'andreaalexiscalope@gmail.com'}));
  await assertFails(admin.doc('tasks/task-1').get());
  await assertSucceeds(seller.doc('tasks/task-1').get());
  await assertSucceeds(superAdmin.doc('tasks/task-1').update({status:'Cancelled',updated_at:serverTimestamp(),updated_by:'andreaalexiscalope@gmail.com'}));
  await assertFails(seller.doc('tasks/task-1').update({status:'Completed',updated_by:sellerEmail,updated_at:serverTimestamp()}));
  await assertFails(admin.doc('tasks/task-1').delete());
  // Password recovery requests: public submission is only a signal, not a reset or access grant.
  const guest=env.unauthenticatedContext().firestore();
  const reset={email:'admin@example.com',status:'Pending',requested_at:serverTimestamp(),reviewed_at:null,reviewed_by:null};
  await assertSucceeds(guest.doc('password_requests/admin@example.com').set(reset));
  await assertFails(guest.doc('password_requests/admin@example.com').get());
  await assertFails(guest.collection('password_requests').get());
  await assertFails(admin.collection('password_requests').get());
  await assertFails(guest.doc('password_requests/admin@example.com').set(reset));
  await assertFails(guest.doc('password_requests/uninvited@example.com').set({...reset,email:'uninvited@example.com'}));
  await assertFails(guest.doc('password_requests/viewer@example.com').set({...reset,email:'viewer@example.com',status:'Email sent'}));
  await assertFails(guest.doc('password_requests/viewer@example.com').set({...reset,email:'viewer@example.com',password:'not allowed'}));
  await assertSucceeds(superAdmin.collection('password_requests').get());
  const sent={status:'Email sent',reviewed_by:'andreaalexiscalope@gmail.com',reviewed_at:serverTimestamp()};
  await assertFails(admin.doc('password_requests/admin@example.com').update({...sent,reviewed_by:'admin@example.com'}));
  await assertFails(guest.doc('password_requests/admin@example.com').update(sent));
  await assertSucceeds(superAdmin.doc('password_requests/admin@example.com').update(sent));
  await assertFails(guest.doc('password_requests/admin@example.com').set(reset));
  await assertFails(guest.doc('password_requests/admin@example.com').delete());
  await assertSucceeds(admin.doc('products/top-01').get());
  // Verified self-registered users can request access, never grant it themselves.
  const access={email:'uninvited@example.com',requested_at:serverTimestamp()};
  await assertFails(guest.doc('access_requests/uninvited@example.com').set(access));
  await assertFails(context('uninvited@example.com',false).doc('access_requests/uninvited@example.com').set(access));
  await assertFails(uninvited.doc('access_requests/admin@example.com').set({...access,email:'admin@example.com'}));
  await assertFails(uninvited.doc('access_requests/uninvited@example.com').set({...access,role:'Super Admin'}));
  await assertSucceeds(uninvited.doc('access_requests/uninvited@example.com').set(access));
  await assertFails(uninvited.doc('products/top-01').get());
  await assertFails(uninvited.collection('access_requests').get());
  await assertFails(admin.collection('access_requests').get());
  await assertSucceeds(superAdmin.collection('access_requests').get());
  await assertSucceeds(superAdmin.doc('members/uninvited@example.com').set({id:'uninvited@example.com',email:'uninvited@example.com',name:'New staff',role:'Admin',active:1,permissions:'[]',permission_scopes:[],salary_type:'daily',salary_rate:0,created_at:now}));
  await assertSucceeds(uninvited.doc('products/top-01').get());
  const pin={lat:13.817123,lng:121.133456};
  await assertSucceeds(admin.doc('customers/c1').update({shipping_pin:pin}));
  await assertSucceeds(owner.doc('customers/c1').get());
  await assertFails(viewer.doc('customers/c1').get());
  await assertFails(accountant.doc('customers/c1').get());
  await assertFails(viewer.doc('customers/c1').update({shipping_pin:pin}));
  await assertFails(admin.doc('customers/c1').update({shipping_pin:{lat:91,lng:121}}));
  await assertFails(admin.doc('customers/c1').update({shipping_pin:{lat:13,lng:181}}));
  await assertFails(admin.doc('customers/c1').update({shipping_pin:{lat:"13",lng:121}}));
  await assertFails(admin.doc('customers/c1').update({shipping_pin:{lat:13,lng:121,extra:"not allowed"}}));
  await assertFails(admin.doc('customers/c1').update({shipping_pin:pin,address:"changed"}));
  await assertFails(admin.doc('customers/c1').update({shipping_pin:pin,restricted:1}));
  await assertSucceeds(admin.doc('customers/c1').update({shipping_pin:null}));
  await assertSucceeds(owner.doc('customers/c1').update({shipping_pin:pin}));
  await assertSucceeds(owner.doc('customers/c1').update({restricted:1}));
  const newCustomer={id:"pin-test",name:"Pin fixture",facebook:"",phone:"09123456789",address:"Test address",restricted:0,notes:"",created_at:now,shipping_pin:pin};
  await assertSucceeds(admin.doc('customers/pin-test').set(newCustomer));
  await assertFails(admin.doc('customers/bad-pin-test').set({...newCustomer,id:"bad-pin-test",shipping_pin:{lat:13}}));
  await assertFails(admin.doc('customer_names/pin-test').set({id:"pin-test",name:"Pin fixture",restricted:0,created_at:now,shipping_pin:pin}));
  console.log('Firestore regression, task review, account access and customer pin privacy/validation tests passed.');
} finally {
  await env.cleanup();
}
