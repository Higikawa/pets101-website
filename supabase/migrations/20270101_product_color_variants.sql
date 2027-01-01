-- Idempotent migration: Per-color variant stock quantities with automatic
-- parent product stock sync (products.stock_quantity / products.in_stock)
-- and atomic color-variant order deduction / cancellation restoration.
--
-- IMPORTANT: Does NOT guess or backfill stock splits for the 6 existing
-- products that already have color_options. Review the backfill proposal
-- separately before inserting rows into public.product_color_variants.

BEGIN;

-- Note: public.products.id is TEXT in this database (not uuid).
CREATE TABLE IF NOT EXISTS public.product_color_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  color_name text NOT NULL,
  color_hex text,
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_color_variants_prod_name_lower
  ON public.product_color_variants (product_id, lower(btrim(color_name)));

CREATE INDEX IF NOT EXISTS idx_product_color_variants_product_sort
  ON public.product_color_variants (product_id, sort_order, color_name);

-- Public read, service-role / admin write (client writes blocked by RLS)
ALTER TABLE public.product_color_variants ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'product_color_variants'
      AND policyname = 'Public can read product color variants'
  ) THEN
    CREATE POLICY "Public can read product color variants"
      ON public.product_color_variants
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;
END $$;

GRANT SELECT ON public.product_color_variants TO anon, authenticated;
GRANT ALL ON public.product_color_variants TO service_role;

-- Keep updated_at current
DROP TRIGGER IF EXISTS trg_product_color_variants_updated_at ON public.product_color_variants;
CREATE TRIGGER trg_product_color_variants_updated_at
  BEFORE UPDATE ON public.product_color_variants
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Automatically sync parent public.products.stock_quantity (and in_stock)
-- to SUM(stock) whenever a product has >= 1 color variant row.
CREATE OR REPLACE FUNCTION public.sync_product_stock_from_color_variants()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_product_id text;
  v_variant_count integer;
  v_total_stock integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_product_id := OLD.product_id;
  ELSE
    v_product_id := NEW.product_id;
  END IF;

  IF v_product_id IS NULL OR v_product_id = '' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT count(*)::integer, coalesce(sum(stock), 0)::integer
  INTO v_variant_count, v_total_stock
  FROM public.product_color_variants
  WHERE product_id = v_product_id;

  IF v_variant_count > 0 THEN
    UPDATE public.products
    SET stock_quantity = v_total_stock,
        in_stock = (v_total_stock > 0)
    WHERE id = v_product_id;
  END IF;

  -- If product_id changed on UPDATE, also recompute old product
  IF TG_OP = 'UPDATE' AND OLD.product_id IS DISTINCT FROM NEW.product_id THEN
    SELECT count(*)::integer, coalesce(sum(stock), 0)::integer
    INTO v_variant_count, v_total_stock
    FROM public.product_color_variants
    WHERE product_id = OLD.product_id;

    IF v_variant_count > 0 THEN
      UPDATE public.products
      SET stock_quantity = v_total_stock,
          in_stock = (v_total_stock > 0)
      WHERE id = OLD.product_id;
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_product_stock_from_variants ON public.product_color_variants;
CREATE TRIGGER trg_sync_product_stock_from_variants
  AFTER INSERT OR UPDATE OF stock, product_id OR DELETE
  ON public.product_color_variants
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_product_stock_from_color_variants();

-- Atomic order stock sync supporting per-color variants with backward
-- compatibility for products without color variants and legacy orders.
CREATE OR REPLACE FUNCTION public.sync_inventory_for_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_was_holding boolean := false;
  v_now_holding boolean := false;
  v_item jsonb;
  v_product_id text;
  v_color_name text;
  v_qty integer;
  v_current_stock integer;
  v_product_name text;
  v_has_variants boolean;
  v_variant_id uuid;
  v_variant_stock integer;
  v_variant_label text;
BEGIN
  v_now_holding := NEW.status IN ('Placed', 'Confirmed', 'Shipped', 'Delivered');

  IF TG_OP = 'UPDATE' THEN
    v_was_holding := OLD.status IN ('Placed', 'Confirmed', 'Shipped', 'Delivered');
  END IF;

  IF (NOT v_was_holding) AND v_now_holding THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(NEW.items)
    LOOP
      v_product_id := coalesce(
        v_item ->> 'productId',
        v_item ->> 'id',
        v_item -> 'product' ->> 'id'
      );
      v_color_name := nullif(
        btrim(coalesce(
          v_item ->> 'colorName',
          v_item -> 'selectedColor' ->> 'name',
          ''
        )),
        ''
      );
      v_qty := greatest(coalesce((v_item ->> 'quantity')::integer, 1), 1);

      IF v_product_id IS NOT NULL AND v_product_id <> '' THEN
        SELECT stock_quantity, name
        INTO v_current_stock, v_product_name
        FROM public.products
        WHERE id = v_product_id
        FOR UPDATE;

        IF FOUND THEN
          SELECT exists (
            SELECT 1 FROM public.product_color_variants
            WHERE product_id = v_product_id
          ) INTO v_has_variants;

          IF v_has_variants THEN
            IF v_color_name IS NULL THEN
              RAISE EXCEPTION 'Please select a color for "%"', v_product_name;
            END IF;

            SELECT id, stock, color_name
            INTO v_variant_id, v_variant_stock, v_variant_label
            FROM public.product_color_variants
            WHERE product_id = v_product_id
              AND lower(btrim(color_name)) = lower(v_color_name)
            FOR UPDATE;

            IF NOT FOUND THEN
              RAISE EXCEPTION 'Selected color "%" is no longer available for "%"', v_color_name, v_product_name;
            END IF;

            IF v_variant_stock < v_qty THEN
              RAISE EXCEPTION 'Insufficient stock for "%" in % (only % units left)', v_product_name, v_variant_label, v_variant_stock;
            END IF;

            UPDATE public.product_color_variants
            SET stock = stock - v_qty
            WHERE id = v_variant_id;
          ELSE
            IF v_current_stock < v_qty THEN
              RAISE EXCEPTION 'Insufficient stock for "%" (only % units left)', v_product_name, v_current_stock;
            END IF;

            UPDATE public.products
            SET stock_quantity = stock_quantity - v_qty,
                in_stock = ((stock_quantity - v_qty) > 0)
            WHERE id = v_product_id;
          END IF;
        END IF;
      END IF;
    END LOOP;

  ELSIF v_was_holding AND (NOT v_now_holding) THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(NEW.items)
    LOOP
      v_product_id := coalesce(
        v_item ->> 'productId',
        v_item ->> 'id',
        v_item -> 'product' ->> 'id'
      );
      v_color_name := nullif(
        btrim(coalesce(
          v_item ->> 'colorName',
          v_item -> 'selectedColor' ->> 'name',
          ''
        )),
        ''
      );
      v_qty := greatest(coalesce((v_item ->> 'quantity')::integer, 1), 1);

      IF v_product_id IS NOT NULL AND v_product_id <> '' THEN
        SELECT exists (
          SELECT 1 FROM public.product_color_variants
          WHERE product_id = v_product_id
        ) INTO v_has_variants;

        IF v_has_variants AND v_color_name IS NOT NULL THEN
          SELECT id
          INTO v_variant_id
          FROM public.product_color_variants
          WHERE product_id = v_product_id
            AND lower(btrim(color_name)) = lower(v_color_name)
          FOR UPDATE;

          IF FOUND THEN
            UPDATE public.product_color_variants
            SET stock = stock + v_qty
            WHERE id = v_variant_id;
          ELSE
            -- Fallback if variant was later renamed/removed after the order
            UPDATE public.products
            SET stock_quantity = stock_quantity + v_qty,
                in_stock = ((stock_quantity + v_qty) > 0)
            WHERE id = v_product_id;
          END IF;
        ELSE
          UPDATE public.products
          SET stock_quantity = stock_quantity + v_qty,
              in_stock = ((stock_quantity + v_qty) > 0)
          WHERE id = v_product_id;
        END IF;
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
