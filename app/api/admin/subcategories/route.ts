import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { buildCategorySlug } from "@/data/products";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  findCategoryById,
  loadDepartmentsAndCategories,
} from "@/lib/admin-categories";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const url = new URL(req.url);
    const categoryFilter = (url.searchParams.get("category_id") ?? "").trim();

    const adminSupabase = createAdminClient();
    const { subcategories, subcategorySchemaReady, error } =
      await loadDepartmentsAndCategories(adminSupabase);

    if (error) {
      return NextResponse.json({ error }, { status: 500 });
    }

    const filtered = categoryFilter
      ? subcategories.filter((s) => s.category_id === categoryFilter)
      : subcategories;

    return NextResponse.json({
      ok: true,
      subcategories: filtered,
      subcategorySchemaReady,
    });
  } catch (err) {
    console.error("Error in GET /api/admin/subcategories:", err);
    return NextResponse.json(
      { error: "Unexpected error loading subcategories." },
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
      category_id?: unknown;
      sort_order?: unknown;
      is_active?: unknown;
    } | null;

    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (name.length < 2) {
      return NextResponse.json(
        { error: "Subcategory name must be at least 2 characters." },
        { status: 400 }
      );
    }

    const slug = buildCategorySlug(name);
    if (!slug) {
      return NextResponse.json(
        { error: "Subcategory name must contain letters or numbers." },
        { status: 400 }
      );
    }

    const categoryId =
      typeof body?.category_id === "string" ? body.category_id.trim() : "";
    if (!categoryId) {
      return NextResponse.json(
        { error: "Please select a parent category." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const parentCategory = await findCategoryById(adminSupabase, categoryId);
    if (!parentCategory) {
      return NextResponse.json(
        { error: "Selected parent category does not exist." },
        { status: 400 }
      );
    }

    const { data: dupRows } = await adminSupabase
      .from("product_subcategories")
      .select("id, name, slug")
      .eq("category_id", parentCategory.id);

    const hasDup = ((dupRows ?? []) as { name?: string; slug?: string }[]).some(
      (r) =>
        (r.name ?? "").trim().toLowerCase() === name.toLowerCase() ||
        (r.slug ?? "").trim().toLowerCase() === slug.toLowerCase()
    );
    if (hasDup) {
      return NextResponse.json(
        {
          error: `"${name}" already exists inside "${parentCategory.name}".`,
        },
        { status: 409 }
      );
    }

    const parsedOrder =
      body?.sort_order !== undefined &&
      body?.sort_order !== null &&
      body?.sort_order !== ""
        ? Math.max(0, Math.round(Number(body.sort_order) || 0))
        : (dupRows?.length ?? 0) + 1;

    const { data, error } = await adminSupabase
      .from("product_subcategories")
      .insert([
        {
          category_id: parentCategory.id,
          name,
          slug,
          sort_order: parsedOrder,
          is_active:
            typeof body?.is_active === "boolean" ? body.is_active : true,
        },
      ])
      .select("id, category_id, name, slug, sort_order, is_active, created_at")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Failed to create subcategory." },
        { status: error?.code === "23505" ? 409 : 400 }
      );
    }

    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/recommend");

    return NextResponse.json({
      ok: true,
      subcategory: {
        ...data,
        productCount: 0,
      },
    });
  } catch (err) {
    console.error("Error in POST /api/admin/subcategories:", err);
    return NextResponse.json(
      { error: "Unexpected error creating subcategory." },
      { status: 500 }
    );
  }
}
