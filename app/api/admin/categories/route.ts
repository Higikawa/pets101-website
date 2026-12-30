import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { buildCategorySlug } from "@/data/products";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  findDepartmentById,
  findDepartmentBySlug,
  legacyScopeFromDepartmentSlug,
  loadDepartmentsAndCategories,
} from "@/lib/admin-categories";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const adminSupabase = createAdminClient();
    const { categories, error } =
      await loadDepartmentsAndCategories(adminSupabase);
    if (error) {
      return NextResponse.json({ error }, { status: 500 });
    }

    return NextResponse.json({ ok: true, categories });
  } catch (err) {
    console.error("Error in GET /api/admin/categories:", err);
    return NextResponse.json(
      { error: "Unable to load product categories." },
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
      department_id?: unknown;
      department?: unknown;
      sort_order?: unknown;
      is_active?: unknown;
    } | null;

    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (name.length < 2) {
      return NextResponse.json(
        { error: "Category name must be at least 2 characters." },
        { status: 400 }
      );
    }

    const slug = buildCategorySlug(name);
    if (!slug) {
      return NextResponse.json(
        { error: "Category name must contain letters or numbers." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const rawDeptId =
      typeof body?.department_id === "string" ? body.department_id.trim() : "";
    const rawDeptSlug =
      typeof body?.department === "string" ? body.department.trim() : "";

    let resolvedDept = rawDeptId
      ? await findDepartmentById(adminSupabase, rawDeptId)
      : null;
    if (!resolvedDept && rawDeptSlug) {
      resolvedDept = await findDepartmentBySlug(adminSupabase, rawDeptSlug);
    }

    if (!resolvedDept) {
      return NextResponse.json(
        { error: "Please select a valid parent department for this category." },
        { status: 400 }
      );
    }

    const isActive =
      typeof body?.is_active === "boolean" ? body.is_active : true;

    const { data: existingRows, error: listErr } = await adminSupabase
      .from("product_categories")
      .select("id, name, slug, sort_order, display_order")
      .eq("department_id", resolvedDept.id);

    if (listErr) {
      return NextResponse.json({ error: listErr.message }, { status: 500 });
    }

    const rows = (existingRows ?? []) as {
      id: string;
      name: string;
      slug: string;
      sort_order: number | null;
      display_order: number | null;
    }[];

    const lowerName = name.toLowerCase();
    const duplicate = rows.find(
      (row) =>
        (row.name ?? "").trim().toLowerCase() === lowerName ||
        (row.slug ?? "").trim().toLowerCase() === slug
    );

    if (duplicate) {
      return NextResponse.json(
        {
          error: `Category "${duplicate.name}" already exists in ${resolvedDept.name}.`,
        },
        { status: 409 }
      );
    }

    const maxOrder = rows.reduce(
      (max, row) =>
        Math.max(
          max,
          Number(row.sort_order ?? row.display_order ?? 0) || 0
        ),
      0
    );
    const sortOrder =
      typeof body?.sort_order === "number" &&
      Number.isFinite(body.sort_order) &&
      body.sort_order >= 0
        ? Math.round(body.sort_order)
        : maxOrder + 1;

    const legacyScope = legacyScopeFromDepartmentSlug(resolvedDept.slug);

    const { data: inserted, error: insertErr } = await adminSupabase
      .from("product_categories")
      .insert([
        {
          department_id: resolvedDept.id,
          name,
          slug,
          department: legacyScope,
          display_order: sortOrder,
          sort_order: sortOrder,
          is_active: isActive,
        },
      ])
      .select(
        "id, department_id, name, slug, department, display_order, sort_order, is_active, created_at"
      )
      .single();

    if (insertErr || !inserted) {
      const status = insertErr?.code === "23505" ? 409 : 400;
      return NextResponse.json(
        { error: insertErr?.message || "Failed to create category." },
        { status }
      );
    }

    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/recommend");

    return NextResponse.json(
      {
        ok: true,
        category: { ...inserted, subcategoryCount: 0, productCount: 0 },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Error in POST /api/admin/categories:", err);
    return NextResponse.json(
      { error: "Unexpected error creating category." },
      { status: 500 }
    );
  }
}
