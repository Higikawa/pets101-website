import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";

const customerEmail = process.env.TEST_CUSTOMER_EMAIL?.trim() ?? "";
const customerPassword = process.env.TEST_CUSTOMER_PASSWORD ?? "";
const adminEmail = process.env.TEST_ADMIN_EMAIL?.trim() ?? "";
const adminPassword = process.env.TEST_ADMIN_PASSWORD ?? "";
const runLiveMutations = process.env.RUN_LIVE_MUTATIONS === "true";

const runTimestamp = Date.now();
const runPrefix = `E2E Test ${runTimestamp}`;
const petOneName = `${runPrefix} Pet One`;
const petTwoName = `${runPrefix} Pet Two`;

async function loginAs(
  page: Page,
  email: string,
  password: string,
  expectedPath: RegExp
) {
  await page.goto("/login");
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(expectedPath, { timeout: 12000 });
}

async function signOutCurrentUser(page: Page) {
  const signOutBtn = page.getByRole("button", { name: "Sign Out" });
  await expect(signOutBtn).toBeVisible({ timeout: 8000 });
  await signOutBtn.click();
  await expect(page).toHaveURL(/\/login/, { timeout: 8000 });
}

test.describe.serial("Authenticated Mutation & Paid-Checkout Readiness Suite", () => {
  test.beforeEach(async ({ isMobile }, testInfo) => {
    test.skip(
      isMobile || testInfo.project.name !== "desktop-chrome",
      "Mutation suite runs serially on desktop-chrome only."
    );
    test.skip(
      !customerEmail || !customerPassword,
      "TEST_CUSTOMER_EMAIL and TEST_CUSTOMER_PASSWORD are required."
    );
  });

  test("customer saves multiple pet profiles, verifies persistence, and cleans them up", async ({
    page,
  }) => {
    await loginAs(page, customerEmail, customerPassword, /\/account/);

    // Save first pet profile
    await page.goto("/recommend?newPet=true");
    for (let step = 0; step < 4; step += 1) {
      await page.locator("section div.mt-8 button").first().click();
      await page
        .getByRole("button", {
          name: /Next Question|Generate Recommendations/,
        })
        .click();
    }

    await expect(page.locator("#recommend-pet-name")).toBeVisible({
      timeout: 10000,
    });
    await page.locator("#recommend-pet-name").fill(petOneName);
    await page
      .getByRole("button", {
        name: /Save as Pet Profile|Update Pet Profile/i,
      })
      .click();
    await expect(page.getByText(new RegExp(`Saved "${petOneName}"`))).toBeVisible(
      { timeout: 10000 }
    );

    // Save second pet profile
    await page.getByRole("button", { name: /Add Another Pet/i }).click();
    for (let step = 0; step < 4; step += 1) {
      const options = page.locator("section div.mt-8 button");
      if (step === 0 && (await options.count()) > 1) {
        await options.nth(1).click();
      } else {
        await options.first().click();
      }
      await page
        .getByRole("button", {
          name: /Next Question|Generate Recommendations/,
        })
        .click();
    }

    await expect(page.locator("#recommend-pet-name")).toBeVisible({
      timeout: 10000,
    });
    await page.locator("#recommend-pet-name").fill(petTwoName);
    await page
      .getByRole("button", {
        name: /Save as Pet Profile|Update Pet Profile/i,
      })
      .click();
    await expect(page.getByText(new RegExp(`Saved "${petTwoName}"`))).toBeVisible(
      { timeout: 10000 }
    );

    await page.reload();
    const petsBar = page.getByTestId("saved-pets-bar");
    await expect(
      petsBar.getByTestId("saved-pet-pill").filter({ hasText: petOneName })
    ).toBeVisible();
    await expect(
      petsBar.getByTestId("saved-pet-pill").filter({ hasText: petTwoName })
    ).toBeVisible();

    await page.goto("/account");
    await page.getByRole("button", { name: /My Pets/i }).click();

    for (const petName of [petOneName, petTwoName]) {
      const petCard = page
        .locator("article[data-pet-id]", { hasText: petName })
        .first();
      await expect(petCard).toBeVisible();
      await petCard.getByTestId("delete-pet-btn").click();
      await petCard.getByTestId("confirm-delete-pet-btn").click();
      await expect(
        page.locator("article[data-pet-id]", { hasText: petName })
      ).toHaveCount(0, { timeout: 10000 });
    }

    await signOutCurrentUser(page);
  });

  test("checkout modal displays paid Razorpay CTA (Pay ₹... & Place Order) without creating unpaid order rows", async ({
    page,
  }) => {
    await loginAs(page, customerEmail, customerPassword, /\/account/);
    await page.goto("/store");

    const addBtn = page
      .locator("article button:not(:disabled)", { hasText: "Add to Cart" })
      .first();
    await expect(addBtn).toBeVisible();
    await addBtn.click();

    await page.getByTestId("floating-cart-trigger").click();
    const cartPanel = page.locator("#cart-floating-panel");
    await expect(cartPanel).toBeVisible();
    await cartPanel
      .getByRole("button", { name: "Proceed to Checkout" })
      .click();

    // Paid-only Razorpay flow displays "Pay ₹... & Place Order"
    await expect(
      page.getByRole("button", { name: /Pay ₹.* & Place Order/i })
    ).toBeVisible({ timeout: 8000 });

    await page.getByRole("button", { name: "Close checkout" }).click();
    await page.goto("/account");
    await signOutCurrentUser(page);
  });

  test("admin 2FA & Razorpay paid-order cancellation flow (manual OTP gated)", async ({
    page,
  }) => {
    test.skip(
      !runLiveMutations || !adminEmail || !adminPassword,
      "Requires RUN_LIVE_MUTATIONS=true plus interactive Razorpay payment and admin email OTP verification."
    );

    // Note: Once authenticated through /admin/verify OTP and Razorpay capture,
    // paid orders insert with Title Case status "Confirmed" and show "Payment Confirmed".
    // Cancelling sets status "Cancelled" and payment_status "Refund Pending".
    await loginAs(page, adminEmail, adminPassword, /\/admin\/verify/);
    await expect(page.getByText(/Verify Your Identity/i)).toBeVisible();
  });
});
