-- Drop legacy hardcoded department slug CHECK constraint so admins can add
-- products into any custom department created in public.departments.
-- Referential integrity remains enforced by products_department_id_fkey.
BEGIN;

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_department_check;

COMMIT;
