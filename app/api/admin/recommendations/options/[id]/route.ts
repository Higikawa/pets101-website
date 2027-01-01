import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const optId = (id ?? "").trim();
    if (!optId) {
      return NextResponse.json({ error: "Invalid choice ID." }, { status: 400 });
    }

    const body = (await req.json().catch(() => null)) as {
      label?: unknown;
      sort_order?: unknown;
      is_active?: unknown;
    } | null;
    if (!body) {
      return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
    }

    // Preserve option_key and id so editing labels never breaks existing combinations or pet profiles
    const updates: Record<string, unknown> = {};
    if ("label" in body) {
      const label = typeof body.label === "string" ? body.label.trim() : "";
      if (!label) {
        return NextResponse.json(
          { error: "Choice label cannot be empty." },
          { status: 400 }
        );
      }
      updates.label = label;
    }
    if ("sort_order" in body) {
      const orderNum = Number(body.sort_order);
      if (!Number.isFinite(orderNum) || orderNum < 0) {
        return NextResponse.json({ error: "Invalid sort order." }, { status: 400 });
      }
      updates.sort_order = Math.round(orderNum);
    }
    if ("is_active" in body && typeof body.is_active === "boolean") {
      updates.is_active = body.is_active;
    }
    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No fields to update." }, { status: 400 });
    }

    const adminSupabase = createAdminClient();
    const { data, error } = await adminSupabase
      .from("recommendation_options")
      .update(updates)
      .eq("id", optId)
      .select("id, question_id, label, option_key, sort_order, is_active, created_at")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Choice not found." },
        { status: 400 }
      );
    }

    revalidatePath("/admin");
    revalidatePath("/recommend");
    return NextResponse.json({ ok: true, option: data });
  } catch (err) {
    console.error("Error in PATCH /api/admin/recommendations/options/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error updating choice." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const optId = (id ?? "").trim();
    if (!optId) {
      return NextResponse.json({ error: "Invalid choice ID." }, { status: 400 });
    }

    const adminSupabase = createAdminClient();
    const { error } = await adminSupabase
      .from("recommendation_options")
      .delete()
      .eq("id", optId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    revalidatePath("/admin");
    revalidatePath("/recommend");
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Error in DELETE /api/admin/recommendations/options/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error deleting choice." },
      { status: 500 }
    );
  }
}
