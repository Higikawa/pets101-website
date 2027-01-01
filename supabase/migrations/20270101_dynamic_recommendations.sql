-- Idempotent migration: Dynamic Admin-Configured Recommendations Builder
-- + Pet Profile Active/Pending/Dismissed Recommendation Snapshot Columns.
--
-- Security notes:
--   - recommendation_questions & recommendation_options: public SELECT of active rows only.
--   - recommendation_combinations & recommendation_combination_items: NO client policies
--     (service-role only) so private product_code values can NEVER be queried via PostgREST.
--   - public.products.id is TEXT in this database, so product_id FK uses TEXT.

BEGIN;

CREATE TABLE IF NOT EXISTS public.recommendation_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prompt text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recommendation_questions_active_sort
  ON public.recommendation_questions (is_active, sort_order, created_at);

CREATE TABLE IF NOT EXISTS public.recommendation_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.recommendation_questions(id) ON DELETE CASCADE,
  label text NOT NULL,
  option_key text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (question_id, option_key)
);

CREATE INDEX IF NOT EXISTS idx_recommendation_options_q_active_sort
  ON public.recommendation_options (question_id, is_active, sort_order, label);

CREATE TABLE IF NOT EXISTS public.recommendation_combinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  combination_key text NOT NULL UNIQUE,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.recommendation_combination_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  combination_id uuid NOT NULL REFERENCES public.recommendation_combinations(id) ON DELETE CASCADE,
  tier text NOT NULL CHECK (tier IN ('high', 'mid', 'low')),
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_code text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (combination_id, tier, product_id)
);

CREATE INDEX IF NOT EXISTS idx_recommendation_combo_items_combo_tier
  ON public.recommendation_combination_items (combination_id, tier, sort_order);

-- Triggers for updated_at
DROP TRIGGER IF EXISTS trg_recommendation_questions_updated_at ON public.recommendation_questions;
CREATE TRIGGER trg_recommendation_questions_updated_at
  BEFORE UPDATE ON public.recommendation_questions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_recommendation_combinations_updated_at ON public.recommendation_combinations;
CREATE TRIGGER trg_recommendation_combinations_updated_at
  BEFORE UPDATE ON public.recommendation_combinations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS across all 4 tables
ALTER TABLE public.recommendation_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendation_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendation_combinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendation_combination_items ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'recommendation_questions'
      AND policyname = 'Public can read active recommendation questions'
  ) THEN
    CREATE POLICY "Public can read active recommendation questions"
      ON public.recommendation_questions
      FOR SELECT
      TO anon, authenticated
      USING (is_active = true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'recommendation_options'
      AND policyname = 'Public can read active recommendation options'
  ) THEN
    CREATE POLICY "Public can read active recommendation options"
      ON public.recommendation_options
      FOR SELECT
      TO anon, authenticated
      USING (is_active = true);
  END IF;
END $$;

-- Explicit grants: keep combinations & combination_items strictly service-role only
GRANT SELECT ON public.recommendation_questions TO anon, authenticated;
GRANT SELECT ON public.recommendation_options TO anon, authenticated;
REVOKE ALL ON public.recommendation_combinations FROM anon, authenticated;
REVOKE ALL ON public.recommendation_combination_items FROM anon, authenticated;

GRANT ALL ON public.recommendation_questions TO service_role;
GRANT ALL ON public.recommendation_options TO service_role;
GRANT ALL ON public.recommendation_combinations TO service_role;
GRANT ALL ON public.recommendation_combination_items TO service_role;

-- Extend existing public.pet_profiles (keeps all existing rows & columns intact)
ALTER TABLE public.pet_profiles
  ADD COLUMN IF NOT EXISTS quiz_answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS active_combination_id uuid REFERENCES public.recommendation_combinations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS active_combination_version integer,
  ADD COLUMN IF NOT EXISTS active_recommendation_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS pending_combination_version integer,
  ADD COLUMN IF NOT EXISTS pending_recommendation_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS dismissed_combination_version integer;

CREATE INDEX IF NOT EXISTS idx_pet_profiles_active_combo
  ON public.pet_profiles (active_combination_id)
  WHERE active_combination_id IS NOT NULL;

COMMIT;
