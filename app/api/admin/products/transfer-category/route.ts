import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  findCategoryById,
  findCategoryByNameAndDepartment,
  findDepartmentById,
  findSubcategoryById,
} from "@/lib/admin-categories";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const body = (await req.json().catch(() => null)) as {
      mode?: unknown;
      fromCategoryId?: unknown;
      fromCategory?: unknown;
      productIds?: unknown;
      toCategoryId?: unknown;
      toCategory?: unknown;
      toSubcategoryId?: unknown;
    } | null;

    if (!body) {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const mode = typeof body.mode === "string" ? body.mode.trim() : "";
    const toCatIdRaw =
      typeof body.toCategoryId === "string" ? body.toCategoryId.trim() : "";
    const toCatLegacyRaw =
      typeof body.toCategory === "string" ? body.toCategory.trim() : "";

    if (!toCatIdRaw && !toCatLegacyRaw) {
      return NextResponse.json(
        { error: "Please select a destination category." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const targetCategory = toCatIdRaw
      ? await findCategoryById(adminSupabase, toCatIdRaw)
      : await findCategoryByNameAndDepartment(adminSupabase, toCatLegacyRaw);

    if (!targetCategory || !targetCategory.department_id) {
      return NextResponse.json(
        { error: "Destination category does not exist." },
        { status: 400 }
      );
    }

    const targetDept = await findDepartmentById(
      adminSupabase,
      targetCategory.department_id
    );
    if (!targetDept) {
      return NextResponse.json(
        { error: "Destination parent department not found." },
        { status: 400 }
      );
    }

    const toSubcatIdRaw =
      typeof body.toSubcategoryId === "string"
        ? body.toSubcategoryId.trim()
        : "";
    let resolvedSubcatId: string | null = null;
    let resolvedSubcatName: string | null = null;
    if (toSubcatIdRaw) {
      const targetSub = await findSubcategoryById(adminSupabase, toSubcatIdRaw);
      if (!targetSub || targetSub.category_id !== targetCategory.id) {
        return NextResponse.json(
          {
            error:
              "Destination subcategory does not belong to the chosen category.",
          },
          { status: 400 }
        );
      }
      resolvedSubcatId = targetSub.id;
      resolvedSubcatName = targetSub.name;
    }

    const transferUpdate = {
      category_id: targetCategory.id,
      category: targetCategory.name,
      subcategory_id: resolvedSubcatId,
      subcategory: resolvedSubcatName,
      department_id: targetDept.id,
      department: targetDept.slug,
    };

    if (mode === "all") {
      const fromCatIdRaw =
        typeof body.fromCategoryId === "string"
          ? body.fromCategoryId.trim()
          : "";
      const fromCatLegacyRaw =
        typeof body.fromCategory === "string" ? body.fromCategory.trim() : "";

      if (!fromCatIdRaw && !fromCatLegacyRaw) {
        return NextResponse.json(
          { error: "Please select a source category." },
          { status: 400 }
        );
      }

      if (fromCatIdRaw) {
        if (fromCatIdRaw === targetCategory.id) {
          return NextResponse.json(
            { error: "Source and destination categories must be different." },
            { status: 400 }
          );
        }

        const { data: updatedRows, error: updateErr } = await adminSupabase
          .from("products")
          .update(transferUpdate)
          .eq("category_id", fromCatIdRaw)
          .select("id");

        if (updateErr) {
          return NextResponse.json(
            { error: updateErr.message || "Failed transferring products." },
            { status: 400 }
          );
        }

        revalidatePath("/admin");
        revalidatePath("/store");
        revalidatePath("/recommend");

        return NextResponse.json({
          ok: true,
          mode: "all",
          fromCategoryId: fromCatIdRaw,
          toCategoryId: targetCategory.id,
          toCategory: targetCategory.name,
          toSubcategoryId: resolvedSubcatId,
          toSubcategory: resolvedSubcatName,
          toDepartmentId: targetDept.id,
          toDepartmentSlug: targetDept.slug,
          updatedCount: Array.isArray(updatedRows) ? updatedRows.length : 0,
        });
      }

      if (
        fromCatLegacyRaw.toLowerCase() === targetCategory.name.toLowerCase()
      ) {
        return NextResponse.json(
          { error: "Source and destination categories must be different." },
          { status: 400 }
        );
      }

      const { data: updatedRows, error: updateErr } = await adminSupabase
        .from("products")
        .update(transferUpdate)
        .eq("category", fromCatLegacyRaw)
        .select("id");

      if (updateErr) {
        return NextResponse.json(
          { error: updateErr.message || "Failed transferring products." },
          { status: 400 }
        );
      }

      revalidatePath("/admin");
      revalidatePath("/store");
      revalidatePath("/recommend");

      return NextResponse.json({
        ok: true,
        mode: "all",
        fromCategory: fromCatLegacyRaw,
        toCategoryId: targetCategory.id,
        toCategory: targetCategory.name,
        toSubcategoryId: resolvedSubcatId,
        toSubcategory: resolvedSubcatName,
        toDepartmentId: targetDept.id,
        toDepartmentSlug: targetDept.slug,
        updatedCount: Array.isArray(updatedRows) ? updatedRows.length : 0,
      });
    }

    if (mode === "selected") {
      const cleanIds = Array.isArray(body.productIds)
        ? Array.from(
            new Set(
              body.productIds
                .filter((id): id is string => typeof id === "string")
                .map((id) => id.trim())
                .filter(Boolean)
            )
          )
        : [];

      if (cleanIds.length === 0) {
        return NextResponse.json(
          { error: "Select at least one product to transfer." },
          { status: 400 }
        );
      }

      const { data: updatedRows, error: updateErr } = await adminSupabase
        .from("products")
        .update(transferUpdate)
        .in("id", cleanIds)
        .select("id");

      if (updateErr) {
        return NextResponse.json(
          { error: updateErr.message || "Failed transferring selected products." },
          { status: 400 }
        );
      }

      revalidatePath("/admin");
      revalidatePath("/store");
      revalidatePath("/recommend");

      return NextResponse.json({
        ok: true,
        mode: "selected",
        toCategoryId: targetCategory.id,
        toCategory: targetCategory.name,
        toSubcategoryId: resolvedSubcatId,
        toSubcategory: resolvedSubcatName,
        toDepartmentId: targetDept.id,
        toDepartmentSlug: targetDept.slug,
        updatedCount: Array.isArray(updatedRows) ? updatedRows.length : 0,
      });
    }

    return NextResponse.json(
      { error: "Invalid transfer mode. Use 'all' or 'selected'." },
      { status: 400 }
    );
  } catch (err) {
    console.error("Error in POST /api/admin/products/transfer-category:", err);
    return NextResponse.json(
      { error: "Unexpected error transferring product categories." },
      { status: 500 }
    );
  }
}
