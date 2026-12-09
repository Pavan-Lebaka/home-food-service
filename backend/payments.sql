-- Apply after schema.sql, before enabling prepaid checkout.
BEGIN;
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS gateway_order_id text UNIQUE,
  ADD COLUMN IF NOT EXISTS gateway_payment_id text UNIQUE,
  ADD COLUMN IF NOT EXISTS alert_status text,
  ADD COLUMN IF NOT EXISTS alert_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS alert_after timestamptz,
  ADD COLUMN IF NOT EXISTS alert_message_id text;
CREATE INDEX IF NOT EXISTS kitchen_alert_due ON public.orders(alert_after)
  WHERE alert_status IN ('Queued','Sending');
CREATE OR REPLACE FUNCTION public.claim_kitchen_alert() RETURNS SETOF public.orders
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  UPDATE public.orders SET alert_status = 'Sending', alert_attempts = alert_attempts+1,
      alert_after = now()+interval '5 minutes'
  WHERE id = (SELECT id FROM public.orders WHERE alert_status IN ('Queued','Sending')
    AND payment_method='RAZORPAY' AND payment_status='Paid' AND alert_after <= now()
    ORDER BY alert_after LIMIT 1 FOR UPDATE SKIP LOCKED)
  RETURNING *
$$;
REVOKE ALL ON FUNCTION public.claim_kitchen_alert() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_kitchen_alert() TO service_role;
COMMIT;
