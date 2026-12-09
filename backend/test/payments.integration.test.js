import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';

// Requires a disposable PostgREST/Supabase database with schema.sql and payments.sql.
test(
  'prepaid checkout, kitchen-only delivery, replay and refund',
  { skip: !process.env.KITCHEN_TEST_DB },
  async (t) => {
    const db = process.env.KITCHEN_TEST_DB;
    assert.equal(new URL(db).hostname, '127.0.0.1');
    Object.assign(process.env, {
      SUPABASE_URL: db,
      SUPABASE_SERVICE_ROLE_KEY: process.env.KITCHEN_TEST_DB_KEY,
      PREPAID_CHECKOUT: 'true',
      RAZORPAY_KEY_ID: 'test-key',
      RAZORPAY_KEY_SECRET: 'test-secret',
      RAZORPAY_WEBHOOK_SECRET: 'test-webhook',
      META_ACCESS_TOKEN: 'test-token',
      META_APP_SECRET: 'test-app',
      META_VERIFY_TOKEN: 'test-verify',
      META_PHONE_NUMBER_ID: 'test-sender',
      META_GRAPH_VERSION: 'v-test',
      KITCHEN_TEMPLATE: 'kitchen_order',
      KITCHEN_WHATSAPP_TO: '910000000001',
    });
    const native = globalThis.fetch,
      remote = [],
      sent = [];
    let payment,
      rejectFirstSend = true;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      const u = new URL(url);
      if (u.hostname === 'api.razorpay.com') {
        if (u.pathname.endsWith('/payments')) return Response.json({ items: payment ? [payment] : [] });
        if (u.pathname.includes('/payments/'))
          return Response.json({ ...payment, amount_refunded: payment.amount });
        if (options.method === 'GET')
          return Response.json({
            items: remote.filter((o) => o.receipt === u.searchParams.get('receipt')),
          });
        const o = { ...JSON.parse(options.body), id: 'order_' + randomUUID() };
        remote.push(o);
        return Response.json(o);
      }
      if (u.hostname === 'graph.facebook.com') {
        if (rejectFirstSend) {
          rejectFirstSend = false;
          return Response.json({ error: 'temporary' }, { status: 429 });
        }
        sent.push(JSON.parse(options.body));
        return Response.json({ messages: [{ id: 'wamid.test' }] });
      }
      assert.equal(u.hostname, '127.0.0.1');
      return native(url, options);
    });
    const { default: app } = await import('../src/app.js');
    const { dispatchAlert } = await import('../src/services/kitchen-alerts.js');
    const { ordersService } = await import('../src/services/orders.service.js');
    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    t.after(() => server.close());
    const post = async (path, body, headers = {}) =>
      fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
      });
    const id = randomUUID();
    const order = {
      request_id: id,
      customer_name: 'Synthetic QA',
      phone: '9000000000',
      address: 'Test kitchen',
      pincode: '521120',
      items: [{ id: 'avakaya-pickle', variantId: '1kg', quantity: 1 }],
      grand_total: 548,
    };
    const start = await post('payments/checkout', order);
    assert.equal(start.status, 200);
    const session = await start.json();
    assert.equal((await (await post('payments/checkout', order)).json()).order_id, session.order_id);
    assert.equal(remote.length, 1);
    assert.equal((await ordersService.getOrderById(id)).status, 'Awaiting payment');
    payment = {
      id: 'pay_' + id,
      order_id: session.order_id,
      status: 'captured',
      currency: 'INR',
      amount: 54800,
    };
    const event = { event: 'payment.captured', payload: { payment: { entity: payment } } };
    const webhook = async (path, body, secret, name, prefix = '') =>
      post('webhooks/' + path, body, {
        [name]: prefix + createHmac('sha256', secret).update(JSON.stringify(body)).digest('hex'),
      });
    for (let i = 0; i < 2; i++)
      assert.equal(
        (await webhook('razorpay', event, 'test-webhook', 'x-razorpay-signature')).status,
        200,
      );
    const paid = await (await post('payments/receipt/' + id, { token: session.token })).json();
    assert.equal(paid.payment_status, 'Paid');
    assert.equal(paid.grand_total, 548);
    await dispatchAlert();
    assert.equal((await ordersService.getOrderById(id)).alert_status, 'Queued');
    const { database, readResult } = await import('../src/config/supabase.js');
    await readResult(
      database().from('orders').update({ alert_after: new Date().toISOString() }).eq('id', id),
    );
    await dispatchAlert();
    await dispatchAlert();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, process.env.KITCHEN_WHATSAPP_TO);
    assert.equal(sent[0].template.components[0].parameters[4].text, order.phone);
    const status = {
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: 'test-sender' },
                statuses: [
                  {
                    status: 'delivered',
                    biz_opaque_callback_data: id,
                    recipient_id: sent[0].to,
                    id: 'wamid.test',
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    assert.equal(
      (await webhook('whatsapp', status, 'test-app', 'x-hub-signature-256', 'sha256=')).status,
      200,
    );
    assert.equal((await ordersService.getOrderById(id)).alert_status, 'Delivered');
    const refund = {
      event: 'refund.processed',
      payload: { refund: { entity: { payment_id: payment.id, status: 'processed' } } },
    };
    assert.equal(
      (await webhook('razorpay', refund, 'test-webhook', 'x-razorpay-signature')).status,
      200,
    );
    assert.equal((await ordersService.getOrderById(id)).payment_status, 'Refunded');
  },
);
