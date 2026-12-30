import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const body = (await req.json().catch(() => null)) as {
      orderedIds?: unknown;
    } | null;

    if (!Array.isArray(body?.orderedIds) || body.orderedIds.length === 0) {
      return NextResponse.json(
        { error: "Provide a non-empty orderedIds list." },
        { status: 400 }
      );
    }

    const cleanedIds = Array.from(
      new Set(
        body.orderedIds
          .filter((id): id is string => typeof id === "string")
          .map((id) => id.trim())
          .filter(Boolean)
      )
    );

    if (cleanedIds.length === 0) {
      return NextResponse.json(
        { error: "Provide valid department IDs." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data: existingRows, error: fetchErr } = await adminSupabase
      .from("departments")
      .select("id, name, slug, sort_order, is_active, created_at")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    const existingList = (existingRows ?? []) as {
      id: string;
      name: string;
      slug: string;
      sort_order: number;
      is_active: boolean;
      created_at?: string;
    }[];
    const existingById = new Map(existingList.map((d) => [d.id, d]));

    const missingId = cleanedIds.find((id) => !existingById.has(id));
    if (missingId) {
      return NextResponse.json(
        { error: "One or more department IDs do not exist." },
        { status: 400 }
      );
    }

    // Preserve any omitted departments after the explicitly ordered ones.
    const included = new Set(cleanedIds);
    const fullOrderIds = [
      ...cleanedIds,
      ...existingList.filter((d) => !included.has(d.id)).map((d) => d.id),
    ];

    const updates = await Promise.all(
      fullOrderIds.map((deptId, idx) =>
        adminSupabase
          .from("departments")
          .update({ sort_order: idx + 1 })
          .eq("id", deptId)
      )
    );

    const firstFailed = updates.find((res) => res.error);
    if (firstFailed?.error) {
      return NextResponse.json(
        { error: firstFailed.error.message || "Failed saving department order." },
        { status: 500 }
      );
    }

    const updatedDepartments = fullOrderIds.map((deptId, idx) => ({
      ...existingById.get(deptId)!,
      sort_order: idx + 1,
    }));

    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/recommend");

    return NextResponse.json({
      ok: true,
      departments: updatedDepartments,
    });
  } catch (err) {
    console.error("Error in POST /api/admin/departments/reorder:", err);
    return NextResponse.json(
      { error: "Unexpected error reordering departments." },
      { status: 500 }
    );
  }
}
