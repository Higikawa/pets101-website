import { Suspense } from "react";
import { connection } from "next/server";
import { resolveUserAuthGate } from "@/lib/admin-2fa";
import {
  loadActiveDynamicQuestions,
  type ExtendedPetProfileRow,
} from "@/lib/recommendations-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import RecommendClient from "./RecommendClient";

async function RecommendDataLoader() {
  await connection();
  const [supabase, adminSupabase] = await Promise.all([
    createClient(),
    Promise.resolve(createAdminClient()),
  ]);

  const [questionsRes, gate] = await Promise.all([
    loadActiveDynamicQuestions(adminSupabase),
    resolveUserAuthGate(supabase),
  ]);

  let userId: string | null = null;
  let isUnverifiedAdmin = false;
  let savedPetProfiles: ExtendedPetProfileRow[] = [];

  if (gate.status === "admin_unverified") {
    // Do NOT expose account/pet data before OTP verification
    isUnverifiedAdmin = true;
  } else if (gate.status === "customer" || gate.status === "admin_verified") {
    userId = gate.user.id;
    const { data: petRows } = await adminSupabase
      .from("pet_profiles")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (Array.isArray(petRows)) {
      savedPetProfiles = petRows as ExtendedPetProfileRow[];
    }
  }

  return (
    <RecommendClient
      questions={questionsRes.questions}
      schemaReady={questionsRes.schemaReady}
      initialPetProfiles={savedPetProfiles}
      userId={userId}
      isUnverifiedAdmin={isUnverifiedAdmin}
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
