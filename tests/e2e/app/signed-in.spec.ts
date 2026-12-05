// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { expect, test } from "@playwright/test";
import { expectHealthyPage, signIn, watchErrors } from "./guards";

test.describe("signed-in surfaces", () => {
  test("sign-in rejects a wrong password without leaving the page", async ({ page }) => {
    await page.goto("/auth/signin");
    await page.locator('input[type="email"]').fill("e2e-playwright@perks-reminder.test");
    await page.locator('input[type="password"]').fill("not-the-password");
    await page.getByRole("button", { name: /^sign in$/i }).click();
    await expect(page.getByRole("alert").or(page.getByText(/invalid|incorrect|failed/i)).first()).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/signin/);
  });

  test("dashboard, cards, calendar, and settings render after sign-in", async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    await signIn(page);
    for (const [path, heading] of [
      ["/", /dashboard/i],
      ["/benefits", /benefits dashboard/i],
      ["/cards", /my cards/i],
      ["/cards/calendar", /card calendar/i],
      ["/cards/new", /select a card to add/i],
      ["/settings", /settings/i],
      ["/settings/notifications", /notification settings/i],
      ["/settings/benefit-tracking", /tracking/i],
      ["/settings/data", /data/i],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await expectHealthyPage(page, errors, testInfo);
    }
  });

  test("card edit page loads for an owned physical card", async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    await signIn(page);
    await page.goto("/cards");
    const edit = page.locator('a[href^="/cards/"][href$="/edit"]').first();
    await edit.click();
    await expect(page.getByRole("heading", { level: 1, name: /^Edit / })).toBeVisible();
    await expectHealthyPage(page, errors, testInfo);
  });
});
