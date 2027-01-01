import { revalidatePath } from "next/cache";
import { connection, NextResponse } from "next/server";
import { requireCustomerOrVerifiedAdmin } from "@/lib/admin-2fa";
import {
  buildCombinationKey,
  matchCombinationForAnswers,
  type ExtendedPetProfileRow,
} from "@/lib/recommendations-server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  await connection();
  try {
    const auth = await requireCustomerOrVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const adminSupabase = createAdminClient();
    const { data, error } = await adminSupabase
      .from("pet_profiles")
      .select("*")
      .eq("user_id", auth.user.id)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      pets: (data ?? []) as ExtendedPetProfileRow[],
    });
  } catch (err) {
    console.error("Error in GET /api/account/pets:", err);
    return NextResponse.json(
      { error: "Unexpected error loading pet profiles." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireCustomerOrVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const body = (await req.json().catch(() => null)) as {
      pet_name?: unknown;
      pet_age_years?: unknown;
      quiz_answers?: unknown;
      save_recommendations?: unknown;
    } | null;

    const petName =
      typeof body?.pet_name === "string" ? body.pet_name.trim() : "";
    if (!petName) {
      return NextResponse.json(
        { error: "Please enter a name for your pet." },
        { status: 400 }
      );
    }

    const cleanQuizAnswers: Record<string, string> = {};
    if (body?.quiz_answers && typeof body.quiz_answers === "object") {
      for (const [k, v] of Object.entries(
        body.quiz_answers as Record<string, unknown>
      )) {
        if (typeof v === "string" && k.trim() && v.trim()) {
          cleanQuizAnswers[k.trim()] = v.trim();
        }
      }
    }

    const parsedAge =
      body?.pet_age_years !== undefined &&
      body?.pet_age_years !== null &&
      body?.pet_age_years !== ""
        ? Number(body.pet_age_years)
        : 1;
    const safeAge = Number.isFinite(parsedAge)
      ? Math.max(0, Math.min(35, parsedAge))
      : 1;

    const adminSupabase = createAdminClient();
    const shouldSaveRecs = Boolean(body?.save_recommendations);

    const insertPayload: Record<string, unknown> = {
      user_id: auth.user.id,
      pet_name: petName,
      pet_type: "dogs",
      pet_age_years: safeAge,
      life_stage: "adult",
      budget_tier: "mid",
      answers: cleanQuizAnswers,
      quiz_answers: cleanQuizAnswers,
    };

    if (shouldSaveRecs && buildCombinationKey(cleanQuizAnswers)) {
      const match = await matchCombinationForAnswers(
        adminSupabase,
        cleanQuizAnswers
      );
      if (match.combinationId && match.snapshot) {
        insertPayload.active_combination_id = match.combinationId;
        insertPayload.active_combination_version = match.version;
        insertPayload.active_recommendation_snapshot = match.snapshot;
        insertPayload.pending_combination_version = null;
        insertPayload.pending_recommendation_snapshot = null;
        insertPayload.dismissed_combination_version = null;
      }
    }

    const { data, error } = await adminSupabase
      .from("pet_profiles")
      .insert([insertPayload])
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Failed to save pet profile." },
        { status: 400 }
      );
    }

    revalidatePath("/account");
    revalidatePath("/recommend");
    return NextResponse.json({ ok: true, pet: data }, { status: 201 });
  } catch (err) {
    console.error("Error in POST /api/account/pets:", err);
    return NextResponse.json(
      { error: "Unexpected error saving pet profile." },
      { status: 500 }
    );
  }
}
