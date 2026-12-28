import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { createAdminClient } from "@/lib/supabase/admin";

const ALLOWED_STATUSES = new Set([
  "Placed",
  "Confirmed",
  "Shipped",
  "Delivered",
  "Cancelled",
]);

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const orderId = (id ?? "").trim();
    if (!orderId) {
      return NextResponse.json({ error: "Invalid order ID." }, { status: 400 });
    }

    const body = (await req.json().catch(() => null)) as {
      status?: unknown;
    } | null;
    const rawStatus =
      typeof body?.status === "string" ? body.status.trim() : "";
    const normalizedStatus = rawStatus
      ? rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1).toLowerCase()
      : "";

    if (!ALLOWED_STATUSES.has(normalizedStatus)) {
      return NextResponse.json(
        {
          error:
            "Invalid status. Allowed values: Placed, Confirmed, Shipped, Delivered, Cancelled.",
        },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data: existingOrder, error: fetchErr } = await adminSupabase
      .from("orders")
      .select("id, status, payment_status")
      .eq("id", orderId)
      .maybeSingle();

    if (fetchErr || !existingOrder) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const prevNorm = String(existingOrder.status ?? "")
      .trim()
      .toLowerCase();
    const prevPayNorm = String(existingOrder.payment_status ?? "")
      .trim()
      .toLowerCase();

    const updatePayload: { status: string; payment_status?: string } = {
      status: normalizedStatus,
    };
    if (
      prevNorm !== "cancelled" &&
      normalizedStatus === "Cancelled" &&
      prevPayNorm === "paid"
    ) {
      updatePayload.payment_status = "Refund Pending";
    }

    const { data: updated, error: updateErr } = await adminSupabase
      .from("orders")
      .update(updatePayload)
      .eq("id", orderId)
      .select("id, status, payment_status")
      .maybeSingle();

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: updateErr?.message || "Could not update order status." },
        { status: 400 }
      );
    }

    revalidatePath("/admin");
    revalidatePath("/account");
    revalidatePath("/store");

    return NextResponse.json({
      ok: true,
      order: updated,
    });
  } catch (err) {
    console.error("Error in PATCH /api/admin/orders/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error updating order." },
      { status: 500 }
    );
  }
}
