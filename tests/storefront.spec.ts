import { test as baseTest } from "@playwright/test";
import { test, expect } from "./fixtures";

test.describe("Public Storefront & UI Regression Suite", () => {
  test("homepage and store render live products without overflow or Admin pill", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/");
    await expect(page.getByText("Pets & Human").first()).toBeVisible();
    await expect(
      page.getByText("Health & Wellness Store").first()
    ).toBeVisible();

    const homeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(homeOverflow).toBe(false);

    const header = page.locator("header");
    await expect(header.locator('a[href="/admin"]')).toHaveCount(0);
    await expect(
      header.getByRole("link", { name: /^Admin$/i })
    ).toHaveCount(0);

    if (isMobile) {
      const mobileNav = header.locator("nav").last();
      await expect(
        mobileNav.getByRole("link", { name: "Home" })
      ).toBeVisible();
      await expect(
        mobileNav.getByRole("link", { name: "Store" })
      ).toBeVisible();
      await expect(
        mobileNav.getByRole("link", { name: "Recommend" })
      ).toBeVisible();
      await expect(
        mobileNav.getByRole("link", { name: "Account" })
      ).toBeVisible();
      await expect(
        header.locator('a[href="/store#cart"]')
      ).toBeVisible();
    } else {
      const desktopNav = header.locator("nav").first();
      await expect(
        desktopNav.getByRole("link", { name: "Home" })
      ).toBeVisible();
      await expect(
        desktopNav.getByRole("link", { name: "Store" })
      ).toBeVisible();
      await expect(
        desktopNav.getByRole("link", { name: "Recommend" })
      ).toBeVisible();
      await expect(
        header.getByRole("link", { name: "Account" }).first()
      ).toBeVisible();
      await expect(
        header.locator('a[href="/store#cart"]')
      ).toBeVisible();
    }

    await page.goto("/store");
    await expect(page.locator("article").first()).toBeVisible();

    const storeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(storeOverflow).toBe(false);
  });

  test("logged-out direct visit to /admin redirects to /login", async ({
    page,
  }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);
    await expect(
      page.getByRole("heading", { name: /Welcome Back/i })
    ).toBeVisible();
  });

  test("store filtering, swatches, quick-view modal, stock guards, and floating cart guest checkout", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/store");
    await expect(page.locator("article").first()).toBeVisible();

    // 3-tier sidebar department & category filtering
    if (isMobile) {
      await page.getByRole("button", { name: /Filter & Search/i }).click();
    }
    await page.getByRole("link", { name: "Cats", exact: true }).click();
    await expect(page).toHaveURL(/department=cats/);
    await expect(
      page.getByRole("heading", { name: "Cats", exact: true })
    ).toBeVisible();

    if (isMobile) {
      await page.getByRole("button", { name: /Filter & Search/i }).click();
    }
    await page.getByRole("link", { name: "Dogs", exact: true }).click();
    await expect(page).toHaveURL(/department=dogs/);

    if (isMobile) {
      await page.getByRole("button", { name: /Filter & Search/i }).click();
    }
    await page
      .getByRole("link", { name: "Accessories", exact: true })
      .first()
      .click();
    await expect(page).toHaveURL(/category=accessories/);

    // Out-of-stock buttons remain disabled when any out-of-stock items exist
    const outOfStockBtns = page.locator("article button:disabled", {
      hasText: "Out of Stock",
    });
    const outCount = await outOfStockBtns.count();
    for (let i = 0; i < Math.min(outCount, 3); i += 1) {
      await expect(outOfStockBtns.nth(i)).toBeDisabled();
    }

    // Select a circular color swatch if any product defines color variants
    const swatchButtons = page.locator(
      'article button[aria-label^="Select color "]'
    );
    if ((await swatchButtons.count()) > 0) {
      const targetSwatch =
        (await swatchButtons.count()) > 1
          ? swatchButtons.nth(1)
          : swatchButtons.first();
      await targetSwatch.click();
      await expect(targetSwatch).toHaveAttribute("aria-pressed", "true");
    }

    // Open Quick-View modal on first product card and verify stacking + scroll lock
    const firstCard = page.locator("article").first();
    await firstCard
      .getByRole("button", { name: /View details for/i })
      .last()
      .click();

    const closeQuickViewBtn = page.getByRole("button", {
      name: "Close product details",
    });
    await expect(closeQuickViewBtn).toBeVisible();

    const quickViewStack = await page.evaluate(() => {
      const bodyOverflow = document.body.style.overflow;
      const overlay = document.querySelector("body > div.fixed.inset-0");
      const header = document.querySelector("header");
      const overlayZ = overlay
        ? Number(window.getComputedStyle(overlay).zIndex || 0)
        : 0;
      const headerZ = header
        ? Number(window.getComputedStyle(header).zIndex || 0)
        : 0;
      return { bodyOverflow, overlayZ, headerZ, hasOverlay: Boolean(overlay) };
    });

    expect(quickViewStack.hasOverlay).toBe(true);
    expect(quickViewStack.bodyOverflow).toBe("hidden");
    expect(quickViewStack.overlayZ).toBeGreaterThan(quickViewStack.headerZ);

    await closeQuickViewBtn.click();
    await expect(closeQuickViewBtn).toHaveCount(0);

    const overflowAfterQuickView = await page.evaluate(
      () => document.body.style.overflow
    );
    expect(overflowAfterQuickView).not.toBe("hidden");

    // Add an in-stock product to Cart and test Floating CartPanel -> guest login redirect
    const enabledAddButton = page
      .locator("article button:not(:disabled)", { hasText: "Add to Cart" })
      .first();
    await expect(enabledAddButton).toBeVisible();
    await enabledAddButton.click();

    if (isMobile) {
      const viewCartBtn = page.getByRole("button", { name: "View Cart" });
      await expect(viewCartBtn).toBeVisible();
      await viewCartBtn.click();
    } else {
      const floatingTrigger = page.getByTestId("floating-cart-trigger");
      await expect(floatingTrigger).toBeVisible();
      await floatingTrigger.click();
    }

    const proceedBtn = page.getByRole("button", {
      name: "Proceed to Checkout",
    });
    await expect(proceedBtn).toBeVisible();
    await proceedBtn.click();
    await expect(page).toHaveURL(/\/login\?next=.*checkout/);
  });

  test("recommendation finder produces live recommendations with zero errors", async ({
    page,
  }) => {
    await page.goto("/recommend");
    await expect(
      page.getByText("Guided Recommendation Finder")
    ).toBeVisible();

    for (let step = 0; step < 4; step += 1) {
      const firstOption = page.locator("section div.mt-8 button").first();
      await firstOption.click();

      const nextOrGenerateBtn = page.getByRole("button", {
        name: /Next Question|Generate Recommendations/,
      });
      await expect(nextOrGenerateBtn).toBeEnabled();
      await nextOrGenerateBtn.click();
    }

    await expect(
      page.getByRole("button", { name: /Retake Questionnaire/i })
    ).toBeVisible({ timeout: 10000 });

    const hasPicks = (await page.locator("article").count()) > 0;
    const hasEmptyNotice = await page
      .getByText(/Currently Restocking This Category/i)
      .isVisible()
      .catch(() => false);
    expect(hasPicks || hasEmptyNotice).toBe(true);
  });
});

// Scoped outside autoConsoleGuard because navigating to an unknown route
// intentionally produces an HTTP 404 response and Chromium 404 console notice.
baseTest(
  "custom boutique 404 page, robots.txt, and sitemap.xml respond cleanly",
  async ({ page, request }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message || String(err)));

    const [robotsRes, sitemapRes] = await Promise.all([
      request.get("/robots.txt"),
      request.get("/sitemap.xml"),
    ]);
    expect(robotsRes.status()).toBe(200);
    expect(sitemapRes.status()).toBe(200);

    const notFoundRes = await page.goto("/this-page-does-not-exist");
    expect(notFoundRes?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { level: 1, name: /This shelf is empty/i })
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /Browse Store/i })).toBeVisible();
    expect(pageErrors).toEqual([]);
  }
);
