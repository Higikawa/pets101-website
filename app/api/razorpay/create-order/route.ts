import { NextResponse } from "next/server";
import { cleanOptionalText, getEffectivePrice } from "@/data/products";
import { requireCustomerOrVerifiedAdmin } from "@/lib/admin-2fa";
import { loadColorVariantsByProductIds } from "@/lib/admin-color-variants";
import { getRazorpayClient } from "@/lib/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";

interface RequestedColorInput {
  name?: unknown;
  hex?: unknown;
}

interface RequestedItemInput {
  productId?: unknown;
  quantity?: unknown;
  selectedColor?: RequestedColorInput | null;
}

interface CreateOrderBody {
  items?: unknown;
  shipping?: {
    name?: unknown;
    phone?: unknown;
    address?: unknown;
  };
}

interface AuthoritativeProductRow {
  id: string;
  name: string;
  department: string;
  category: string;
  price: number | string;
  discount_percent: number | string | null;
  unit: string;
  short_description: string | null;
  specialty: string | null;
  min_age_years: number | string | null;
  max_age_years: number | string | null;
  age_min_unit?: string | null;
  age_max_unit?: string | null;
  life_stage: string | null;
  budget_tier: string | null;
  tag: string | null;
  image_url: string | null;
  in_stock: boolean;
  stock_quantity: number | string | null;
}

export async function POST(req: Request) {
  try {
    const auth = await requireCustomerOrVerifiedAdmin();
    if (!auth.ok) return auth.response;
    const user = auth.user;

    const body = (await req.json().catch(() => null)) as CreateOrderBody | null;
    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: "Your cart is empty." },
        { status: 400 }
      );
    }

    const shippingName =
      typeof body.shipping?.name === "string" ? body.shipping.name.trim() : "";
    const shippingPhone =
      typeof body.shipping?.phone === "string"
        ? body.shipping.phone.trim()
        : "";
    const shippingAddress =
      typeof body.shipping?.address === "string"
        ? body.shipping.address.trim()
        : "";

    if (!shippingName || !shippingPhone || !shippingAddress) {
      return NextResponse.json(
        { error: "Please provide your delivery name, phone, and address." },
        { status: 400 }
      );
    }

    const normalizedItems: {
      productId: string;
      quantity: number;
      selectedColor: { name: string; hex: string } | null;
    }[] = [];

    const requestedQtyByProduct = new Map<string, number>();

    for (const rawItem of body.items as RequestedItemInput[]) {
      const productId =
        typeof rawItem?.productId === "string" ? rawItem.productId.trim() : "";
      const rawQty = Number(rawItem?.quantity);

      if (!productId || !Number.isInteger(rawQty) || rawQty < 1 || rawQty > 999) {
        return NextResponse.json(
          { error: "Invalid product or quantity in cart." },
          { status: 400 }
        );
      }

      const rawColorName =
        typeof rawItem?.selectedColor?.name === "string"
          ? rawItem.selectedColor.name.trim()
          : "";
      const rawColorHex =
        typeof rawItem?.selectedColor?.hex === "string"
          ? rawItem.selectedColor.hex.trim()
          : "";

      const selectedColor = rawColorName
        ? {
            name: rawColorName,
            hex: /^#[0-9a-fA-F]{3,8}$/.test(rawColorHex)
              ? rawColorHex
              : "#2F4A3C",
          }
        : null;

      normalizedItems.push({ productId, quantity: rawQty, selectedColor });
      requestedQtyByProduct.set(
        productId,
        (requestedQtyByProduct.get(productId) ?? 0) + rawQty
      );
    }

    const uniqueProductIds = Array.from(requestedQtyByProduct.keys());
    const adminSupabase = createAdminClient();

    // Prune checkout sessions older than their 7-day expiry window
    await adminSupabase
      .from("checkout_sessions")
      .delete()
      .lt("expires_at", new Date().toISOString());

    // Lightweight per-user rate limit: max 10 checkout sessions per 10 minutes
    const tenMinAgoIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count: recentSessionCount } = await adminSupabase
      .from("checkout_sessions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", tenMinAgoIso);

    if ((recentSessionCount ?? 0) >= 10) {
      return NextResponse.json(
        {
          error:
            "Too many checkout attempts in a short time. Please wait a few minutes before retrying.",
        },
        { status: 429 }
      );
    }

    const fullOrderCols: string =
      "id, name, department, category, price, discount_percent, unit, short_description, specialty, min_age_years, max_age_years, age_min_unit, age_max_unit, life_stage, budget_tier, tag, image_url, in_stock, stock_quantity";
    const legacyOrderCols: string =
      "id, name, department, category, price, discount_percent, unit, short_description, specialty, min_age_years, max_age_years, life_stage, budget_tier, tag, image_url, in_stock, stock_quantity";

    let { data: dbProducts, error: productsError } = await adminSupabase
      .from("products")
      .select(fullOrderCols)
      .in("id", uniqueProductIds);

    if (
      productsError &&
      (productsError.message.toLowerCase().includes("does not exist") ||
        productsError.message.toLowerCase().includes("schema cache"))
    ) {
      const retry = await adminSupabase
        .from("products")
        .select(legacyOrderCols)
        .in("id", uniqueProductIds);
      dbProducts = retry.data;
      productsError = retry.error;
    }

    if (productsError || !dbProducts) {
      console.error("Failed to fetch products for checkout:", productsError);
      return NextResponse.json(
        { error: "Unable to verify live product pricing and stock." },
        { status: 500 }
      );
    }

    const productMap = new Map<string, AuthoritativeProductRow>();
    for (const row of dbProducts as unknown as AuthoritativeProductRow[]) {
      productMap.set(row.id, row);
    }

    const variantsRes = await loadColorVariantsByProductIds(
      adminSupabase,
      uniqueProductIds
    );
    const requestedQtyByProductColor = new Map<string, number>();
    for (const entry of normalizedItems) {
      const colorKey = `${entry.productId}::${(entry.selectedColor?.name ?? "").trim().toLowerCase()}`;
      requestedQtyByProductColor.set(
        colorKey,
        (requestedQtyByProductColor.get(colorKey) ?? 0) + entry.quantity
      );
    }

    for (const [productId, requestedQty] of requestedQtyByProduct.entries()) {
      const dbProd = productMap.get(productId);
      if (!dbProd) {
        return NextResponse.json(
          { error: "One of the items in your cart is no longer available." },
          { status: 400 }
        );
      }

      const prodVariants = variantsRes.map.get(productId) ?? [];
      if (prodVariants.length > 0) {
        // Validate each requested color line against its own variant stock
        for (const entry of normalizedItems.filter((it) => it.productId === productId)) {
          const requestedColorName = (entry.selectedColor?.name ?? "").trim();
          if (!requestedColorName) {
            return NextResponse.json(
              { error: `Please select a color for "${dbProd.name}".` },
              { status: 400 }
            );
          }
          const matchedVariant = prodVariants.find(
            (v) => v.color_name.trim().toLowerCase() === requestedColorName.toLowerCase()
          );
          if (!matchedVariant) {
            return NextResponse.json(
              {
                error: `Color "${requestedColorName}" is no longer available for "${dbProd.name}".`,
              },
              { status: 400 }
            );
          }
          const colorQty =
            requestedQtyByProductColor.get(
              `${productId}::${requestedColorName.toLowerCase()}`
            ) ?? entry.quantity;
          if (matchedVariant.stock <= 0) {
            return NextResponse.json(
              {
                error: `"${dbProd.name}" (${matchedVariant.color_name}) is currently out of stock.`,
              },
              { status: 400 }
            );
          }
          if (colorQty > matchedVariant.stock) {
            return NextResponse.json(
              {
                error: `Only ${matchedVariant.stock} unit(s) of "${dbProd.name}" (${matchedVariant.color_name}) remain in stock.`,
              },
              { status: 400 }
            );
          }
        }
        continue;
      }

      const stockQty =
        dbProd.stock_quantity === null || dbProd.stock_quantity === undefined
          ? dbProd.in_stock
            ? 10
            : 0
          : Math.max(0, Math.round(Number(dbProd.stock_quantity)));

      if (!dbProd.in_stock || stockQty <= 0) {
        return NextResponse.json(
          { error: `"${dbProd.name}" is currently out of stock.` },
          { status: 400 }
        );
      }

      if (requestedQty > stockQty) {
        return NextResponse.json(
          {
            error: `Only ${stockQty} unit(s) of "${dbProd.name}" remain in stock.`,
          },
          { status: 400 }
        );
      }
    }

    let mrpSubtotal = 0;
    let total = 0;

    const authoritativeItems = normalizedItems.map((entry) => {
      const dbProd = productMap.get(entry.productId)!;
      const mrpPrice = Math.max(0, Math.round(Number(dbProd.price) || 0));
      const discountPercent = Math.max(
        0,
        Math.min(90, Math.round(Number(dbProd.discount_percent ?? 0) || 0))
      );
      const effectivePrice = getEffectivePrice(mrpPrice, discountPercent);

      mrpSubtotal += mrpPrice * entry.quantity;
      total += effectivePrice * entry.quantity;

      return {
        id: dbProd.id,
        productId: dbProd.id,
        name: dbProd.name,
        department: dbProd.department,
        category: dbProd.category,
        price: effectivePrice,
        mrpPrice,
        discountPercent,
        unit: dbProd.unit,
        shortDescription: cleanOptionalText(dbProd.short_description),
        specialty: cleanOptionalText(dbProd.specialty),
        minAgeYears:
          dbProd.min_age_years !== null &&
          dbProd.min_age_years !== undefined &&
          dbProd.min_age_years !== "" &&
          Number.isFinite(Number(dbProd.min_age_years))
            ? Number(dbProd.min_age_years)
            : null,
        maxAgeYears:
          dbProd.max_age_years !== null &&
          dbProd.max_age_years !== undefined &&
          dbProd.max_age_years !== "" &&
          Number.isFinite(Number(dbProd.max_age_years))
            ? Number(dbProd.max_age_years)
            : null,
        ageMinUnit:
          dbProd.age_min_unit === "months" || dbProd.age_min_unit === "years"
            ? dbProd.age_min_unit
            : null,
        ageMaxUnit:
          dbProd.age_max_unit === "months" || dbProd.age_max_unit === "years"
            ? dbProd.age_max_unit
            : null,
        lifeStage: cleanOptionalText(dbProd.life_stage),
        budgetTier: cleanOptionalText(dbProd.budget_tier),
        tag: cleanOptionalText(dbProd.tag) ?? undefined,
        image: cleanOptionalText(dbProd.image_url) ?? "",
        colorName: entry.selectedColor?.name ?? null,
        colorHex: entry.selectedColor?.hex ?? null,
        selectedColor: entry.selectedColor,
        quantity: entry.quantity,
      };
    });

    const discount = Math.max(0, mrpSubtotal - total);
    const totalPaise = Math.round(total * 100);

    if (!Number.isFinite(totalPaise) || totalPaise < 100) {
      return NextResponse.json(
        { error: "Order total must be at least ₹1 to process online payment." },
        { status: 400 }
      );
    }

    const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
    if (!keyId) {
      return NextResponse.json(
        { error: "Razorpay key is not configured on the server." },
        { status: 500 }
      );
    }

    const razorpay = getRazorpayClient();
    const receiptRef = `pnh-${Date.now().toString(36)}-${user.id.slice(0, 6)}`;

    let rzpOrderId = "";
    try {
      const rzpOrder = await razorpay.orders.create({
        amount: totalPaise,
        currency: "INR",
        receipt: receiptRef.slice(0, 40),
        notes: {
          userId: user.id,
        },
      });
      rzpOrderId = rzpOrder.id;
    } catch (rzpErr) {
      console.error("Razorpay order creation failed:", rzpErr);
      return NextResponse.json(
        {
          error:
            "Payment gateway could not initialize the order. Please retry.",
        },
        { status: 502 }
      );
    }

    // 7-day TTL matching DB default so delayed UPI captures/webhooks stay recoverable
    const expiresAt = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000
    ).toISOString();

    const { error: sessionInsertError } = await adminSupabase
      .from("checkout_sessions")
      .insert([
        {
          razorpay_order_id: rzpOrderId,
          user_id: user.id,
          items: authoritativeItems,
          subtotal: mrpSubtotal,
          discount,
          total,
          coupon_code: "",
          shipping_name: shippingName,
          shipping_phone: shippingPhone,
          shipping_address: shippingAddress,
          expires_at: expiresAt,
        },
      ]);

    if (sessionInsertError) {
      console.error("Failed to save checkout session:", sessionInsertError);
      return NextResponse.json(
        {
          error:
            sessionInsertError.message || "Could not initialize checkout session.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      razorpayOrderId: rzpOrderId,
      amount: totalPaise,
      currency: "INR",
      keyId,
    });
  } catch (err) {
    console.error("Unexpected error in /api/razorpay/create-order:", err);
    return NextResponse.json(
      { error: "Unexpected error initiating payment." },
      { status: 500 }
    );
  }
}
