import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireCustomerOrVerifiedAdmin } from "@/lib/admin-2fa";
import {
  hydrateRecommendationSnapshot,
  normalizeSnapshot,
  type ExtendedPetProfileRow,
} from "@/lib/recommendations-server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(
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
      decision?: unknown;
    } | null;
    const decision =
      body?.decision === "accept" || body?.decision === "decline"
        ? body.decision
        : null;

    if (!decision) {
      return NextResponse.json(
        { error: 'Decision must be "accept" or "decline".' },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data: petRow, error: fetchErr } = await adminSupabase
      .from("pet_profiles")
      .select("*")
      .eq("id", petId)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (fetchErr || !petRow) {
      return NextResponse.json(
        { error: "Pet profile not found." },
        { status: 404 }
      );
    }

    const pet = petRow as ExtendedPetProfileRow;
    const pendingSnap = normalizeSnapshot(pet.pending_recommendation_snapshot);
    const pendingVersion =
      pet.pending_combination_version !== null &&
      pet.pending_combination_version !== undefined
        ? Number(pet.pending_combination_version)
        : null;

    if (!pendingSnap || pendingVersion === null) {
      return NextResponse.json(
        { error: "No pending recommendation update found for this pet." },
        { status: 400 }
      );
    }

    const updates =
      decision === "accept"
        ? {
            active_recommendation_snapshot: pendingSnap,
            active_combination_version: pendingVersion,
            pending_recommendation_snapshot: null,
            pending_combination_version: null,
            dismissed_combination_version: null,
          }
        : {
            dismissed_combination_version: pendingVersion,
            pending_recommendation_snapshot: null,
            pending_combination_version: null,
          };

    const { data: updated, error: updErr } = await adminSupabase
      .from("pet_profiles")
      .update(updates)
      .eq("id", petId)
      .eq("user_id", auth.user.id)
      .select("*")
      .single();

    if (updErr || !updated) {
      return NextResponse.json(
        { error: updErr?.message || "Failed saving recommendation decision." },
        { status: 400 }
      );
    }

    const activeSnap = normalizeSnapshot(
      (updated as ExtendedPetProfileRow).active_recommendation_snapshot
    );
    const activeHydrated = await hydrateRecommendationSnapshot(
      adminSupabase,
      activeSnap
    );

    revalidatePath("/account");
    revalidatePath("/recommend");
    return NextResponse.json({
      ok: true,
      decision,
      pet: updated,
      activeHydrated,
      pendingHydrated: null,
      hasUpdate: false,
    });
  } catch (err) {
    console.error("Error in POST /api/account/pets/[id]/recommendation-decision:", err);
    return NextResponse.json(
      { error: "Unexpected error processing recommendation decision." },
      { status: 500 }
    );
  }
}
