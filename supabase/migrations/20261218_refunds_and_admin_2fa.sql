-- Pets & Human Part 1 Production Pass
-- 1. Refund tracking columns on public.orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS razorpay_refund_id text,
  ADD COLUMN IF NOT EXISTS refund_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refund_status text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS refund_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz;

-- 2. Refresh orders_payment_status_check to allow full refund lifecycle
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_payment_status_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_payment_status_check
  CHECK (
    payment_status IN (
      'Pending',
      'Paid',
      'Failed',
      'Refund Pending',
      'Refund Initiated',
      'Partially Refunded',
      'Refunded'
    )
  );

-- 3. Service-role-only table for admin 6-digit login OTPs
CREATE TABLE IF NOT EXISTS public.admin_login_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_login_otps_user_created_idx
  ON public.admin_login_otps (user_id, created_at DESC);

ALTER TABLE public.admin_login_otps ENABLE ROW LEVEL SECURITY;

-- No client policies intentionally: access is strictly service-role only.
