// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { expect, test } from "@playwright/test";
import { expectHealthyPage, watchErrors } from "./guards";

test("primary navigation gates signed-in routes and reaches legal pages", async ({ page, isMobile }, testInfo) => {
  const errors = watchErrors(page);
  await page.goto("/");
  const menu = () => (isMobile ? page.locator("#mobile-menu") : page.getByRole("navigation", { name: "Main navigation" }));
  const open = async () => {
    if (isMobile) await page.getByRole("button", { name: "Open main menu" }).click();
  };

  await open();
  await menu().getByRole("link", { name: "Sign in" }).first().click();
  await expect(page).toHaveURL(/\/auth\/signin$/);

  await page.goto("/cards");
  await expect(page).toHaveURL(/\/auth\/signin\?callbackUrl=(?:%2F|\/)cards$/);

  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: /privacy policy/i })).toBeVisible();
  await expectHealthyPage(page, errors, testInfo);
});
