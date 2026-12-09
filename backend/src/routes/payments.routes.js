import express, { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  enabled,
  startCheckout,
  receipt,
  recordCapture,
  recordRefund,
  matches,
  digest,
} from '../services/payments.js';
import { deliveryUpdates } from '../services/kitchen-alerts.js';
import { requireAdmin } from '../middlewares/auth.middleware.js';
import { database, readResult } from '../config/supabase.js';
export const payments = Router(),
  hooks = Router();
const cfg = process.env;
payments.get('/config', (_req, res) =>
  res.set('Cache-Control', 'no-store').json({ enabled: enabled() }),
);
payments.post(
  '/checkout',
  asyncHandler(async (req, res) => res.json(await startCheckout(req.body))),
);
payments.post(
  '/receipt/:id',
  asyncHandler(async (req, res) =>
    res
      .set('Cache-Control', 'no-store')
      .json(await receipt(req.params.id, req.body.token, req.body.refresh === true)),
  ),
);
payments.post(
  '/alerts/:id/retry',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const rows = await readResult(
      database()
        .from('orders')
        .update({
          alert_status: 'Queued',
          alert_attempts: 0,
          alert_after: new Date().toISOString(),
          alert_message_id: null,
        })
        .eq('id', req.params.id)
        .eq('payment_status', 'Paid')
        .eq('alert_status', 'Failed')
        .select('id'),
    );
    res.sendStatus(rows.length ? 200 : 409);
  }),
);
hooks.get('/whatsapp', (req, res) => {
  if (
    req.query['hub.mode'] === 'subscribe' &&
    matches(cfg.META_VERIFY_TOKEN, req.query['hub.verify_token'])
  )
    return res.type('text').send(req.query['hub.challenge']);
  res.sendStatus(403);
});
hooks.use(express.raw({ type: 'application/json', limit: '1mb' }));
hooks.post(
  '/razorpay',
  asyncHandler(async (req, res) => {
    if (
      !cfg.RAZORPAY_WEBHOOK_SECRET ||
      !Buffer.isBuffer(req.body) ||
      !matches(req.get('x-razorpay-signature'), digest(cfg.RAZORPAY_WEBHOOK_SECRET, req.body))
    )
      return res.sendStatus(401);
    const event = JSON.parse(req.body);
    if (['order.paid', 'payment.captured'].includes(event.event))
      await recordCapture(event.payload?.payment?.entity);
    if (event.event === 'refund.processed') await recordRefund(event.payload?.refund?.entity);
    res.sendStatus(200);
  }),
);
hooks.post(
  '/whatsapp',
  asyncHandler(async (req, res) => {
    if (
      !cfg.META_APP_SECRET ||
      !Buffer.isBuffer(req.body) ||
      !matches(req.get('x-hub-signature-256'), 'sha256=' + digest(cfg.META_APP_SECRET, req.body))
    )
      return res.sendStatus(401);
    await deliveryUpdates(JSON.parse(req.body));
    res.sendStatus(200);
  }),
);
