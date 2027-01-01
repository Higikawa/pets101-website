-- Idempotent migration:
-- 1) Fix public.cancel_own_order to persist payment_status = 'Refund Pending'
--    when a customer cancels a Paid order (prevents reverting to 'Paid' on refresh).
-- 2) Allow 'Closed' order status so Admins can close Cancelled orders after refunding.
-- 3) Add shipping progress & closure metadata columns on public.orders.

BEGIN;

-- Expand allowed order statuses to include 'Closed'
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_status_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check
  CHECK (
    status = ANY (
      ARRAY[
        'Pending'::text,
        'Placed'::text,
        'Confirmed'::text,
        'Shipped'::text,
        'Delivered'::text,
        'Cancelled'::text,
        'Closed'::text
      ]
    )
  );

-- Add optional shipping ETA / tracking & closure metadata
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS shipped_at timestamptz,
  ADD COLUMN IF NOT EXISTS estimated_delivery_days integer
    CHECK (
      estimated_delivery_days IS NULL
      OR (estimated_delivery_days >= 1 AND estimated_delivery_days <= 90)
    ),
  ADD COLUMN IF NOT EXISTS tracking_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS shipment_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz;

-- Fix cancel_own_order so Paid orders persist payment_status = 'Refund Pending'
CREATE OR REPLACE FUNCTION public.cancel_own_order(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_status text;
  v_payment_status text;
begin
  if auth.uid() is null then
    raise exception 'Please log in to cancel an order';
  end if;

  select status, payment_status
  into v_status, v_payment_status
  from public.orders
  where id = p_order_id and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_status not in ('Pending', 'Placed', 'Confirmed') then
    raise exception 'Only Pending, Placed, or Confirmed orders can be cancelled';
  end if;

  update public.orders
  set status = 'Cancelled',
      payment_status = case
        when lower(btrim(coalesce(v_payment_status, ''))) = 'paid'
          then 'Refund Pending'
        else v_payment_status
      end
  where id = p_order_id and user_id = auth.uid();
end;
$function$;

REVOKE EXECUTE ON FUNCTION public.cancel_own_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_own_order(uuid) TO authenticated;

COMMIT;
