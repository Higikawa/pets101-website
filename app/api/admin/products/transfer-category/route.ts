import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { findCategoryByName } from "@/lib/admin-categories";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const body = (await req.json().catch(() => null)) as {
      mode?: unknown;
      fromCategory?: unknown;
      productIds?: unknown;
      toCategory?: unknown;
    } | null;

    if (!body) {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const mode = typeof body.mode === "string" ? body.mode.trim() : "";
    const rawToCategory =
      typeof body.toCategory === "string" ? body.toCategory.trim() : "";

    if (!rawToCategory) {
      return NextResponse.json(
        { error: "Please select a destination category." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const targetCategory = await findCategoryByName(adminSupabase, rawToCategory);
    if (!targetCategory) {
      return NextResponse.json(
        { error: "Destination category does not exist." },
        { status: 400 }
      );
    }

    if (mode === "all") {
      const fromCategory =
        typeof body.fromCategory === "string" ? body.fromCategory.trim() : "";
      if (!fromCategory) {
        return NextResponse.json(
          { error: "Please select a source category." },
          { status: 400 }
        );
      }
      if (fromCategory.toLowerCase() === targetCategory.name.toLowerCase()) {
        return NextResponse.json(
          { error: "Source and destination categories must be different." },
          { status: 400 }
        );
      }

      const { data: updatedRows, error: updateErr } = await adminSupabase
        .from("products")
        .update({ category: targetCategory.name })
        .eq("category", fromCategory)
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
        fromCategory,
        toCategory: targetCategory.name,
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
        .update({ category: targetCategory.name })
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
        toCategory: targetCategory.name,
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
