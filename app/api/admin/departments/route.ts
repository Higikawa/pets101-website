import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { buildCategorySlug } from "@/data/products";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { loadDepartmentsAndCategories } from "@/lib/admin-categories";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const adminSupabase = createAdminClient();
    const { departments, error } =
      await loadDepartmentsAndCategories(adminSupabase);
    if (error) {
      return NextResponse.json({ error }, { status: 500 });
    }

    return NextResponse.json({ ok: true, departments });
  } catch (err) {
    console.error("Error in GET /api/admin/departments:", err);
    return NextResponse.json(
      { error: "Unable to load departments." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const body = (await req.json().catch(() => null)) as {
      name?: unknown;
      sort_order?: unknown;
      is_active?: unknown;
    } | null;

    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (name.length < 2) {
      return NextResponse.json(
        { error: "Department name must be at least 2 characters." },
        { status: 400 }
      );
    }

    const slug = buildCategorySlug(name);
    if (!slug) {
      return NextResponse.json(
        { error: "Department name must contain letters or numbers." },
        { status: 400 }
      );
    }

    const isActive =
      typeof body?.is_active === "boolean" ? body.is_active : true;

    const adminSupabase = createAdminClient();
    const { data: existingRows, error: listErr } = await adminSupabase
      .from("departments")
      .select("id, name, slug, sort_order");

    if (listErr) {
      return NextResponse.json({ error: listErr.message }, { status: 500 });
    }

    const rows = (existingRows ?? []) as {
      id: string;
      name: string;
      slug: string;
      sort_order: number | null;
    }[];

    const lowerName = name.toLowerCase();
    const duplicate = rows.find(
      (row) =>
        (row.name ?? "").trim().toLowerCase() === lowerName ||
        (row.slug ?? "").trim().toLowerCase() === slug
    );

    if (duplicate) {
      return NextResponse.json(
        { error: `Department "${duplicate.name}" already exists.` },
        { status: 409 }
      );
    }

    const maxOrder = rows.reduce(
      (max, row) => Math.max(max, Number(row.sort_order ?? 0) || 0),
      0
    );
    const sortOrder =
      typeof body?.sort_order === "number" &&
      Number.isFinite(body.sort_order) &&
      body.sort_order >= 0
        ? Math.round(body.sort_order)
        : maxOrder + 1;

    const { data: inserted, error: insertErr } = await adminSupabase
      .from("departments")
      .insert([
        {
          name,
          slug,
          sort_order: sortOrder,
          is_active: isActive,
        },
      ])
      .select("id, name, slug, sort_order, is_active, created_at")
      .single();

    if (insertErr || !inserted) {
      const status = insertErr?.code === "23505" ? 409 : 400;
      return NextResponse.json(
        { error: insertErr?.message || "Failed to create department." },
        { status }
      );
    }

    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/recommend");

    return NextResponse.json(
      {
        ok: true,
        department: { ...inserted, categoryCount: 0, productCount: 0 },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Error in POST /api/admin/departments:", err);
    return NextResponse.json(
      { error: "Unexpected error creating department." },
      { status: 500 }
    );
  }
}
