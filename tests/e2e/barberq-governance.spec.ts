import { test, expect } from "@playwright/test";

test.describe("BarberQ Extended Flows: Health, Customer Self-Cancel & Super Admin", () => {
  test("verifies /api/health, customer self-cancellation on live ticket, and Super Admin governance console", async ({
    browser,
  }) => {
    // 1. Health check endpoint
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const healthRes = await page.request.get("/api/health");
    expect(healthRes.status()).toBe(200);
    const health = await healthRes.json();
    expect(health.status).toBe("ok");
    expect(health.currency).toBe("KES");
    expect(health.timezone).toBe("Africa/Nairobi");

    // 2. Customer joins seeded Kilimani Sharp shop remotely and self-cancels ticket
    const uniquePhone = `0729${Date.now().toString().slice(-6)}`;
    await page.goto("/shops/kilimani-sharp-yaya/join");
    await page.getByRole("button", { name: /Continue to Barber Selection/i }).click();
    await page.getByRole("button", { name: /Continue to Your Details/i }).click();
    await page.fill("#join-name", "Cancel Flow Customer");
    await page.fill("#join-phone", uniquePhone);
    await page.check("#join-consent");
    await page.getByRole("button", { name: /Review & Confirm/i }).click();
    await page.click("#confirm-join-btn");

    await expect(page).toHaveURL(/\/queue\//, { timeout: 15000 });
    await page.getByRole("button", { name: /Cancel Ticket/i }).click();
    await page.getByRole("button", { name: /Yes, Cancel My Ticket/i }).click();
    await expect(page.getByText("Cancelled").first()).toBeVisible({
      timeout: 12000,
    });

    // 3. Super Admin logs in and verifies all governance tabs
    await page.goto("/login");
    await page.fill("#login-email", "admin@barberq.co.ke");
    await page.fill("#login-password", "BarberQAdmin!2026");
    await page.click("#login-submit");

    await expect(page).toHaveURL(/\/super-admin/, { timeout: 15000 });
    await expect(page.getByText("Total Businesses").first()).toBeVisible();
    await expect(page.getByText("Kilimani Sharp Studio").first()).toBeVisible();

    await page.getByRole("button", { name: /Subscription Plans/i }).click();
    await expect(page.getByText("KES 999").first()).toBeVisible();

    await page.getByRole("button", { name: /Audit Logs & Config/i }).click();
    await expect(
      page.getByText("Immutable Security & Platform Audit Logs").first()
    ).toBeVisible();

    await ctx.close();
  });
});
