import { readFileSync } from 'node:fs';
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
  const uninvited = context('uninvited@example.com');
  const unverifiedOwner = context('eggsy9tv@gmail.com', false);
  await assertSucceeds(owner.doc('product_costs/top-01').get());
  await assertSucceeds(owner.collection('members').get());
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
  await assertSucceeds(saleBatch.commit());
  await assertSucceeds(viewer.doc('order_summaries/sale-1').get());
  await assertFails(viewer.doc('orders/sale-1').get());
  await assertFails(uninvited.doc('products/top-01').get());
  await assertFails(unverifiedOwner.doc('product_costs/top-01').get());
  await assertFails(viewer.doc('products/new').set({ id: 'new' }));
  console.log('Firestore role and privacy checks passed.');
} finally {
  await env.cleanup();
}
