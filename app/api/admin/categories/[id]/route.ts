import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { buildCategorySlug } from "@/data/products";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  findCategoryByName,
  normalizeCategoryDepartment,
} from "@/lib/admin-categories";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const categoryId = (id ?? "").trim();
    if (!categoryId) {
      return NextResponse.json(
        { error: "Invalid category ID." },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      name?: unknown;
      department?: unknown;
      display_order?: unknown;
    } | null;

    if (!body) {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data: existing, error: fetchErr } = await adminSupabase
      .from("product_categories")
      .select("id, name, slug, department, display_order")
      .eq("id", categoryId)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json(
        { error: "Category not found." },
        { status: 404 }
      );
    }

    const updatePayload: Record<string, unknown> = {};
    let nextName = existing.name;

    if ("name" in body) {
      const trimmed = typeof body.name === "string" ? body.name.trim() : "";
      if (trimmed.length < 2 || trimmed.length > 60) {
        return NextResponse.json(
          { error: "Category name must be between 2 and 60 characters." },
          { status: 400 }
        );
      }
      const nextSlug = buildCategorySlug(trimmed);
      if (!nextSlug) {
        return NextResponse.json(
          { error: "Category name must contain letters or numbers." },
          { status: 400 }
        );
      }

      const { data: otherRows } = await adminSupabase
        .from("product_categories")
        .select("id, name, slug")
        .neq("id", categoryId);

      const lower = trimmed.toLowerCase();
      const dup = ((otherRows ?? []) as { id: string; name: string; slug: string }[]).find(
        (r) =>
          (r.name ?? "").trim().toLowerCase() === lower ||
          (r.slug ?? "").trim().toLowerCase() === nextSlug
      );

      if (dup) {
        return NextResponse.json(
          { error: `Category "${dup.name}" already exists.` },
          { status: 409 }
        );
      }

      nextName = trimmed;
      updatePayload.name = trimmed;
      updatePayload.slug = nextSlug;
    }

    if ("department" in body) {
      const dept = normalizeCategoryDepartment(body.department, "both");
      if (!dept) {
        return NextResponse.json(
          { error: "Invalid department scope. Use pets, humans, or both." },
          { status: 400 }
        );
      }
      updatePayload.department = dept;
    }

    if ("display_order" in body) {
      const orderNum = Number(body.display_order);
      if (!Number.isFinite(orderNum) || orderNum < 0) {
        return NextResponse.json(
          { error: "Display order must be 0 or greater." },
          { status: 400 }
        );
      }
      updatePayload.display_order = Math.round(orderNum);
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json(
        { error: "No valid fields provided to update." },
        { status: 400 }
      );
    }

    const { data: updatedCat, error: updateErr } = await adminSupabase
      .from("product_categories")
      .update(updatePayload)
      .eq("id", categoryId)
      .select("id, name, slug, department, display_order, created_at")
      .single();

    if (updateErr || !updatedCat) {
      return NextResponse.json(
        { error: updateErr?.message || "Failed to update category." },
        { status: updateErr?.code === "23505" ? 409 : 400 }
      );
    }

    let updatedProductsCount = 0;
    if (nextName !== existing.name) {
      const { data: movedRows, error: moveErr } = await adminSupabase
        .from("products")
        .update({ category: nextName })
        .eq("category", existing.name)
        .select("id");

      if (moveErr) {
        // Roll back category rename so products and categories stay consistent
        await adminSupabase
          .from("product_categories")
          .update({ name: existing.name, slug: existing.slug })
          .eq("id", categoryId);
        return NextResponse.json(
          {
            error: `Failed updating products to renamed category: ${moveErr.message}`,
          },
          { status: 500 }
        );
      }
      updatedProductsCount = Array.isArray(movedRows) ? movedRows.length : 0;
    }

    const { count } = await adminSupabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("category", nextName);

    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/recommend");

    return NextResponse.json({
      ok: true,
      category: { ...updatedCat, productCount: count ?? 0 },
      renamedFrom: nextName !== existing.name ? existing.name : null,
      updatedProductsCount,
    });
  } catch (err) {
    console.error("Error in PATCH /api/admin/categories/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error updating category." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const categoryId = (id ?? "").trim();
    if (!categoryId) {
      return NextResponse.json(
        { error: "Invalid category ID." },
        { status: 400 }
      );
    }

    const url = new URL(req.url);
    const body = (await req.json().catch(() => null)) as {
      transferTo?: unknown;
    } | null;
    const rawTransferTo =
      typeof body?.transferTo === "string"
        ? body.transferTo.trim()
        : (url.searchParams.get("transferTo") ?? "").trim();

    const adminSupabase = createAdminClient();
    const { data: existing, error: fetchErr } = await adminSupabase
      .from("product_categories")
      .select("id, name")
      .eq("id", categoryId)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json(
        { error: "Category not found." },
        { status: 404 }
      );
    }

    const { count, error: countErr } = await adminSupabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("category", existing.name);

    if (countErr) {
      return NextResponse.json({ error: countErr.message }, { status: 500 });
    }

    const productCount = count ?? 0;
    let resolvedTransferTarget: string | null = null;

    if (productCount > 0) {
      if (
        !rawTransferTo ||
        rawTransferTo.toLowerCase() === existing.name.trim().toLowerCase()
      ) {
        return NextResponse.json(
          {
            error:
              "Category still has products. Choose a target category to transfer them first.",
            productCount,
          },
          { status: 409 }
        );
      }

      const targetCategory = await findCategoryByName(
        adminSupabase,
        rawTransferTo
      );
      if (!targetCategory || targetCategory.id === existing.id) {
        return NextResponse.json(
          { error: "Selected target category does not exist." },
          { status: 400 }
        );
      }

      const { error: moveErr } = await adminSupabase
        .from("products")
        .update({ category: targetCategory.name })
        .eq("category", existing.name);

      if (moveErr) {
        return NextResponse.json(
          { error: `Failed transferring products: ${moveErr.message}` },
          { status: 500 }
        );
      }

      resolvedTransferTarget = targetCategory.name;
    }

    const { error: deleteErr } = await adminSupabase
      .from("product_categories")
      .delete()
      .eq("id", categoryId);

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 400 });
    }

    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/recommend");

    return NextResponse.json({
      ok: true,
      deletedCategory: existing.name,
      transferredTo: resolvedTransferTarget,
      transferredCount: productCount,
    });
  } catch (err) {
    console.error("Error in DELETE /api/admin/categories/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error deleting category." },
      { status: 500 }
    );
  }
}
