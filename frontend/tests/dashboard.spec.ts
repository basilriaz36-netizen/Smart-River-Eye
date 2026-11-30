import { expect, test } from "@playwright/test";

test("dashboard loads and renders the alert banner", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Flood extent desk" })).toBeVisible();
  await expect(page.getByRole("status")).toBeVisible();
});
