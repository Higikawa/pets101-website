-- Approval-Gated Cleanup SQL: Clears legacy '0..99' age range defaults,
-- normalizes empty/whitespace/'-' optional text placeholders to NULL,
-- and assigns explicit 'years' units to the 4 products with real custom age ranges.
-- Audit counts observed before cleanup:
--   * 42 rows with min_age_years = 0 AND max_age_years = 99
--   * 4 field hits with literal '-' ('3 Way Cat Tunnel': ingredients/feeding_guide/shelf_life; 'Halloween Ball': shelf_life)
--   * 5 rows with non-default numeric ages ('3 Way Cat Tunnel', 'Halloween Ball', 'Cat Gravity Rolling Ball', 'AFP Safari Big Foot Elephant Dog Toy', 'Chew Brush')
--
-- Run AFTER 20261230_optional_product_fields_and_age_units.sql and ONLY with user approval.

BEGIN;

-- 1. Convert empty/whitespace-only optional strings and lone '-' placeholders to NULL
UPDATE public.products
SET
  short_description = CASE WHEN btrim(short_description) IN ('', '-') THEN NULL ELSE btrim(short_description) END,
  specialty = CASE WHEN btrim(specialty) IN ('', '-') THEN NULL ELSE btrim(specialty) END,
  ingredients = CASE WHEN btrim(ingredients) IN ('', '-') THEN NULL ELSE btrim(ingredients) END,
  feeding_guide = CASE WHEN btrim(feeding_guide) IN ('', '-') THEN NULL ELSE btrim(feeding_guide) END,
  shelf_life = CASE WHEN btrim(shelf_life) IN ('', '-') THEN NULL ELSE btrim(shelf_life) END,
  tag = CASE WHEN btrim(tag) IN ('', '-') THEN NULL ELSE btrim(tag) END,
  image_url = CASE WHEN btrim(image_url) = '' THEN NULL ELSE btrim(image_url) END;

-- 2. Clear legacy default 0..99 age range rows
UPDATE public.products
SET
  min_age_years = NULL,
  max_age_years = NULL,
  age_min_unit = NULL,
  age_max_unit = NULL
WHERE min_age_years = 0
  AND max_age_years = 99;

-- 3. Preserve real custom numeric age ranges with explicit 'years' unit
UPDATE public.products
SET
  age_min_unit = CASE WHEN min_age_years IS NOT NULL AND age_min_unit IS NULL THEN 'years' ELSE age_min_unit END,
  age_max_unit = CASE WHEN max_age_years IS NOT NULL AND age_max_unit IS NULL THEN 'years' ELSE age_max_unit END
WHERE (min_age_years IS NOT NULL AND age_min_unit IS NULL)
   OR (max_age_years IS NOT NULL AND age_max_unit IS NULL);

COMMIT;
