// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import fs from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { expectHealthyPage, watchErrors } from "./guards";

test.describe("Dec 31 Year-End Rescue", () => {
  test("filters by card, window, and posting buffer, and keeps state in the URL", async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    await page.goto("/expiring");
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();

    const chargeBy = page.getByRole("complementary", { name: "Charge-by date" });
    await expect(chargeBy.getByText("Dec 27", { exact: true })).toBeVisible();

    const search = page.getByLabel("Your cards");
    await search.fill("Platinum Card");
    await page.getByRole("option", { name: /American Express Platinum Card/ }).click();
    await expect(page.getByRole("button", { name: /Amex Platinum Card/, pressed: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Your Dec 31 credits" })).toBeVisible();

    const rows = page.getByRole("list").filter({ has: page.getByRole("link", { name: "How to use" }) }).first().getByRole("listitem");
    const platinumCount = await rows.count();
    expect(platinumCount).toBeGreaterThan(5);
    for (const text of await rows.allInnerTexts()) expect(text).toContain("American Express Platinum Card");

    await page.getByRole("group", { name: "Filter by window" }).getByRole("button", { name: /Jul–Dec half/ }).click();
    await expect(rows).not.toHaveCount(platinumCount);
    for (const text of await rows.allInnerTexts()) expect(text).toMatch(/Jul–Dec half/i);

    await chargeBy.getByText("7 days").click();
    await expect(chargeBy.getByText("Dec 24", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/cards=american-express-platinum-card/);
    await expect(page).toHaveURL(/buffer=7/);
    await expect(page).toHaveURL(/window=h2/);

    await page.reload();
    await expect(chargeBy.getByText("Dec 24", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Amex Platinum Card/, pressed: true })).toBeVisible();
    await expectHealthyPage(page, errors, testInfo);
  });

  test("each credit links to its Benefit Usage Guide", async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    await page.goto("/expiring?cards=american-express-platinum-card");
    await expect(page.getByRole("heading", { level: 2, name: "Your Dec 31 credits" })).toBeVisible();
    const guide = page.getByRole("link", { name: "How to use" }).first();
    const href = await guide.getAttribute("href");
    expect(href).toMatch(/^\/benefits\/how-to-use\/[a-z0-9-]+$/);
    await guide.click();
    await expect(page).toHaveURL(href!);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectHealthyPage(page, errors, testInfo);
  });

  test("a card with only anniversary credits gets an honest empty state", async ({ page }) => {
    await page.goto("/expiring?cards=venture-x");
    await expect(page.getByText("Nothing on these cards closes on Dec 31.")).toBeVisible();
    await expect(page.getByText(/anniversary credit/)).toBeVisible();
  });

  test("supports P1 and P2 household wallets, isolates P2-only share links, and preserves recipient localStorage", async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    await page.goto("/expiring");
    await page.evaluate(() => {
      window.localStorage.setItem(
        "perks-reminder:year-end-rescue",
        JSON.stringify({
          cards: ["card:american-express-platinum-card"],
          p2: [],
          buffer: 2,
        })
      );
    });

    // Opening a P2-only share link must NOT leak recipient's P1 Platinum card OR clobber localStorage
    await page.goto("/expiring?p2=csr");
    const rows = page.getByRole("list").filter({ has: page.getByRole("link", { name: "How to use" }) }).first().getByRole("listitem");
    await expect(rows.first()).toBeVisible();
    for (const text of await rows.allInnerTexts()) {
      expect(text).toContain("Chase Sapphire Reserve");
      expect(text).not.toContain("American Express Platinum Card");
    }

    const storedAfterShareOpen = await page.evaluate(() =>
      window.localStorage.getItem("perks-reminder:year-end-rescue")
    );
    expect(JSON.parse(storedAfterShareOpen ?? "{}")).toEqual({
      cards: ["card:american-express-platinum-card"],
      p2: [],
      buffer: 2,
    });

    // Combined P1 + P2 household URL
    await page.goto("/expiring?cards=american-express-platinum-card&p2=csr");
    const playerGroup = page.getByRole("group", { name: "Filter by cardholder" });
    await expect(playerGroup.getByRole("button", { name: /All household/, pressed: true })).toBeVisible();

    await playerGroup.getByRole("button", { name: /^P2/ }).click();
    await expect(page.getByText("AT STAKE FOR P2", { exact: false })).toBeVisible();
    for (const text of await rows.allInnerTexts()) {
      expect(text).toContain("Chase Sapphire Reserve");
      expect(text).not.toContain("American Express Platinum Card");
    }
    await expectHealthyPage(page, errors, testInfo);
  });

  test("exports a valid RFC 5545 safe-post .ics calendar with 9 AM alarms and clears stale status on state change", async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    await page.goto("/expiring?cards=american-express-platinum-card,citi-aadvantage-executive");
    await expect(page.getByRole("heading", { level: 2, name: "Your Dec 31 credits" })).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export .ics Calendar" }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/^perks-reminder-dec31-rescue-\d{4}\.ics$/);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();

    const ics = await fs.readFile(filePath!, "utf8");
    const unfolded = ics.replace(/\r\n[ \t]/g, "");
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(unfolded).toContain("BEGIN:VCALENDAR\r\n");
    expect(unfolded).toContain("VERSION:2.0\r\n");
    expect(unfolded).toContain("END:VCALENDAR\r\n");
    expect(unfolded).toMatch(/DTSTART;VALUE=DATE:\d{4}1224\r\n/);
    expect(unfolded).toMatch(/DTSTART;VALUE=DATE:\d{4}1227\r\n/);
    expect(unfolded).toContain("BEGIN:VALARM\r\n");
    expect(unfolded).toContain("TRIGGER:-P1DT15H\r\n");
    expect(unfolded).not.toContain("TRIGGER:-P2D\r\n");
    expect(unfolded).toContain("TRIGGER:PT9H\r\n");
    expect(unfolded).toContain("How to trigger:");

    const uidLines = unfolded.split("\r\n").filter((l) => l.startsWith("UID:"));
    expect(new Set(uidLines).size).toBe(uidLines.length);

    await expect(page.getByRole("status")).toContainText(/Downloaded \.ics/);

    // Changing buffer clears stale .ics download status banner
    await page.getByRole("complementary", { name: "Charge-by date" }).getByText("7 days").click();
    await expect(page.getByRole("status")).toHaveCount(0);

    await expectHealthyPage(page, errors, testInfo);
  });

  test("renders mounted <canvas> rescue card, downloads PNG via async toBlob, and restores trigger focus on close", async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    await page.goto("/expiring?cards=american-express-platinum-card,csr");
    await expect(page.getByRole("button", { name: /Amex Platinum Card/, pressed: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Chase Sapphire Reserve/, pressed: true })).toBeVisible();

    const shareTrigger = page.getByRole("button", { name: "Share Rescue Card" });
    await shareTrigger.click();
    const dialog = page.getByRole("dialog", { name: "Dec 31 Unclaimed Credits" });
    await expect(dialog).toBeVisible();

    const previewCanvas = dialog.locator("canvas");
    await expect(previewCanvas).toBeVisible();
    const canvasMetrics = await previewCanvas.evaluate((node) => {
      const canvas = node as HTMLCanvasElement;
      const ctx = canvas.getContext("2d");
      const sample = ctx ? ctx.getImageData(100, 100, 1, 1).data : [0, 0, 0, 0];
      return {
        width: canvas.width,
        height: canvas.height,
        alpha: sample[3],
      };
    });
    expect(canvasMetrics.width).toBe(1200);
    expect(canvasMetrics.height).toBe(675);
    expect(canvasMetrics.alpha).toBe(255);

    const pngDownloadPromise = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Download PNG" }).click();
    const pngDownload = await pngDownloadPromise;
    expect(pngDownload.suggestedFilename()).toMatch(/^perks-reminder-dec31-rescue-card-\d{4}\.png$/);
    const pngPath = await pngDownload.path();
    expect(pngPath).toBeTruthy();
    const pngBytes = await fs.readFile(pngPath!);
    expect(Array.from(pngBytes.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(pngBytes.byteLength).toBeGreaterThan(10_000);

    const shareInput = dialog.getByLabel(/Deep-link URL/);
    const shareUrl = await shareInput.inputValue();
    const parsedShare = new URL(shareUrl);
    expect(parsedShare.pathname).toBe("/expiring");
    expect(parsedShare.searchParams.get("cards")).toBe("american-express-platinum-card,csr");

    await dialog.getByRole("button", { name: "Copy Share Link" }).click();
    await expect(dialog.getByRole("button", { name: "Copied Share Link" })).toBeVisible();

    await dialog.getByRole("button", { name: "Close share rescue card" }).click();
    await expect(dialog).toBeHidden();
    await expect(shareTrigger).toBeFocused();

    // Opening the deep-link URL with clean storage restores the exact selected cards.
    await page.evaluate(() => window.localStorage.clear());
    await page.goto(`${parsedShare.pathname}${parsedShare.search}`);
    await expect(page.getByRole("button", { name: /Amex Platinum Card/, pressed: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Chase Sapphire Reserve/, pressed: true })).toBeVisible();
    await expectHealthyPage(page, errors, testInfo);
  });
});
