// Run against a disposable, seeded local API. The test intentionally leaves synthetic orders for restart checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = process.env.KITCHEN_TEST_API;
test('checkout and kitchen workflows', { skip: !base }, async t => {
  assert.equal(new URL(base).hostname, '127.0.0.1');
  async function call(route, method = 'GET', body, token) {
    const response = await fetch(base + route, {
      method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: body && JSON.stringify(body)
    });
    return { status: response.status, json: await response.json() };
  }
  const login = await call('/auth/login', 'POST', {
    email: process.env.KITCHEN_TEST_EMAIL, password: process.env.KITCHEN_TEST_PASSWORD
  });
  assert.equal(login.status, 200);
  const token = login.json.data.token;
  const order = { customer_name: 'Integration Test', phone: '9000000000', address: 'Test address', pincode: '521120',
    request_id: randomUUID(), items: [{ id: 'avakaya-pickle', quantity: 1, variantId: '1kg' }], grand_total: 548 };
  await t.test('readiness, catalogue and admin authorization', async () => {
    assert.equal((await call('/health/ready')).status, 200);
    assert.equal((await call('/products')).json.data.length >= 28, true);
    assert.equal((await call('/auth/login', 'POST', { email: 'other@example.invalid', password: 'incorrect' })).status, 401);
    assert.equal((await call('/orders')).status, 401);
    assert.equal((await call('/upload', 'POST', {})).status, 401);
  });
  await t.test('verified prices, valid packs and quantities', async () => {
    assert.equal((await call('/orders', 'POST', { ...order, grand_total: 1 })).status, 409);
    assert.equal((await call('/orders', 'POST', { ...order, items: [] })).status, 400);
    assert.equal((await call('/orders', 'POST', { ...order, items: [{ ...order.items[0], quantity: -1 }] })).status, 400);
    const bulk = await call('/orders', 'POST', { ...order, request_id: randomUUID(),
      items: [{ ...order.items[0], quantity: 5 }], grand_total: 2245 });
    assert.equal(bulk.status, 201);
    assert.equal(bulk.json.data.delivery_fee, 0);
  });
  await t.test('simultaneous retries create one pending order; receipts cannot mark it paid', async () => {
    const body = { ...order, payment_status: 'Paid', payment_screenshot: 'sample receipt' };
    const responses = await Promise.all([call('/orders', 'POST', body), call('/orders', 'POST', body)]);
    for (const response of responses) {
      assert.equal(response.status, 201);
      assert.equal(response.json.data.id, order.request_id);
      assert.equal(response.json.data.payment_status, 'Pending');
      assert.equal(response.json.data.subtotal, 449);
    }
    assert.equal((await call('/orders', 'POST', { ...body, notes: 'changed request' })).status, 409);
    const list = await call('/orders?limit=100', 'GET', undefined, token);
    assert.equal(list.json.data.filter(row => row.id === order.request_id).length, 1);
  });
  await t.test('payments, totals, reversible archiving and removal of bulk deletion', async () => {
    const stats = async () => (await call('/orders/stats', 'GET', undefined, token)).json.data;
    const before = await stats();
    const patch = changes => call('/orders/' + order.request_id, 'PATCH', changes, token);
    assert.equal((await patch({ payment_status: 'Paid' })).json.data.payment_status, 'Paid');
    assert.equal((await stats()).verifiedPayments, before.verifiedPayments + 548);
    assert.equal((await stats()).awaitingPayment, before.awaitingPayment - 548);
    assert.equal((await patch({ archived: true })).json.data.archived, true);
    assert.equal((await patch({ archived: false })).json.data.archived, false);
    assert.equal((await call('/orders/clear/all', 'DELETE', undefined, token)).status, 404);
  });
});
