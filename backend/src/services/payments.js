import { createHmac, timingSafeEqual } from 'node:crypto';
import { database, readResult } from '../config/supabase.js';
import { ApiError } from '../utils/ApiError.js';
import { ordersService } from './orders.service.js';

const cfg = process.env;
export const enabled = () =>
  cfg.PREPAID_CHECKOUT === 'true' &&
  [
    'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_WEBHOOK_SECRET',
    'META_APP_SECRET',
    'META_VERIFY_TOKEN',
    'META_ACCESS_TOKEN',
    'META_PHONE_NUMBER_ID',
    'META_GRAPH_VERSION',
    'KITCHEN_TEMPLATE',
    'KITCHEN_WHATSAPP_TO',
  ].every((k) => cfg[k]);
export function matches(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length > 0 && left.length === right.length && timingSafeEqual(left, right);
}
export function digest(secret, input) {
  return createHmac('sha256', secret).update(input).digest('hex');
}
const receiptToken = (id) => digest(cfg.RAZORPAY_KEY_SECRET, 'receipt/' + id);
const table = () => database().from('orders');
async function gateway(path, body) {
  const auth = Buffer.from(cfg.RAZORPAY_KEY_ID + ':' + cfg.RAZORPAY_KEY_SECRET).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new ApiError(503, 'Payment provider unavailable. Retry the same checkout.');
  return res.json();
}
export async function startCheckout(body) {
  if (!enabled()) throw new ApiError(503, 'Online payment is unavailable.');
  let order = await ordersService.createOrder(body, 'RAZORPAY');
  if (!order.gateway_order_id) {
    const amount = Math.round(order.grand_total * 100);
    // The receipt uniquely identifies this checkout, including after a lost create response.
    const receipt = order.id;
    const prior = await gateway('orders?receipt=' + receipt);
    const remote =
      prior.items?.find((r) => r.receipt === receipt) ||
      (await gateway('orders', { amount, currency: 'INR', receipt }));
    if (remote.amount !== amount || remote.currency !== 'INR' || remote.receipt !== receipt)
      throw new ApiError(409, 'Payment reference mismatch.');
    await readResult(
      table().update({ gateway_order_id: remote.id }).eq('id', receipt).is('gateway_order_id', null),
    );
    order = await ordersService.getOrderById(receipt);
  }
  return {
    id: order.id,
    token: receiptToken(order.id),
    key: cfg.RAZORPAY_KEY_ID,
    order_id: order.gateway_order_id,
    amount: Math.round(order.grand_total * 100),
    currency: 'INR',
    status: order.payment_status,
  };
}
export async function recordCapture(payment) {
  if (payment?.status !== 'captured' || !payment.order_id || !payment.id) return;
  const order = await readResult(
    table().select('id,grand_total').eq('gateway_order_id', payment.order_id).maybeSingle(),
  );
  if (!order) return;
  if (payment.currency !== 'INR' || payment.amount !== Math.round(order.grand_total * 100))
    throw new ApiError(409, 'Payment amount mismatch.');
  await readResult(
    table()
      .update({
        payment_status: 'Paid',
        status: 'New',
        gateway_payment_id: payment.id,
        alert_status: 'Queued',
        alert_after: new Date().toISOString(),
      })
      .eq('id', order.id)
      .eq('payment_status', 'Pending'),
  );
}
export async function receipt(id, token, reconcile = false) {
  if (!cfg.RAZORPAY_KEY_SECRET || !matches(token, receiptToken(id)))
    throw new ApiError(403, 'Invalid receipt.');
  let order = await ordersService.getOrderById(id);
  if (reconcile && order.payment_status === 'Pending' && order.gateway_order_id) {
    const attempts = await gateway(
      'orders/' + encodeURIComponent(order.gateway_order_id) + '/payments',
    );
    for (const payment of attempts.items || [])
      if (payment.order_id === order.gateway_order_id) await recordCapture(payment);
    order = await ordersService.getOrderById(id);
  }
  const { customer_name, items, address, pincode, grand_total, payment_status, delivery_fee } = order;
  return { id, customer_name, items, address, pincode, grand_total, payment_status, delivery_fee };
}
export async function recordRefund(refund) {
  if (refund?.status !== 'processed' || !refund.payment_id) return;
  const payment = await gateway('payments/' + encodeURIComponent(refund.payment_id));
  if (!Number.isSafeInteger(payment.amount_refunded) || payment.amount_refunded !== payment.amount)
    return;
  await readResult(
    table()
      .update({
        payment_status: 'Refunded',
        status: 'Cancelled',
        alert_after: null,
        gateway_payment_id: refund.payment_id,
      })
      .eq('gateway_order_id', payment.order_id)
      .eq('grand_total', payment.amount / 100)
      .in('payment_status', ['Pending', 'Paid']),
  );
}
