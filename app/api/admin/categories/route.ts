import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { buildCategorySlug } from "@/data/products";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  loadCategoriesWithCounts,
  normalizeCategoryDepartment,
} from "@/lib/admin-categories";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const adminSupabase = createAdminClient();
    const { categories, error } = await loadCategoriesWithCounts(adminSupabase);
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
      department?: unknown;
    } | null;

    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (name.length < 2 || name.length > 60) {
      return NextResponse.json(
        { error: "Category name must be between 2 and 60 characters." },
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

    const department = normalizeCategoryDepartment(body?.department, "both");
    if (!department) {
      return NextResponse.json(
        { error: "Invalid department scope. Use pets, humans, or both." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data: existingRows, error: listErr } = await adminSupabase
      .from("product_categories")
      .select("id, name, slug, display_order");

    if (listErr) {
      return NextResponse.json({ error: listErr.message }, { status: 500 });
    }

    const rows = (existingRows ?? []) as {
      id: string;
      name: string;
      slug: string;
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
        { error: `Category "${duplicate.name}" already exists.` },
        { status: 409 }
      );
    }

    const maxOrder = rows.reduce(
      (max, row) => Math.max(max, Number(row.display_order ?? 0) || 0),
      0
    );

    const { data: inserted, error: insertErr } = await adminSupabase
      .from("product_categories")
      .insert([
        {
          name,
          slug,
          department,
          display_order: maxOrder + 1,
        },
      ])
      .select("id, name, slug, department, display_order, created_at")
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
        category: { ...inserted, productCount: 0 },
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
