import { test, expect } from "@playwright/test";

const POLICY_PAGES = [
  { path: "/privacy-policy", heading: /Privacy Policy/i },
  { path: "/terms", heading: /Terms & Conditions/i },
  { path: "/refund-policy", heading: /Cancellation & Refund Policy/i },
  { path: "/shipping-policy", heading: /Shipping & Delivery Policy/i },
  { path: "/contact", heading: /Contact Us/i },
];

test.describe("Production Security Guards & Razorpay KYC Pages", () => {
  for (const entry of POLICY_PAGES) {
    test(`${entry.path} returns HTTP 200 with required business & GST details`, async ({
      page,
    }) => {
      const response = await page.goto(entry.path);
      expect(response?.status()).toBe(200);
      await expect(
        page.getByRole("heading", { level: 1, name: entry.heading })
      ).toBeVisible();
      await expect(page.getByText(/PETS N HUMAN/i).first()).toBeVisible();
      await expect(page.getByText(/33AAFPA6219E1ZC/).first()).toBeVisible();
      await expect(page.getByText(/75500\s*86905/).first()).toBeVisible();
    });
  }

  test("/contact includes full operational street address for Razorpay Live KYC", async ({
    page,
  }) => {
    await page.goto("/contact");
    await expect(page.getByText(/112\/1 R K Mutt Road/i)).toBeVisible();
    await expect(page.getByText(/600004/)).toBeVisible();
  });

  test("unauthenticated & non-2FA requests to /api/admin/* are blocked with 401/403", async ({
    request,
  }) => {
    const checks = [
      request.post("/api/admin/products", { data: { name: "Blocked Test" } }),
      request.patch("/api/admin/orders/test-id", {
        data: { status: "Cancelled" },
      }),
      request.post("/api/admin/refund", { data: { orderId: "test-id" } }),
      request.get("/api/admin/export/orders-csv?month=all"),
      request.get("/api/admin/export/receipts-zip?month=all"),
    ];

    const responses = await Promise.all(checks);
    for (const res of responses) {
      expect([401, 403]).toContain(res.status());
    }
  });

  test("/api/razorpay/webhook rejects invalid signatures with 400 (or 503 when secret unset)", async ({
    request,
  }) => {
    const res = await request.post("/api/razorpay/webhook", {
      data: JSON.stringify({ event: "payment.captured" }),
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": "invalid-signature",
      },
    });
    expect([400, 503]).toContain(res.status());
  });

  test("logged-in customer receives 403 on /api/admin/* endpoints", async ({
    page,
  }) => {
    const email = process.env.TEST_CUSTOMER_EMAIL?.trim() ?? "";
    const password = process.env.TEST_CUSTOMER_PASSWORD ?? "";
    test.skip(
      !email || !password,
      "TEST_CUSTOMER_EMAIL and TEST_CUSTOMER_PASSWORD not configured."
    );

    await page.goto("/login");
    await page.locator("#auth-email").fill(email);
    await page.locator("#auth-password").fill(password);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/account/, { timeout: 10000 });

    const [prodRes, refundRes, csvRes] = await Promise.all([
      page.request.post("/api/admin/products", {
        data: { name: "Blocked Customer Product" },
      }),
      page.request.post("/api/admin/refund", { data: { orderId: "test-id" } }),
      page.request.get("/api/admin/export/orders-csv?month=all"),
    ]);

    expect(prodRes.status()).toBe(403);
    expect(refundRes.status()).toBe(403);
    expect(csvRes.status()).toBe(403);
  });

  test("logged-in pre-2FA admin (without ph_admin_2fa cookie) receives 403 on /api/admin/* endpoints", async ({
    page,
  }) => {
    const email = process.env.TEST_ADMIN_EMAIL?.trim() ?? "";
    const password = process.env.TEST_ADMIN_PASSWORD ?? "";
    test.skip(
      !email || !password,
      "TEST_ADMIN_EMAIL and TEST_ADMIN_PASSWORD not configured."
    );

    await page.goto("/login");
    await page.locator("#auth-email").fill(email);
    await page.locator("#auth-password").fill(password);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/admin\/verify/, { timeout: 10000 });

    const [prodRes, refundRes, csvRes] = await Promise.all([
      page.request.post("/api/admin/products", {
        data: { name: "Blocked Pre2FA Product" },
      }),
      page.request.post("/api/admin/refund", { data: { orderId: "test-id" } }),
      page.request.get("/api/admin/export/orders-csv?month=all"),
    ]);

    expect(prodRes.status()).toBe(403);
    expect(refundRes.status()).toBe(403);
    expect(csvRes.status()).toBe(403);
  });

  test("anonymous PostgREST query to products cannot read product_code", async ({
    request,
  }) => {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    test.skip(
      !supabaseUrl || !anonKey,
      "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY not set in test environment."
    );

    const res = await request.get(
      `${supabaseUrl}/rest/v1/products?select=id,product_code&limit=1`,
      {
        headers: {
          apikey: anonKey!,
          Authorization: `Bearer ${anonKey!}`,
        },
      }
    );
    expect([400, 401, 403, 404]).toContain(res.status());
  });
});
