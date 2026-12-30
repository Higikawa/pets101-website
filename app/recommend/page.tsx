import { Suspense } from "react";
import { connection } from "next/server";
import type { PetProfileRow } from "@/data/recommendations";
import { getLiveProductsResult } from "@/lib/products";
import { createClient } from "@/lib/supabase/server";
import RecommendClient from "./RecommendClient";

async function RecommendDataLoader() {
  await connection();
  const [liveCatalog, supabase] = await Promise.all([
    getLiveProductsResult(),
    createClient(),
  ]);

  let userId: string | null = null;
  let savedPetProfiles: PetProfileRow[] = [];

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      userId = user.id;
      const { data: petRows } = await supabase
        .from("pet_profiles")
        .select(
          "id, user_id, pet_name, pet_type, pet_age_years, life_stage, budget_tier, answers, created_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (Array.isArray(petRows)) {
        savedPetProfiles = petRows as PetProfileRow[];
      }
    }
  } catch {
    // Guests or uninitialized profile rows continue without prefill
  }

  return (
    <RecommendClient
      initialProducts={liveCatalog.products}
      initialDepartments={liveCatalog.departments}
      initialCategories={liveCatalog.categories}
      initialPetProfiles={savedPetProfiles}
      userId={userId}
    />
  );
}

export default function RecommendPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-stone-ink sm:px-6">
          Loading recommendation guide...
        </div>
      }
    >
      <RecommendDataLoader />
    </Suspense>
  );
}
