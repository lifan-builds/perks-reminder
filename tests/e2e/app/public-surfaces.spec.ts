// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { expect, test } from "@playwright/test";
import { expectHealthyPage, watchErrors } from "./guards";

const PUBLIC_ROUTES: Array<{ path: string; heading: RegExp }> = [
  { path: "/", heading: /your ai remembers every credit card perk/i },
  { path: "/landing", heading: /your ai remembers every credit card perk/i },
  { path: "/privacy", heading: /privacy policy/i },
  { path: "/terms", heading: /terms of service/i },
  { path: "/auth/signin", heading: /sign in/i },
  { path: "/auth/signup", heading: /create|sign up/i },
];

for (const route of PUBLIC_ROUTES) {
  test(`${route.path} renders cleanly`, async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    const response = await page.goto(route.path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: route.heading })).toBeVisible();
    await expectHealthyPage(page, errors, testInfo);
  });
}
