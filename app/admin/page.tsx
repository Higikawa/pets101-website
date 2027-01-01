import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { resolveUserAuthGate } from "@/lib/admin-2fa";
import { loadDepartmentsAndCategories } from "@/lib/admin-categories";
import { loadColorVariantsByProductIds } from "@/lib/admin-color-variants";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { DbProductRow } from "@/lib/products";
import AdminClient, {
  type AdminCustomerRecord,
  type AdminOrderItem,
  type AdminOrderRecord,
} from "./AdminClient";

interface RawProfileRow {
  user_id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  created_at: string | null;
}

interface RawOrderRow {
  id: string;
  user_id: string;
  items: AdminOrderItem[] | null;
  subtotal: number | string | null;
  discount: number | string | null;
  total: number | string | null;
  coupon_code: string | null;
  shipping_name: string | null;
  shipping_phone: string | null;
  shipping_address: string | null;
  status: string | null;
  invoice_number: string | null;
  payment_status: string | null;
  payment_method: string | null;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  razorpay_refund_id: string | null;
  refund_amount: number | string | null;
  refund_status: string | null;
  refund_reason: string | null;
  refunded_at: string | null;
  refund_history: {
    id: string;
    amount: number;
    status: string;
    reason: string;
    created_at: string;
  }[] | null;
  receipt_path: string | null;
  paid_at: string | null;
  shipped_at: string | null;
  estimated_delivery_days: number | null;
  tracking_note: string | null;
  shipment_notified_at: string | null;
  closed_at: string | null;
  created_at: string | null;
}

async function AdminDataLoader() {
  await connection();
  const supabase = await createClient();
  const gate = await resolveUserAuthGate(supabase);

  if (gate.status === "unauthenticated") {
    redirect("/login");
  }

  if (gate.status === "customer") {
    redirect("/account");
  }

  if (gate.status === "admin_unverified") {
    redirect("/admin/verify");
  }

  const user = gate.user;

  const adminSupabase = createAdminClient();
  const prodColsFull: string =
    "id, name, department, category, subcategory, department_id, category_id, subcategory_id, price, discount_percent, unit, short_description, specialty, ingredients, feeding_guide, shelf_life, gallery_images, color_options, min_age_years, max_age_years, age_min_unit, age_max_unit, life_stage, budget_tier, tag, image_url, in_stock, stock_quantity, created_at";
  const prodColsLegacy: string =
    "id, name, department, category, department_id, category_id, price, discount_percent, unit, short_description, specialty, ingredients, feeding_guide, shelf_life, gallery_images, color_options, min_age_years, max_age_years, life_stage, budget_tier, tag, image_url, in_stock, stock_quantity, created_at";

  // Fetch products in parallel with other admin tables, then compute taxonomy
  // counts from the already-loaded products to avoid scanning `products` twice.
  const [
    initialProductsRes,
    internalCodesRes,
    profilesRes,
    adminsRes,
    ordersRes,
  ] = await Promise.all([
    adminSupabase
      .from("products")
      .select(prodColsFull)
      .order("created_at", { ascending: false }),
    adminSupabase
      .from("product_internal_codes")
      .select("product_id, product_code"),
    adminSupabase
      .from("profiles")
      .select(
        "user_id, email, full_name, phone, address, city, pincode, created_at"
      )
      .order("created_at", { ascending: false }),
    adminSupabase.from("admins").select("user_id"),
    adminSupabase
      .from("orders")
      .select(
        "id, user_id, invoice_number, status, payment_status, payment_method, subtotal, discount, total, coupon_code, items, shipping_name, shipping_phone, shipping_address, razorpay_order_id, razorpay_payment_id, razorpay_refund_id, refund_amount, refund_status, refund_reason, refunded_at, refund_history, receipt_path, paid_at, shipped_at, estimated_delivery_days, tracking_note, shipment_notified_at, closed_at, created_at"
      )
      .order("created_at", { ascending: false }),
  ]);

  let productsRes = initialProductsRes;
  if (
    productsRes.error &&
    (productsRes.error.message.toLowerCase().includes("does not exist") ||
      productsRes.error.message.toLowerCase().includes("schema cache"))
  ) {
    productsRes = await adminSupabase
      .from("products")
      .select(prodColsLegacy)
      .order("created_at", { ascending: false });
  }

  const rawProductsList = (productsRes.data as unknown as DbProductRow[]) ?? [];
  const productIds = rawProductsList.map((p) => p.id).filter(Boolean);
  const [taxonomyRes, variantsRes] = await Promise.all([
    loadDepartmentsAndCategories(adminSupabase, rawProductsList),
    loadColorVariantsByProductIds(adminSupabase, productIds),
  ]);

  if (productsRes.error) {
    console.error("Admin products load error:", productsRes.error);
  }
  if (internalCodesRes.error) {
    console.error("Admin internal codes load error:", internalCodesRes.error);
  }
  if (profilesRes.error) {
    console.error("Admin profiles load error:", profilesRes.error);
  }
  if (adminsRes.error) {
    console.error("Admin directory load error:", adminsRes.error);
  }
  if (ordersRes.error) {
    console.error("Admin orders load error:", ordersRes.error);
  }
  if (taxonomyRes.error) {
    console.error("Admin taxonomy load error:", taxonomyRes.error);
  }

  const codeMap = new Map<string, string>();
  if (Array.isArray(internalCodesRes.data)) {
    for (const row of internalCodesRes.data as {
      product_id: string;
      product_code: string | null;
    }[]) {
      if (row.product_id && row.product_code) {
        codeMap.set(row.product_id, row.product_code);
      }
    }
  }

  const mergedProducts: DbProductRow[] = rawProductsList.map((prod) => {
    const colorVariants = variantsRes.map.get(prod.id) ?? [];
    const totalFromVariants =
      colorVariants.length > 0
        ? colorVariants.reduce((sum, v) => sum + v.stock, 0)
        : null;
    return {
      ...prod,
      product_code: codeMap.get(prod.id) ?? "",
      color_variants: colorVariants,
      ...(totalFromVariants !== null
        ? {
            stock_quantity: totalFromVariants,
            in_stock: totalFromVariants > 0,
          }
        : {}),
    };
  });

  const adminIdSet = new Set(
    ((adminsRes.data ?? []) as { user_id: string }[]).map((row) => row.user_id)
  );

  const initialOrders: AdminOrderRecord[] = (
    (ordersRes.data ?? []) as RawOrderRow[]
  ).map((row) => ({
    id: row.id,
    user_id: row.user_id,
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal ?? 0) || 0,
    discount: Number(row.discount ?? 0) || 0,
    total: Number(row.total ?? 0) || 0,
    coupon_code: row.coupon_code ?? null,
    shipping_name: row.shipping_name ?? "",
    shipping_phone: row.shipping_phone ?? "",
    shipping_address: row.shipping_address ?? "",
    status: row.status ?? "Placed",
    invoice_number: row.invoice_number ?? null,
    payment_status: row.payment_status ?? null,
    payment_method: row.payment_method ?? null,
    razorpay_order_id: row.razorpay_order_id ?? null,
    razorpay_payment_id: row.razorpay_payment_id ?? null,
    razorpay_refund_id: row.razorpay_refund_id ?? null,
    refund_amount: Number(row.refund_amount ?? 0) || 0,
    refund_status: row.refund_status ?? "",
    refund_reason: row.refund_reason ?? "",
    refunded_at: row.refunded_at ?? null,
    refund_history: Array.isArray(row.refund_history) ? row.refund_history : [],
    receipt_path: row.receipt_path ?? null,
    paid_at: row.paid_at ?? null,
    shipped_at: row.shipped_at ?? null,
    estimated_delivery_days:
      row.estimated_delivery_days !== null &&
      row.estimated_delivery_days !== undefined
        ? Number(row.estimated_delivery_days)
        : null,
    tracking_note: row.tracking_note ?? "",
    shipment_notified_at: row.shipment_notified_at ?? null,
    closed_at: row.closed_at ?? null,
    created_at: row.created_at ?? "",
  }));

  const orderStatsMap = new Map<string, { count: number; spend: number }>();
  for (const order of initialOrders) {
    const prev = orderStatsMap.get(order.user_id) ?? { count: 0, spend: 0 };
    orderStatsMap.set(order.user_id, {
      count: prev.count + 1,
      spend: prev.spend + order.total,
    });
  }

  const initialCustomers: AdminCustomerRecord[] = (
    (profilesRes.data ?? []) as RawProfileRow[]
  ).map((profile) => {
    const stats = orderStatsMap.get(profile.user_id);
    return {
      user_id: profile.user_id,
      email: profile.email ?? "",
      full_name: profile.full_name ?? "",
      phone: profile.phone ?? "",
      address: profile.address ?? "",
      city: profile.city ?? "",
      pincode: profile.pincode ?? "",
      created_at: profile.created_at ?? "",
      isAdmin: adminIdSet.has(profile.user_id),
      orderCount: stats?.count ?? 0,
      totalSpend: stats?.spend ?? 0,
    };
  });

  const loadErrors = [
    productsRes.error ? `Products: ${productsRes.error.message}` : null,
    internalCodesRes.error
      ? `Product codes: ${internalCodesRes.error.message}`
      : null,
    profilesRes.error ? `Customers: ${profilesRes.error.message}` : null,
    adminsRes.error ? `Admins: ${adminsRes.error.message}` : null,
    ordersRes.error ? `Orders: ${ordersRes.error.message}` : null,
    taxonomyRes.error ? `Taxonomy: ${taxonomyRes.error}` : null,
  ].filter((msg): msg is string => Boolean(msg));

  return (
    <AdminClient
      initialProducts={mergedProducts}
      initialCustomers={initialCustomers}
      initialOrders={initialOrders}
      initialDepartments={taxonomyRes.departments}
      initialCategories={taxonomyRes.categories}
      initialSubcategories={taxonomyRes.subcategories}
      schemaReady={taxonomyRes.schemaReady}
      subcategorySchemaReady={taxonomyRes.subcategorySchemaReady}
      colorVariantsSchemaReady={variantsRes.schemaReady}
      adminEmail={user.email ?? ""}
      initialLoadError={loadErrors.length > 0 ? loadErrors.join(" · ") : null}
    />
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-stone-ink sm:px-6">
          Verifying admin session and loading inventory...
        </div>
      }
    >
      <AdminDataLoader />
    </Suspense>
  );
}
