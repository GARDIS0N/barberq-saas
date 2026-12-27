import { test, expect } from "@playwright/test";

test.describe("BarberQ Complete SaaS End-to-End Flow (Tests A–M)", () => {
  test("executes full barbershop lifecycle, unified remote + walk-in queue, live updates, notifications, analytics, and tenant isolation", async ({
    browser,
  }) => {
    const suffix = Date.now().toString().slice(-6);
    const ownerEmail = `e2e-owner-${suffix}@barberq.test`;
    const shopName = `Westlands Precision ${suffix}`;

    const ownerContext = await browser.newContext();
    const ownerPage = await ownerContext.newPage();

    // TEST A: Create a new barbershop via /register
    await ownerPage.goto("/register");
    await ownerPage.fill("#reg-fullname", "James Kariuki");
    await ownerPage.fill("#reg-phone", "0712345678");
    await ownerPage.fill("#reg-email", ownerEmail);
    await ownerPage.fill("#reg-password", "StrongPass!2026");
    await ownerPage.fill("#reg-shop", shopName);
    await ownerPage.fill("#reg-town", "Nairobi");
    await ownerPage.fill("#reg-area", "Westlands");
    await ownerPage.fill("#reg-address", "Woodvale Grove, Nairobi");
    await ownerPage.click("#reg-submit");

    await expect(ownerPage).toHaveURL(/\/owner/, { timeout: 15000 });
    await expect(
      ownerPage.getByRole("heading", { name: shopName })
    ).toBeVisible();

    // TEST B: Add two barbers via /owner/barbers
    await ownerPage.goto("/owner/barbers");
    await ownerPage.fill("#barber-name", "Brian Omondi");
    await ownerPage.fill("#barber-specialty", "Skin Fades");
    await ownerPage.click("#barber-submit");
    await expect(ownerPage.getByText("Brian Omondi").first()).toBeVisible();

    await ownerPage.fill("#barber-name", "Joseph Kamau");
    await ownerPage.fill("#barber-specialty", "Beard & Shaving");
    await ownerPage.click("#barber-submit");
    await expect(ownerPage.getByText("Joseph Kamau").first()).toBeVisible();

    // TEST C: Create Haircut and Shaving services via /owner/services
    await ownerPage.goto("/owner/services");
    await ownerPage.fill("#svc-name", "Precision Skin Fade");
    await ownerPage.fill("#svc-price", "800");
    await ownerPage.fill("#svc-duration", "30");
    await ownerPage.click("#svc-submit");
    await expect(ownerPage.getByText("Precision Skin Fade").first()).toBeVisible();

    await ownerPage.fill("#svc-name", "Executive Hot Towel Shave");
    await ownerPage.selectOption("#svc-category", "Shave");
    await ownerPage.fill("#svc-price", "400");
    await ownerPage.fill("#svc-duration", "20");
    await ownerPage.click("#svc-submit");
    await expect(ownerPage.getByText("Executive Hot Towel Shave").first()).toBeVisible();

    // TEST D: Verify generated QR code on /owner/branches and grab public branch URL
    await ownerPage.goto("/owner/branches");
    const qrImg = ownerPage.locator('img[alt^="QR Code for"]').first();
    await expect(qrImg).toBeVisible();
    const qrSrc = await qrImg.getAttribute("src");
    expect(qrSrc).toMatch(/^data:image\/png;base64,/);

    const profileHref = await ownerPage
      .getByRole("link", { name: /Public Profile/i })
      .first()
      .getAttribute("href");
    expect(profileHref).toMatch(/^\/shops\//);

    // TEST E: Customer A joins remotely in an unauthenticated mobile context (no login!)
    const customerAContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const customerAPage = await customerAContext.newPage();
    await customerAPage.goto(`${profileHref}/join`);
    await expect(customerAPage.getByText("Precision Skin Fade").first()).toBeVisible();
    await customerAPage.getByRole("button", { name: /Precision Skin Fade/i }).click();
    await customerAPage.getByRole("button", { name: /Continue to Barber Selection/i }).click();
    await customerAPage.getByRole("button", { name: /Continue to Your Details/i }).click();
    await customerAPage.fill("#join-name", "Alice Wambui");
    await customerAPage.fill("#join-phone", "0722111001");
    await customerAPage.check("#join-consent");
    await customerAPage.getByRole("button", { name: /Review & Confirm/i }).click();
    await customerAPage.click("#confirm-join-btn");

    await expect(customerAPage).toHaveURL(/\/queue\//, { timeout: 15000 });
    await expect(customerAPage.getByTestId("ticket-number")).toHaveText("Q-001");
    await expect(customerAPage.getByTestId("ticket-ahead")).toHaveText("0");

    // TEST F: Customer B joins physically as a walk-in from Barber Workspace
    await ownerPage.goto("/workspace");
    await expect(ownerPage.getByTestId("queue-row-Q-001")).toBeVisible();

    await ownerPage.click("#btn-add-walk-in");
    await ownerPage.fill("#walkin-name", "David Kipchoge");
    await ownerPage.fill("#walkin-phone", "0733222002");
    await ownerPage.click("#walkin-submit");

    // TEST G: Both Customer A (Online Q-001) and Customer B (Walk-in Q-002) share the same FIFO queue
    await expect(ownerPage.getByTestId("queue-row-Q-001")).toBeVisible();
    await expect(ownerPage.getByTestId("queue-row-Q-002")).toBeVisible();
    await expect(ownerPage.getByTestId("queue-row-Q-001")).toContainText("Online");
    await expect(ownerPage.getByTestId("queue-row-Q-002")).toContainText("Walk-in");

    // Open Customer C remotely so we also verify position drop & approaching notification live!
    const customerCContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const customerCPage = await customerCContext.newPage();
    await customerCPage.goto(`${profileHref}/join`);
    await customerCPage.getByRole("button", { name: /Continue to Barber Selection/i }).click();
    await customerCPage.getByRole("button", { name: /Continue to Your Details/i }).click();
    await customerCPage.fill("#join-name", "Mercy Achieng");
    await customerCPage.fill("#join-phone", "0700333003");
    await customerCPage.check("#join-consent");
    await customerCPage.getByRole("button", { name: /Review & Confirm/i }).click();
    await customerCPage.click("#confirm-join-btn");

    await expect(customerCPage).toHaveURL(/\/queue\//, { timeout: 15000 });
    await expect(customerCPage.getByTestId("ticket-number")).toHaveText("Q-003");
    await expect(customerCPage.getByTestId("ticket-ahead")).toHaveText("2");

    // TEST H: Barber calls the next customer (Q-001)
    await ownerPage.click("#btn-call-next");
    await expect(ownerPage.getByText("Called to Chair").first()).toBeVisible();

    // TEST I & J: Customer C's queue position updates live from 2 ahead -> 1 ahead AND receives approaching notification!
    await expect(customerCPage.getByTestId("ticket-ahead")).toHaveText("1", {
      timeout: 12000,
    });
    await expect(
      customerCPage.getByTestId("ticket-notification-status")
    ).toContainText("delivered", { timeout: 12000 });

    // Customer A's ticket updates to Called to Chair
    await expect(customerAPage.getByText("Called to Chair").first()).toBeVisible({
      timeout: 12000,
    });

    // TEST K: Start and complete Q-001 service
    await ownerPage.click("#btn-start-service");
    await expect(ownerPage.getByText("Currently Serving").first()).toBeVisible();
    await ownerPage.click("#btn-complete-service");
    await expect(customerAPage.getByText("Service Completed").first()).toBeVisible({
      timeout: 12000,
    });

    // TEST L: Owner views completed service in /owner/analytics
    await ownerPage.goto("/owner/analytics");
    await expect(ownerPage.getByText("KES 800").first()).toBeVisible();
    await expect(ownerPage.getByText("1 served").first()).toBeVisible();

    // TEST M: Second independent barbershop cannot see Organization A's customers or tickets
    const org2Context = await browser.newContext();
    const org2Page = await org2Context.newPage();
    await org2Page.goto("/register");
    await org2Page.fill("#reg-fullname", "Other Owner");
    await org2Page.fill("#reg-phone", "0799888777");
    await org2Page.fill("#reg-email", `other-owner-${suffix}@barberq.test`);
    await org2Page.fill("#reg-password", "OtherPass!2026");
    await org2Page.fill("#reg-shop", `Kisumu Lounge ${suffix}`);
    await org2Page.fill("#reg-town", "Kisumu");
    await org2Page.click("#reg-submit");
    await expect(org2Page).toHaveURL(/\/owner/, { timeout: 15000 });

    const leakedCustomers = await org2Page.evaluate(async () => {
      const r = await fetch("/api/owner/customers");
      return r.json();
    });
    expect(leakedCustomers.customers).toHaveLength(0);

    // Non-admin owner cannot access super-admin API (403 Forbidden)
    const adminAttemptStatus = await org2Page.evaluate(async () => {
      const r = await fetch("/api/super-admin/overview");
      return r.status;
    });
    expect(adminAttemptStatus).toBe(403);

    await ownerContext.close();
    await customerAContext.close();
    await customerCContext.close();
    await org2Context.close();
  });
});
