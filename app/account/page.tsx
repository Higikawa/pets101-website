import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import type { PetProfileRow } from "@/data/recommendations";
import { getLiveProducts } from "@/lib/products";
import { createClient } from "@/lib/supabase/server";
import AccountClient, {
  type OrderRow,
  type ProfileRow,
} from "./AccountClient";

async function AccountDataLoader() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [profileRes, ordersRes, adminRes, petsRes, liveProducts] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("user_id, email, full_name, phone, address, city, pincode")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("orders")
        .select(
          "id, user_id, items, subtotal, discount, total, coupon_code, shipping_name, shipping_phone, shipping_address, status, invoice_number, payment_status, payment_method, razorpay_payment_id, razorpay_refund_id, refund_amount, refund_status, refund_reason, refunded_at, paid_at, created_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(25),
      supabase
        .from("admins")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("pet_profiles")
        .select(
          "id, user_id, pet_name, pet_type, pet_age_years, life_stage, budget_tier, answers, created_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      getLiveProducts(),
    ]);

  const fallbackName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : "";

  return (
    <AccountClient
      userId={user.id}
      userEmail={user.email ?? ""}
      initialFullNameFallback={fallbackName}
      initialProfile={(profileRes.data as ProfileRow | null) ?? null}
      initialOrders={(ordersRes.data as OrderRow[]) ?? []}
      initialPets={(petsRes.data as PetProfileRow[]) ?? []}
      initialProducts={liveProducts}
      isAdmin={Boolean(adminRes.data)}
    />
  );
}

export default function AccountPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-stone-ink sm:px-6">
          Loading your account and recent orders...
        </div>
      }
    >
      <AccountDataLoader />
    </Suspense>
  );
}
