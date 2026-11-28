import { test as setup, expect } from "@playwright/test";

/**
 * Einmal anmelden und die Sitzung für alle Tests speichern. Die Anmeldung ist
 * auf 5 Versuche pro Minute begrenzt (src/lib/auth.ts); mit einem Login je
 * Test scheiterten sonst ab dem sechsten Test auch die Wiederholungen (#57).
 */
const ADMIN_STORAGE_STATE = "playwright/.auth/admin.json";

setup("als Seed-Admin anmelden", async ({ page }) => {
  await page.goto("/login");
  await page.fill('input[type="email"]', "admin@kosten.local");
  await page.fill('input[type="password"]', "AdminPassword123!");
  await page.click('button[type="submit"]');
  await expect(page).toHaveURL("/", { timeout: 15000 });
  await page.context().storageState({ path: ADMIN_STORAGE_STATE });
});
