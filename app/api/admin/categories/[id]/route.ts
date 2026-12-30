import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { buildCategorySlug, type ProductCategoryRecord } from "@/data/products";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  findCategoryById,
  findDepartmentById,
  legacyScopeFromDepartmentSlug,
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
      department_id?: unknown;
      sort_order?: unknown;
      display_order?: unknown;
      is_active?: unknown;
    } | null;

    if (!body) {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const existing = await findCategoryById(adminSupabase, categoryId);
    if (!existing) {
      return NextResponse.json(
        { error: "Category not found." },
        { status: 404 }
      );
    }

    const targetDeptId =
      typeof body.department_id === "string" && body.department_id.trim()
        ? body.department_id.trim()
        : (existing.department_id ?? "");

    const targetDept = targetDeptId
      ? await findDepartmentById(adminSupabase, targetDeptId)
      : null;

    if (!targetDept) {
      return NextResponse.json(
        { error: "Target parent department not found." },
        { status: 400 }
      );
    }

    const nextName =
      "name" in body && typeof body.name === "string"
        ? body.name.trim()
        : existing.name;

    if ("name" in body && nextName.length < 2) {
      return NextResponse.json(
        { error: "Category name must be at least 2 characters." },
        { status: 400 }
      );
    }

    const nextSlug = buildCategorySlug(nextName);
    if (!nextSlug) {
      return NextResponse.json(
        { error: "Category name must contain letters or numbers." },
        { status: 400 }
      );
    }

    const updatePayload: Record<string, unknown> = {};
    const deptChanged = targetDept.id !== existing.department_id;
    const nameChanged = nextName !== existing.name;

    if (nameChanged || deptChanged) {
      const { data: otherRows } = await adminSupabase
        .from("product_categories")
        .select("id, name, slug")
        .eq("department_id", targetDept.id)
        .neq("id", categoryId);

      const lower = nextName.toLowerCase();
      const dup = (
        (otherRows ?? []) as { id: string; name: string; slug: string }[]
      ).find(
        (r) =>
          (r.name ?? "").trim().toLowerCase() === lower ||
          (r.slug ?? "").trim().toLowerCase() === nextSlug
      );

      if (dup) {
        return NextResponse.json(
          {
            error: `Category "${dup.name}" already exists in ${targetDept.name}.`,
          },
          { status: 409 }
        );
      }
    }

    if ("name" in body) {
      updatePayload.name = nextName;
      updatePayload.slug = nextSlug;
    }

    if (deptChanged) {
      updatePayload.department_id = targetDept.id;
      updatePayload.department = legacyScopeFromDepartmentSlug(targetDept.slug);
    }

    if ("sort_order" in body || "display_order" in body) {
      const rawOrder =
        "sort_order" in body ? body.sort_order : body.display_order;
      const orderNum = Number(rawOrder);
      if (!Number.isFinite(orderNum) || orderNum < 0) {
        return NextResponse.json(
          { error: "Sort order must be 0 or greater." },
          { status: 400 }
        );
      }
      const cleanOrder = Math.round(orderNum);
      updatePayload.sort_order = cleanOrder;
      updatePayload.display_order = cleanOrder;
    }

    if ("is_active" in body) {
      if (typeof body.is_active !== "boolean") {
        return NextResponse.json(
          { error: "is_active must be a boolean." },
          { status: 400 }
        );
      }
      updatePayload.is_active = body.is_active;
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
      .select(
        "id, department_id, name, slug, department, display_order, sort_order, is_active, created_at"
      )
      .single();

    if (updateErr || !updatedCat) {
      return NextResponse.json(
        { error: updateErr?.message || "Failed to update category." },
        { status: updateErr?.code === "23505" ? 409 : 400 }
      );
    }

    let updatedProductsCount = 0;
    if (nameChanged || deptChanged) {
      const productSync: Record<string, unknown> = {
        category: nextName,
        department_id: targetDept.id,
        department: targetDept.slug,
      };
      const { data: movedRows, error: moveErr } = await adminSupabase
        .from("products")
        .update(productSync)
        .eq("category_id", categoryId)
        .select("id");

      if (moveErr) {
        await adminSupabase
          .from("product_categories")
          .update({
            name: existing.name,
            slug: existing.slug,
            department_id: existing.department_id,
            department: existing.department,
          })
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
      .eq("category_id", categoryId);

    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/recommend");

    return NextResponse.json({
      ok: true,
      category: { ...updatedCat, productCount: count ?? 0 },
      renamedFrom: nameChanged ? existing.name : null,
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
      transferToCategoryId?: unknown;
      transferTo?: unknown;
    } | null;
    const rawTargetId =
      typeof body?.transferToCategoryId === "string"
        ? body.transferToCategoryId.trim()
        : (url.searchParams.get("transferToCategoryId") ?? "").trim();
    const rawTargetLegacy =
      typeof body?.transferTo === "string"
        ? body.transferTo.trim()
        : (url.searchParams.get("transferTo") ?? "").trim();

    const adminSupabase = createAdminClient();
    const existing = await findCategoryById(adminSupabase, categoryId);
    if (!existing) {
      return NextResponse.json(
        { error: "Category not found." },
        { status: 404 }
      );
    }

    const { count: childSubcatCount } = await adminSupabase
      .from("product_subcategories")
      .select("id", { count: "exact", head: true })
      .eq("category_id", categoryId);

    if ((childSubcatCount ?? 0) > 0) {
      return NextResponse.json(
        {
          error:
            "This category still contains nested subcategories. Move or delete those subcategories first.",
          subcategoryCount: childSubcatCount,
        },
        { status: 409 }
      );
    }

    const { count, error: countErr } = await adminSupabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("category_id", categoryId);

    if (countErr) {
      return NextResponse.json({ error: countErr.message }, { status: 500 });
    }

    const productCount = count ?? 0;
    let transferredToCategoryId: string | null = null;
    let transferredToName: string | null = null;
    let transferredToDeptId: string | null = null;
    let transferredToDeptSlug: string | null = null;

    if (productCount > 0) {
      let targetCat: ProductCategoryRecord | null = rawTargetId
        ? await findCategoryById(adminSupabase, rawTargetId)
        : null;

      if (!targetCat && rawTargetLegacy && existing.department_id) {
        const { data: sameDeptMatch } = await adminSupabase
          .from("product_categories")
          .select(
            "id, department_id, name, slug, department, display_order, sort_order, is_active, created_at"
          )
          .eq("department_id", existing.department_id)
          .eq("name", rawTargetLegacy)
          .maybeSingle();
        targetCat = (sameDeptMatch as ProductCategoryRecord | null) ?? null;
      }

      if (!targetCat || targetCat.id === existing.id) {
        return NextResponse.json(
          {
            error:
              "Category still has products. Choose a target category to transfer them first.",
            productCount,
          },
          { status: 409 }
        );
      }

      const targetDept = targetCat.department_id
        ? await findDepartmentById(adminSupabase, targetCat.department_id)
        : null;
      if (!targetDept) {
        return NextResponse.json(
          { error: "Target category's parent department not found." },
          { status: 400 }
        );
      }

      const { error: moveErr } = await adminSupabase
        .from("products")
        .update({
          category_id: targetCat.id,
          category: targetCat.name,
          subcategory_id: null,
          subcategory: null,
          department_id: targetDept.id,
          department: targetDept.slug,
        })
        .eq("category_id", categoryId);

      if (moveErr) {
        return NextResponse.json(
          { error: `Failed transferring products: ${moveErr.message}` },
          { status: 500 }
        );
      }

      transferredToCategoryId = targetCat.id;
      transferredToName = targetCat.name;
      transferredToDeptId = targetDept.id;
      transferredToDeptSlug = targetDept.slug;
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
      deletedCategoryId: existing.id,
      transferredTo: transferredToName,
      transferredToCategoryId,
      transferredToDepartmentId: transferredToDeptId,
      transferredToDepartmentSlug: transferredToDeptSlug,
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
