import { test, expect } from "./fixtures";

const customerEmail = process.env.TEST_CUSTOMER_EMAIL?.trim() ?? "";
const customerPassword = process.env.TEST_CUSTOMER_PASSWORD ?? "";
const adminEmail = process.env.TEST_ADMIN_EMAIL?.trim() ?? "";
const adminPassword = process.env.TEST_ADMIN_PASSWORD ?? "";

test.describe("Authenticated Role Routing & Sign-Out", () => {
  test("customer login routes straight to /account, switches tabs cleanly, hides admin, and signs out fast", async ({
    page,
  }) => {
    test.skip(
      !customerEmail || !customerPassword,
      "TEST_CUSTOMER_EMAIL and TEST_CUSTOMER_PASSWORD are not configured."
    );

    await page.goto("/login");
    await page.locator("#auth-email").fill(customerEmail);
    await page.locator("#auth-password").fill(customerPassword);
    await page.locator('button[type="submit"]').click();

    await expect(page).toHaveURL(/\/account/, { timeout: 10000 });

    // Confirm zero Admin buttons or links exist anywhere on the customer page or Navbar
    await expect(page.locator('a[href="/admin"]')).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /Inventory Admin|Admin/i })
    ).toHaveCount(0);

    // Verify top-level tabs switch cleanly
    await page.getByRole("button", { name: /My Pets/i }).click();
    await expect(
      page.getByRole("heading", { name: /My Pets/i })
    ).toBeVisible();

    await page.getByRole("button", { name: /Delivery Profile/i }).click();
    await expect(
      page.getByRole("heading", { name: /Delivery Profile/i })
    ).toBeVisible();

    await page.getByRole("button", { name: /Recent Orders/i }).click();
    await expect(
      page.getByRole("heading", { name: /Recent Orders/i })
    ).toBeVisible();

    // Verify Sign Out returns cleanly to /login within 5 seconds
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 5000 });
  });

  test("admin login routes to /admin/verify OTP gate, blocks unverified /admin access, keeps Navbar clean, and signs out", async ({
    page,
  }) => {
    test.skip(
      !adminEmail || !adminPassword,
      "TEST_ADMIN_EMAIL and TEST_ADMIN_PASSWORD are not configured."
    );

    await page.goto("/login");
    await page.locator("#auth-email").fill(adminEmail);
    await page.locator("#auth-password").fill(adminPassword);
    await page.locator('button[type="submit"]').click();

    // Admins now go through the 6-digit email OTP 2FA screen before /admin
    await expect(page).toHaveURL(/\/admin\/verify/, { timeout: 10000 });
    await expect(
      page.getByRole("heading", { name: /Verify Your Identity/i })
    ).toBeVisible();
    await expect(page.locator("#admin-otp-input")).toBeVisible();

    // Direct navigation to /admin without completing OTP must bounce back to /admin/verify
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/verify/, { timeout: 10000 });

    // Navbar must still have no Admin button or pill
    const header = page.locator("header");
    await expect(header.locator('a[href="/admin"]')).toHaveCount(0);
    await expect(
      header.getByRole("link", { name: /^Admin$/i })
    ).toHaveCount(0);

    // Sign out cleanly from /admin/verify
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 5000 });
  });
});
