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
    const qId = (id ?? "").trim();
    if (!qId) {
      return NextResponse.json({ error: "Invalid question ID." }, { status: 400 });
    }

    const body = (await req.json().catch(() => null)) as {
      prompt?: unknown;
      sort_order?: unknown;
      is_active?: unknown;
    } | null;
    if (!body) {
      return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    if ("prompt" in body) {
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (prompt.length < 3) {
        return NextResponse.json(
          { error: "Question prompt must be at least 3 characters." },
          { status: 400 }
        );
      }
      updates.prompt = prompt;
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
      .from("recommendation_questions")
      .update(updates)
      .eq("id", qId)
      .select("id, prompt, sort_order, is_active, created_at, updated_at")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Question not found." },
        { status: 400 }
      );
    }

    revalidatePath("/admin");
    revalidatePath("/recommend");
    return NextResponse.json({ ok: true, question: data });
  } catch (err) {
    console.error("Error in PATCH /api/admin/recommendations/questions/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error updating question." },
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
    const qId = (id ?? "").trim();
    if (!qId) {
      return NextResponse.json({ error: "Invalid question ID." }, { status: 400 });
    }

    const adminSupabase = createAdminClient();
    const { error } = await adminSupabase
      .from("recommendation_questions")
      .delete()
      .eq("id", qId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    revalidatePath("/admin");
    revalidatePath("/recommend");
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Error in DELETE /api/admin/recommendations/questions/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error deleting question." },
      { status: 500 }
    );
  }
}
