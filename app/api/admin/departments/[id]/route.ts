import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { buildCategorySlug } from "@/data/products";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { legacyScopeFromDepartmentSlug } from "@/lib/admin-categories";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const deptId = (id ?? "").trim();
    if (!deptId) {
      return NextResponse.json(
        { error: "Invalid department ID." },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      name?: unknown;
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
    const { data: existing, error: fetchErr } = await adminSupabase
      .from("departments")
      .select("id, name, slug, sort_order, is_active")
      .eq("id", deptId)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json(
        { error: "Department not found." },
        { status: 404 }
      );
    }

    const updatePayload: Record<string, unknown> = {};

    if ("name" in body) {
      const trimmed = typeof body.name === "string" ? body.name.trim() : "";
      if (trimmed.length < 2) {
        return NextResponse.json(
          { error: "Department name must be at least 2 characters." },
          { status: 400 }
        );
      }
      if (!buildCategorySlug(trimmed)) {
        return NextResponse.json(
          { error: "Department name must contain letters or numbers." },
          { status: 400 }
        );
      }

      const { data: otherRows } = await adminSupabase
        .from("departments")
        .select("id, name")
        .neq("id", deptId);

      const lower = trimmed.toLowerCase();
      const dup = ((otherRows ?? []) as { id: string; name: string }[]).find(
        (r) => (r.name ?? "").trim().toLowerCase() === lower
      );
      if (dup) {
        return NextResponse.json(
          { error: `Department "${dup.name}" already exists.` },
          { status: 409 }
        );
      }

      updatePayload.name = trimmed;
    }

    if ("sort_order" in body) {
      const orderNum = Number(body.sort_order);
      if (!Number.isFinite(orderNum) || orderNum < 0) {
        return NextResponse.json(
          { error: "Sort order must be 0 or greater." },
          { status: 400 }
        );
      }
      updatePayload.sort_order = Math.round(orderNum);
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

    const { data: updated, error: updateErr } = await adminSupabase
      .from("departments")
      .update(updatePayload)
      .eq("id", deptId)
      .select("id, name, slug, sort_order, is_active, created_at")
      .single();

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: updateErr?.message || "Failed to update department." },
        { status: 400 }
      );
    }

    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/recommend");

    return NextResponse.json({
      ok: true,
      department: updated,
    });
  } catch (err) {
    console.error("Error in PATCH /api/admin/departments/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error updating department." },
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
    const deptId = (id ?? "").trim();
    if (!deptId) {
      return NextResponse.json(
        { error: "Invalid department ID." },
        { status: 400 }
      );
    }

    const url = new URL(req.url);
    const body = (await req.json().catch(() => null)) as {
      transferToDepartmentId?: unknown;
    } | null;
    const transferToDeptId =
      typeof body?.transferToDepartmentId === "string"
        ? body.transferToDepartmentId.trim()
        : (url.searchParams.get("transferToDepartmentId") ?? "").trim();

    const adminSupabase = createAdminClient();
    const { data: existing, error: fetchErr } = await adminSupabase
      .from("departments")
      .select("id, name, slug")
      .eq("id", deptId)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json(
        { error: "Department not found." },
        { status: 404 }
      );
    }

    const [catsRes, prodsRes] = await Promise.all([
      adminSupabase
        .from("product_categories")
        .select("id, name, slug")
        .eq("department_id", deptId),
      adminSupabase
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("department_id", deptId),
    ]);

    if (catsRes.error || prodsRes.error) {
      return NextResponse.json(
        {
          error:
            catsRes.error?.message ||
            prodsRes.error?.message ||
            "Failed checking department dependencies.",
        },
        { status: 500 }
      );
    }

    const srcCategories = (catsRes.data ?? []) as {
      id: string;
      name: string;
      slug: string;
    }[];
    const productCount = prodsRes.count ?? 0;

    if (srcCategories.length > 0 || productCount > 0) {
      if (!transferToDeptId || transferToDeptId === deptId) {
        return NextResponse.json(
          {
            error:
              "Department still contains categories or products. Select a target department to transfer them first.",
            categoryCount: srcCategories.length,
            productCount,
          },
          { status: 409 }
        );
      }

      const { data: targetDept, error: targetErr } = await adminSupabase
        .from("departments")
        .select("id, name, slug")
        .eq("id", transferToDeptId)
        .maybeSingle();

      if (targetErr || !targetDept) {
        return NextResponse.json(
          { error: "Selected target department does not exist." },
          { status: 400 }
        );
      }

      const { data: targetCatsData } = await adminSupabase
        .from("product_categories")
        .select("id, name, slug")
        .eq("department_id", targetDept.id);

      const targetCatsBySlug = new Map<
        string,
        { id: string; name: string; slug: string }
      >();
      for (const tc of (targetCatsData ?? []) as {
        id: string;
        name: string;
        slug: string;
      }[]) {
        targetCatsBySlug.set(tc.slug.toLowerCase(), tc);
      }

      const targetScope = legacyScopeFromDepartmentSlug(targetDept.slug);

      for (const srcCat of srcCategories) {
        const collision = targetCatsBySlug.get(srcCat.slug.toLowerCase());
        if (collision) {
          // Migrate or merge any nested tier-3 subcategories before deleting srcCat
          const [srcSubRes, tgtSubRes] = await Promise.all([
            adminSupabase
              .from("product_subcategories")
              .select("id, name, slug")
              .eq("category_id", srcCat.id),
            adminSupabase
              .from("product_subcategories")
              .select("id, name, slug")
              .eq("category_id", collision.id),
          ]);

          const srcSubs = (srcSubRes.data ?? []) as {
            id: string;
            name: string;
            slug: string;
          }[];
          const tgtSubBySlug = new Map<
            string,
            { id: string; name: string; slug: string }
          >();
          for (const ts of (tgtSubRes.data ?? []) as {
            id: string;
            name: string;
            slug: string;
          }[]) {
            tgtSubBySlug.set(ts.slug.toLowerCase(), ts);
          }

          for (const sSub of srcSubs) {
            const subCollision = tgtSubBySlug.get(sSub.slug.toLowerCase());
            if (subCollision) {
              const { error: moveSubProdErr } = await adminSupabase
                .from("products")
                .update({
                  department_id: targetDept.id,
                  department: targetDept.slug,
                  category_id: collision.id,
                  category: collision.name,
                  subcategory_id: subCollision.id,
                  subcategory: subCollision.name,
                })
                .eq("subcategory_id", sSub.id);
              if (moveSubProdErr) {
                return NextResponse.json(
                  { error: `Failed merging subcategory products: ${moveSubProdErr.message}` },
                  { status: 500 }
                );
              }
              const { error: delDupSubErr } = await adminSupabase
                .from("product_subcategories")
                .delete()
                .eq("id", sSub.id);
              if (delDupSubErr) {
                return NextResponse.json(
                  { error: `Failed removing duplicate subcategory: ${delDupSubErr.message}` },
                  { status: 500 }
                );
              }
            } else {
              const { error: moveSubErr } = await adminSupabase
                .from("product_subcategories")
                .update({ category_id: collision.id })
                .eq("id", sSub.id);
              if (moveSubErr) {
                return NextResponse.json(
                  { error: `Failed moving subcategory: ${moveSubErr.message}` },
                  { status: 500 }
                );
              }
            }
          }

          const { error: moveProdErr } = await adminSupabase
            .from("products")
            .update({
              department_id: targetDept.id,
              department: targetDept.slug,
              category_id: collision.id,
              category: collision.name,
            })
            .eq("category_id", srcCat.id);

          if (moveProdErr) {
            return NextResponse.json(
              { error: `Failed moving products: ${moveProdErr.message}` },
              { status: 500 }
            );
          }

          const { error: delDupCatErr } = await adminSupabase
            .from("product_categories")
            .delete()
            .eq("id", srcCat.id);

          if (delDupCatErr) {
            return NextResponse.json(
              { error: `Failed merging category: ${delDupCatErr.message}` },
              { status: 500 }
            );
          }
        } else {
          const { error: moveProdErr } = await adminSupabase
            .from("products")
            .update({
              department_id: targetDept.id,
              department: targetDept.slug,
            })
            .eq("category_id", srcCat.id);

          if (moveProdErr) {
            return NextResponse.json(
              { error: `Failed updating products: ${moveProdErr.message}` },
              { status: 500 }
            );
          }

          const { error: moveCatErr } = await adminSupabase
            .from("product_categories")
            .update({
              department_id: targetDept.id,
              department: targetScope,
            })
            .eq("id", srcCat.id);

          if (moveCatErr) {
            return NextResponse.json(
              { error: `Failed moving category: ${moveCatErr.message}` },
              { status: 500 }
            );
          }
        }
      }

      // Catch any products referencing department_id directly without matching above
      const { error: remProdErr } = await adminSupabase
        .from("products")
        .update({
          department_id: targetDept.id,
          department: targetDept.slug,
        })
        .eq("department_id", deptId);

      if (remProdErr) {
        return NextResponse.json(
          { error: `Failed transferring remaining products: ${remProdErr.message}` },
          { status: 500 }
        );
      }
    }

    const { error: deleteErr } = await adminSupabase
      .from("departments")
      .delete()
      .eq("id", deptId);

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 400 });
    }

    revalidatePath("/admin");
    revalidatePath("/store");
    revalidatePath("/recommend");

    return NextResponse.json({
      ok: true,
      deletedDepartment: existing.name,
      transferredToDepartmentId: transferToDeptId || null,
      transferredProducts: productCount,
      transferredCategories: srcCategories.length,
    });
  } catch (err) {
    console.error("Error in DELETE /api/admin/departments/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error deleting department." },
      { status: 500 }
    );
  }
}
