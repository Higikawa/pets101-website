-- Pets & Human: 2-Tier Dynamic Departments -> Subcategories & Pagination Indexes
-- Idempotent migration: safe to re-run; preserves legacy columns during transition.

BEGIN;

-- 1. Create public.departments table
CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read active departments" ON public.departments;
CREATE POLICY "Public can read active departments"
  ON public.departments
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

-- Seed canonical storefront departments idempotently
INSERT INTO public.departments (name, slug, sort_order, is_active)
VALUES
  ('Dogs', 'dogs', 1, true),
  ('Cats', 'cats', 2, true),
  ('Birds & Small Pets', 'birds-small', 3, true),
  ('Human Wellness', 'human-wellness', 4, true)
ON CONFLICT (slug) DO NOTHING;

-- Defensively seed any other legacy department slugs already present on products
INSERT INTO public.departments (name, slug, sort_order, is_active)
SELECT DISTINCT
  initcap(replace(btrim(p.department), '-', ' ')) AS name,
  lower(btrim(p.department)) AS slug,
  99 AS sort_order,
  true AS is_active
FROM public.products p
WHERE p.department IS NOT NULL
  AND btrim(p.department) <> ''
ON CONFLICT (slug) DO NOTHING;

-- 2. Extend public.product_categories to 2-tier taxonomy
ALTER TABLE public.product_categories
  ADD COLUMN IF NOT EXISTS department_id uuid,
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- Drop any legacy single-column UNIQUE constraints/indexes on (name) or (slug)
-- so identical subcategory slugs (e.g. 'accessories', 'food') can exist per department.
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'product_categories'
      AND c.contype = 'u'
      AND array_length(c.conkey, 1) = 1
      AND EXISTS (
        SELECT 1
        FROM pg_attribute a
        WHERE a.attrelid = t.oid
          AND a.attnum = c.conkey[1]
          AND a.attname IN ('name', 'slug')
      )
  LOOP
    EXECUTE format('ALTER TABLE public.product_categories DROP CONSTRAINT IF EXISTS %I', rec.conname);
  END LOOP;

  FOR rec IN
    SELECT i.relname AS index_name
    FROM pg_index ix
    JOIN pg_class t ON t.oid = ix.indrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_class i ON i.oid = ix.indexrelid
    WHERE n.nspname = 'public'
      AND t.relname = 'product_categories'
      AND ix.indisunique = true
      AND ix.indisprimary = false
      AND ix.indnkeyatts = 1
      AND EXISTS (
        SELECT 1
        FROM pg_attribute a
        WHERE a.attrelid = t.oid
          AND a.attnum = ANY(ix.indkey)
          AND a.attname IN ('name', 'slug')
      )
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS public.%I', rec.index_name);
  END LOOP;
END $$;

-- Also drop legacy expression unique index on lower(btrim(name)) so identical
-- subcategory names (e.g. 'Accessories', 'Food', 'Grooming & Care') can exist per department.
DROP INDEX IF EXISTS public.idx_product_categories_name_lower;

-- Backfill sort_order and slug on existing product_categories
UPDATE public.product_categories
SET sort_order = COALESCE(NULLIF(sort_order, 0), display_order, 0)
WHERE sort_order = 0 AND COALESCE(display_order, 0) <> 0;

UPDATE public.product_categories
SET slug = trim(both '-' from regexp_replace(lower(btrim(name)), '[^a-z0-9]+', '-', 'g'))
WHERE slug IS NULL OR btrim(slug) = '';

-- Attach legacy rows (department = 'humans' -> 'human-wellness', others -> 'dogs')
UPDATE public.product_categories pc
SET department_id = d.id
FROM public.departments d
WHERE pc.department_id IS NULL
  AND d.slug = CASE
    WHEN lower(btrim(COALESCE(pc.department, ''))) = 'humans' THEN 'human-wellness'
    ELSE 'dogs'
  END;

-- Replicate 'both' / 'pets' categories into 'cats' & 'birds-small' if not already present
INSERT INTO public.product_categories (name, slug, department, display_order, sort_order, is_active, department_id)
SELECT
  pc.name,
  pc.slug,
  pc.department,
  pc.display_order,
  pc.sort_order,
  pc.is_active,
  target_dept.id
FROM public.product_categories pc
JOIN public.departments src_dept ON src_dept.id = pc.department_id
CROSS JOIN public.departments target_dept
WHERE src_dept.slug = 'dogs'
  AND target_dept.slug IN ('cats', 'birds-small')
  AND lower(btrim(COALESCE(pc.department, 'both'))) IN ('both', 'pets', '')
  AND NOT EXISTS (
    SELECT 1
    FROM public.product_categories existing_pc
    WHERE existing_pc.department_id = target_dept.id
      AND existing_pc.slug = pc.slug
  );

-- Ensure any distinct (products.department, products.category) pair exists in product_categories
INSERT INTO public.product_categories (name, slug, department, display_order, sort_order, is_active, department_id)
SELECT DISTINCT
  btrim(p.category) AS name,
  trim(both '-' from regexp_replace(lower(btrim(p.category)), '[^a-z0-9]+', '-', 'g')) AS slug,
  CASE WHEN d.slug = 'human-wellness' THEN 'humans' ELSE 'pets' END AS department,
  99 AS display_order,
  99 AS sort_order,
  true AS is_active,
  d.id AS department_id
FROM public.products p
JOIN public.departments d ON d.slug = lower(btrim(p.department))
WHERE p.category IS NOT NULL
  AND btrim(p.category) <> ''
  AND NOT EXISTS (
    SELECT 1
    FROM public.product_categories pc
    WHERE pc.department_id = d.id
      AND pc.slug = trim(both '-' from regexp_replace(lower(btrim(p.category)), '[^a-z0-9]+', '-', 'g'))
  );

-- Enforce NOT NULL, FK (ON DELETE RESTRICT), and UNIQUE(department_id, slug)
ALTER TABLE public.product_categories
  ALTER COLUMN department_id SET NOT NULL,
  ALTER COLUMN slug SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'product_categories'
      AND c.conname = 'product_categories_department_id_fkey'
  ) THEN
    ALTER TABLE public.product_categories
      ADD CONSTRAINT product_categories_department_id_fkey
      FOREIGN KEY (department_id)
      REFERENCES public.departments(id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'product_categories'
      AND c.conname = 'product_categories_department_id_slug_key'
  ) THEN
    ALTER TABLE public.product_categories
      ADD CONSTRAINT product_categories_department_id_slug_key
      UNIQUE (department_id, slug);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_categories_dept_name_lower
  ON public.product_categories (department_id, lower(btrim(name)));

ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;

-- Replace any permissive SELECT policies so only active subcategories are public-read
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'product_categories'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.product_categories', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "Public can read active product categories"
  ON public.product_categories
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

-- 3. Extend public.products with FKs and pagination indexes (preserving legacy text columns)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS department_id uuid,
  ADD COLUMN IF NOT EXISTS category_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'products'
      AND c.conname = 'products_department_id_fkey'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_department_id_fkey
      FOREIGN KEY (department_id)
      REFERENCES public.departments(id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'products'
      AND c.conname = 'products_category_id_fkey'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_category_id_fkey
      FOREIGN KEY (category_id)
      REFERENCES public.product_categories(id)
      ON DELETE RESTRICT;
  END IF;
END $$;

-- Backfill products.department_id & products.category_id cleanly
UPDATE public.products p
SET department_id = d.id
FROM public.departments d
WHERE p.department_id IS NULL
  AND d.slug = lower(btrim(COALESCE(p.department, '')));

UPDATE public.products p
SET category_id = pc.id
FROM public.product_categories pc
WHERE p.category_id IS NULL
  AND pc.department_id = p.department_id
  AND (
    lower(btrim(pc.name)) = lower(btrim(COALESCE(p.category, '')))
    OR pc.slug = trim(both '-' from regexp_replace(lower(btrim(COALESCE(p.category, ''))), '[^a-z0-9]+', '-', 'g'))
  );

-- Composite pagination & taxonomy indexes
CREATE INDEX IF NOT EXISTS products_created_id_desc_idx
  ON public.products (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS products_dept_cat_created_id_desc_idx
  ON public.products (department_id, category_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS product_categories_dept_sort_idx
  ON public.product_categories (department_id, sort_order ASC, name ASC);

CREATE INDEX IF NOT EXISTS departments_active_sort_idx
  ON public.departments (is_active, sort_order ASC, name ASC);

COMMIT;
