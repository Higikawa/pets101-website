-- Pets & Human: 3-Tier Taxonomy (Department -> Category -> Subcategory)
-- Idempotent additive migration: preserves all existing departments, categories, and products.

BEGIN;

-- 1. Create public.product_subcategories (nested inside public.product_categories)
CREATE TABLE IF NOT EXISTS public.product_subcategories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.product_categories(id) ON DELETE RESTRICT,
  name text NOT NULL,
  slug text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_subcategories_category_id_slug_key UNIQUE (category_id, slug)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_subcategories_cat_name_lower
  ON public.product_subcategories (category_id, lower(btrim(name)));

ALTER TABLE public.product_subcategories ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.product_subcategories TO anon, authenticated;
GRANT ALL ON public.product_subcategories TO service_role;

DROP POLICY IF EXISTS "Public can read active product subcategories" ON public.product_subcategories;
CREATE POLICY "Public can read active product subcategories"
  ON public.product_subcategories
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

-- 2. Add optional subcategory FK + denormalized name on public.products (NULL when unset)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS subcategory_id uuid,
  ADD COLUMN IF NOT EXISTS subcategory text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'products'
      AND c.conname = 'products_subcategory_id_fkey'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_subcategory_id_fkey
      FOREIGN KEY (subcategory_id)
      REFERENCES public.product_subcategories(id)
      ON DELETE RESTRICT;
  END IF;
END $$;

-- 3. Composite indexes for fast 3-tier filtering & pagination
CREATE INDEX IF NOT EXISTS product_subcategories_cat_sort_idx
  ON public.product_subcategories (category_id, sort_order ASC, name ASC);

CREATE INDEX IF NOT EXISTS products_subcat_created_id_desc_idx
  ON public.products (subcategory_id, created_at DESC, id DESC)
  WHERE subcategory_id IS NOT NULL;

COMMIT;
