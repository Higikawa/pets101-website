import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireCustomerOrVerifiedAdmin } from "@/lib/admin-2fa";
import {
  buildCombinationKey,
  checkAndSyncPendingUpdateForPet,
  matchCombinationForAnswers,
  type ExtendedPetProfileRow,
} from "@/lib/recommendations-server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireCustomerOrVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const petId = (id ?? "").trim();
    if (!petId) {
      return NextResponse.json({ error: "Invalid pet ID." }, { status: 400 });
    }

    const adminSupabase = createAdminClient();
    const { data: petRow, error } = await adminSupabase
      .from("pet_profiles")
      .select("*")
      .eq("id", petId)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (error || !petRow) {
      return NextResponse.json(
        { error: "Pet profile not found." },
        { status: 404 }
      );
    }

    const hydrated = await checkAndSyncPendingUpdateForPet(
      adminSupabase,
      petRow as ExtendedPetProfileRow
    );

    return NextResponse.json({
      ok: true,
      pet: hydrated.pet,
      activeHydrated: hydrated.activeHydrated,
      pendingHydrated: hydrated.pendingHydrated,
      hasUpdate: hydrated.hasUpdate,
    });
  } catch (err) {
    console.error("Error in GET /api/account/pets/[id]:", err);
    return NextResponse.json(
      { error: "Unable to load pet recommendations." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireCustomerOrVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const petId = (id ?? "").trim();
    if (!petId) {
      return NextResponse.json({ error: "Invalid pet ID." }, { status: 400 });
    }

    const body = (await req.json().catch(() => null)) as {
      pet_name?: unknown;
      quiz_answers?: unknown;
      save_recommendations?: unknown;
    } | null;
    if (!body) {
      return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
    }

    const adminSupabase = createAdminClient();
    const { data: existing } = await adminSupabase
      .from("pet_profiles")
      .select("*")
      .eq("id", petId)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json(
        { error: "Pet profile not found." },
        { status: 404 }
      );
    }

    const updates: Record<string, unknown> = {};
    if (typeof body.pet_name === "string" && body.pet_name.trim()) {
      updates.pet_name = body.pet_name.trim();
    }

    let nextQuizAnswers: Record<string, string> | null = null;
    if (body.quiz_answers && typeof body.quiz_answers === "object") {
      nextQuizAnswers = {};
      for (const [k, v] of Object.entries(
        body.quiz_answers as Record<string, unknown>
      )) {
        if (typeof v === "string" && k.trim() && v.trim()) {
          nextQuizAnswers[k.trim()] = v.trim();
        }
      }
      updates.quiz_answers = nextQuizAnswers;
      updates.answers = nextQuizAnswers;
    }

    if (body.save_recommendations) {
      const answersToMatch =
        nextQuizAnswers ??
        ((existing as ExtendedPetProfileRow).quiz_answers || {});
      if (buildCombinationKey(answersToMatch)) {
        const match = await matchCombinationForAnswers(
          adminSupabase,
          answersToMatch
        );
        if (match.combinationId && match.snapshot) {
          updates.active_combination_id = match.combinationId;
          updates.active_combination_version = match.version;
          updates.active_recommendation_snapshot = match.snapshot;
          updates.pending_combination_version = null;
          updates.pending_recommendation_snapshot = null;
          updates.dismissed_combination_version = null;
        }
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No updates provided." }, { status: 400 });
    }

    const { data: updated, error: updErr } = await adminSupabase
      .from("pet_profiles")
      .update(updates)
      .eq("id", petId)
      .eq("user_id", auth.user.id)
      .select("*")
      .single();

    if (updErr || !updated) {
      return NextResponse.json(
        { error: updErr?.message || "Failed updating pet profile." },
        { status: 400 }
      );
    }

    revalidatePath("/account");
    revalidatePath("/recommend");
    return NextResponse.json({ ok: true, pet: updated });
  } catch (err) {
    console.error("Error in PATCH /api/account/pets/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error updating pet profile." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireCustomerOrVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const petId = (id ?? "").trim();
    if (!petId) {
      return NextResponse.json({ error: "Invalid pet ID." }, { status: 400 });
    }

    const adminSupabase = createAdminClient();
    const { error } = await adminSupabase
      .from("pet_profiles")
      .delete()
      .eq("id", petId)
      .eq("user_id", auth.user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    revalidatePath("/account");
    revalidatePath("/recommend");
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Error in DELETE /api/account/pets/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error deleting pet profile." },
      { status: 500 }
    );
  }
}
