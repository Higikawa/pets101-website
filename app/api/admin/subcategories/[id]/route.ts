import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { buildCategorySlug } from "@/data/products";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  findCategoryById,
  findDepartmentById,
  findSubcategoryById,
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
    const subcategoryId = (id ?? "").trim();
    if (!subcategoryId) {
      return NextResponse.json(
        { error: "Invalid subcategory ID." },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      name?: unknown;
      category_id?: unknown;
      sort_order?: unknown;
      is_active?: unknown;
    } | null;
    if (!body) {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const existing = await findSubcategoryById(adminSupabase, subcategoryId);
    if (!existing) {
      return NextResponse.json(
        { error: "Subcategory not found." },
        { status: 404 }
      );
    }

    const nextName =
      "name" in body && typeof body.name === "string"
        ? body.name.trim()
        : existing.name;
    if ("name" in body && nextName.length < 2) {
      return NextResponse.json(
        { error: "Subcategory name must be at least 2 characters." },
        { status: 400 }
      );
    }

    const nextSlug = buildCategorySlug(nextName);
    if (!nextSlug) {
      return NextResponse.json(
        { error: "Subcategory name must contain letters or numbers." },
        { status: 400 }
      );
    }

    const nextCategoryId =
      "category_id" in body && typeof body.category_id === "string"
        ? body.category_id.trim() || existing.category_id
        : existing.category_id;

    const targetCategory = await findCategoryById(adminSupabase, nextCategoryId);
    if (!targetCategory || !targetCategory.department_id) {
      return NextResponse.json(
        { error: "Destination parent category does not exist." },
        { status: 400 }
      );
    }

    const { data: siblings } = await adminSupabase
      .from("product_subcategories")
      .select("id, name, slug")
      .eq("category_id", targetCategory.id)
      .neq("id", existing.id);

    const hasDup = (
      (siblings ?? []) as { name?: string; slug?: string }[]
    ).some(
      (r) =>
        (r.name ?? "").trim().toLowerCase() === nextName.toLowerCase() ||
        (r.slug ?? "").trim().toLowerCase() === nextSlug.toLowerCase()
    );
    if (hasDup) {
      return NextResponse.json(
        {
          error: `"${nextName}" already exists inside "${targetCategory.name}".`,
        },
        { status: 409 }
      );
    }

    const updatePayload: Record<string, unknown> = {
      name: nextName,
      slug: nextSlug,
      category_id: targetCategory.id,
    };

    if (
      "sort_order" in body &&
      body.sort_order !== undefined &&
      body.sort_order !== null &&
      body.sort_order !== ""
    ) {
      updatePayload.sort_order = Math.max(
        0,
        Math.round(Number(body.sort_order) || 0)
      );
    }
    if ("is_active" in body && typeof body.is_active === "boolean") {
      updatePayload.is_active = body.is_active;
    }

    const { data, error } = await adminSupabase
      .from("product_subcategories")
      .update(updatePayload)
      .eq("id", existing.id)
      .select("id, category_id, name, slug, sort_order, is_active, created_at")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Failed to update subcategory." },
        { status: error?.code === "23505" ? 409 : 400 }
      );
    }

    // Keep denormalized product fields synced if renamed or moved to another category
    if (nextName !== existing.name || targetCategory.id !== existing.category_id) {
      const targetDept = await findDepartmentById(
        adminSupabase,
        targetCategory.department_id
      );
      if (targetDept) {
        await adminSupabase
          .from("products")
          .update({
            subcategory: nextName,
            category_id: targetCategory.id,
            category: targetCategory.name,
            department_id: targetDept.id,
            department: targetDept.slug,
          })
          .eq("subcategory_id", existing.id);
      }
    }

    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/recommend");

    return NextResponse.json({
      ok: true,
      subcategory: data,
      movedToCategoryId: targetCategory.id,
      movedToCategoryName: targetCategory.name,
      movedToDepartmentId: targetCategory.department_id,
    });
  } catch (err) {
    console.error("Error in PATCH /api/admin/subcategories/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error updating subcategory." },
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
    const subcategoryId = (id ?? "").trim();
    if (!subcategoryId) {
      return NextResponse.json(
        { error: "Invalid subcategory ID." },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      transferToSubcategoryId?: unknown;
      clearFromProducts?: unknown;
    } | null;
    const transferToId =
      typeof body?.transferToSubcategoryId === "string"
        ? body.transferToSubcategoryId.trim()
        : "";
    const clearFromProducts = Boolean(body?.clearFromProducts);

    const adminSupabase = createAdminClient();
    const existing = await findSubcategoryById(adminSupabase, subcategoryId);
    if (!existing) {
      return NextResponse.json(
        { error: "Subcategory not found." },
        { status: 404 }
      );
    }

    const { count, error: countErr } = await adminSupabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("subcategory_id", subcategoryId);

    if (countErr) {
      return NextResponse.json({ error: countErr.message }, { status: 500 });
    }

    const productCount = count ?? 0;
    if (productCount > 0) {
      if (transferToId) {
        const targetSub = await findSubcategoryById(adminSupabase, transferToId);
        if (!targetSub || targetSub.id === existing.id) {
          return NextResponse.json(
            { error: "Select a valid different destination subcategory." },
            { status: 400 }
          );
        }
        const targetCat = await findCategoryById(
          adminSupabase,
          targetSub.category_id
        );
        const targetDept = targetCat?.department_id
          ? await findDepartmentById(adminSupabase, targetCat.department_id)
          : null;
        if (!targetCat || !targetDept) {
          return NextResponse.json(
            { error: "Destination subcategory hierarchy is incomplete." },
            { status: 400 }
          );
        }

        const { error: moveErr } = await adminSupabase
          .from("products")
          .update({
            subcategory_id: targetSub.id,
            subcategory: targetSub.name,
            category_id: targetCat.id,
            category: targetCat.name,
            department_id: targetDept.id,
            department: targetDept.slug,
          })
          .eq("subcategory_id", subcategoryId);

        if (moveErr) {
          return NextResponse.json(
            { error: `Failed transferring products: ${moveErr.message}` },
            { status: 500 }
          );
        }
      } else if (clearFromProducts) {
        const { error: clearErr } = await adminSupabase
          .from("products")
          .update({
            subcategory_id: null,
            subcategory: null,
          })
          .eq("subcategory_id", subcategoryId);

        if (clearErr) {
          return NextResponse.json(
            { error: `Failed unlinking products: ${clearErr.message}` },
            { status: 500 }
          );
        }
      } else {
        return NextResponse.json(
          {
            error:
              "Subcategory still has products. Transfer them or choose to leave them without a subcategory first.",
            productCount,
          },
          { status: 409 }
        );
      }
    }

    const { error: deleteErr } = await adminSupabase
      .from("product_subcategories")
      .delete()
      .eq("id", subcategoryId);

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 400 });
    }

    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/recommend");

    return NextResponse.json({
      ok: true,
      deletedSubcategoryId: existing.id,
      deletedSubcategory: existing.name,
      affectedCount: productCount,
    });
  } catch (err) {
    console.error("Error in DELETE /api/admin/subcategories/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error deleting subcategory." },
      { status: 500 }
    );
  }
}
