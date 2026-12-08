BEGIN;
CREATE TABLE IF NOT EXISTS public.orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    customer_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    address TEXT NOT NULL,
    pincode TEXT NOT NULL,
    notes TEXT,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC NOT NULL DEFAULT 0,
    delivery_fee NUMERIC NOT NULL DEFAULT 0,
    grand_total NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'New',
    payment_status TEXT NOT NULL DEFAULT 'Pending',
    courier_name TEXT,
    tracking_number TEXT
);

CREATE TABLE IF NOT EXISTS public.products (
    id TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    name TEXT NOT NULL,
    telugu_name TEXT,
    category TEXT NOT NULL,
    category_label TEXT,
    price_per_kg NUMERIC NOT NULL,
    unit TEXT DEFAULT 'kg',
    tagline TEXT,
    description TEXT,
    badge TEXT,
    image TEXT,
    taste TEXT,
    rating NUMERIC DEFAULT 5.0,
    review_count INTEGER DEFAULT 0,
    in_stock BOOLEAN DEFAULT true,
    ingredients TEXT,
    variant_prices JSONB DEFAULT '{}'::jsonb
);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS request_hash text,
  ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS payment_screenshot text,
  ADD COLUMN IF NOT EXISTS estimated_delivery text;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public insert orders" ON public.orders;
DROP POLICY IF EXISTS "Allow admin read orders" ON public.orders;
DROP POLICY IF EXISTS "Allow admin update orders" ON public.orders;
DROP POLICY IF EXISTS "Allow public read products" ON public.products;
DROP POLICY IF EXISTS "Allow admin write products" ON public.products;
REVOKE ALL ON public.orders, public.products FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders, public.products TO service_role;

CREATE OR REPLACE FUNCTION public.kitchen_order_stats() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'totalOrders', count(*),
    'newOrders', count(*) FILTER (WHERE status IN ('New', 'Order Placed')),
    'preparingOrders', count(*) FILTER (WHERE status IN ('Preparing', 'Preparing in Kitchen')),
    'dispatchedOrders', count(*) FILTER (WHERE status = 'Shipped'),
    'deliveredOrders', count(*) FILTER (WHERE status = 'Delivered'),
    'cancelledOrders', count(*) FILTER (WHERE status = 'Cancelled'),
    'totalRevenue', coalesce(sum(grand_total) FILTER (WHERE payment_status = 'Paid'), 0),
    'paidOrders', count(*) FILTER (WHERE payment_status = 'Paid'),
    'pendingPayments', count(*) FILTER (WHERE payment_status = 'Pending'),
    'orderValue', coalesce(sum(grand_total) FILTER (WHERE status <> 'Cancelled'), 0),
    'verifiedPayments', coalesce(sum(grand_total) FILTER (WHERE payment_status = 'Paid'), 0),
    'awaitingPayment', coalesce(sum(grand_total) FILTER (WHERE status <> 'Cancelled'
        AND payment_status IS DISTINCT FROM 'Paid' AND payment_status IS DISTINCT FROM 'Refunded'), 0)
  ) FROM public.orders
$$;
REVOKE ALL ON FUNCTION public.kitchen_order_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kitchen_order_stats() TO service_role;
COMMIT;
