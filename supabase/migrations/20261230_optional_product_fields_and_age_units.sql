-- Migration: Make optional product fields nullable (dropping legacy DEFAULTs)
-- and add Months/Years unit columns for product age ranges.
-- NOTE: Does NOT automatically wipe existing 0..99 or '-' rows;
-- see 20261230_cleanup_legacy_product_placeholders.sql for approval-gated cleanup.

BEGIN;

-- 1. Drop legacy DEFAULT placeholder values and NOT NULL constraints on optional product fields
ALTER TABLE public.products
  ALTER COLUMN short_description DROP DEFAULT,
  ALTER COLUMN short_description DROP NOT NULL,
  ALTER COLUMN specialty DROP DEFAULT,
  ALTER COLUMN specialty DROP NOT NULL,
  ALTER COLUMN ingredients DROP DEFAULT,
  ALTER COLUMN ingredients DROP NOT NULL,
  ALTER COLUMN feeding_guide DROP DEFAULT,
  ALTER COLUMN feeding_guide DROP NOT NULL,
  ALTER COLUMN shelf_life DROP DEFAULT,
  ALTER COLUMN shelf_life DROP NOT NULL,
  ALTER COLUMN tag DROP DEFAULT,
  ALTER COLUMN tag DROP NOT NULL,
  ALTER COLUMN image_url DROP DEFAULT,
  ALTER COLUMN image_url DROP NOT NULL,
  ALTER COLUMN min_age_years DROP DEFAULT,
  ALTER COLUMN min_age_years DROP NOT NULL,
  ALTER COLUMN max_age_years DROP DEFAULT,
  ALTER COLUMN max_age_years DROP NOT NULL,
  ALTER COLUMN life_stage DROP DEFAULT,
  ALTER COLUMN life_stage DROP NOT NULL,
  ALTER COLUMN budget_tier DROP DEFAULT,
  ALTER COLUMN budget_tier DROP NOT NULL;

-- 2. Add optional Months / Years unit columns for min and max age
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS age_min_unit text,
  ADD COLUMN IF NOT EXISTS age_max_unit text;

-- 3. Enforce valid units and non-negative numeric bounds safely (idempotent)
ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_age_min_unit_check,
  DROP CONSTRAINT IF EXISTS products_age_max_unit_check,
  DROP CONSTRAINT IF EXISTS products_min_age_non_negative_check,
  DROP CONSTRAINT IF EXISTS products_max_age_non_negative_check;

ALTER TABLE public.products
  ADD CONSTRAINT products_age_min_unit_check
    CHECK (age_min_unit IS NULL OR age_min_unit IN ('months', 'years')),
  ADD CONSTRAINT products_age_max_unit_check
    CHECK (age_max_unit IS NULL OR age_max_unit IN ('months', 'years')),
  ADD CONSTRAINT products_min_age_non_negative_check
    CHECK (min_age_years IS NULL OR min_age_years >= 0),
  ADD CONSTRAINT products_max_age_non_negative_check
    CHECK (max_age_years IS NULL OR max_age_years >= 0);

COMMIT;
