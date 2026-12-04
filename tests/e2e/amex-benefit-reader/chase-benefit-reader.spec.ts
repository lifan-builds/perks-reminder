// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const CHROME_CONTENT_BUNDLE = resolve(process.cwd(), "release/chrome-extension/content.js");
const SYNTHETIC_CHASE_BENEFITS_URL = "https://secure.chase.com/web/auth/dashboard#/dashboard/cardBenefits";
const SYNTHETIC_CHASE_LOGIN_URL = "https://secure.chase.com/web/auth/logon/logon/chaseOnline";

const SYNTHETIC_CHASE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Synthetic Chase Card Benefits &amp; Offers</title>
  </head>
  <body>
    <main>
      <section data-testid="card-benefits-section" data-card-name="Chase Sapphire Reserve" data-ending-digits="4821">
        <article data-testid="benefit-tracker-card">
          <h3>$300 Annual Travel Credit</h3>
          <p>$185.00 of $300.00 used</p>
          <p>Valid Jan 1, 2026 - Dec 31, 2026</p>
        </article>
        <article data-testid="benefit-tracker-card">
          <h3>$500 The Edit by Chase Travel Credit</h3>
          <p>$250 of $500 used</p>
          <p>Valid Jan 1, 2026 - Dec 31, 2026</p>
        </article>
        <article data-testid="chase-offer-tile">
          <h4>10% back at Shake Shack</h4>
          <p>Up to $12.00 back · Added to card · Expires Dec 31, 2026</p>
        </article>
      </section>

      <section data-testid="card-benefits-section" data-card-name="Chase Freedom Flex" data-ending-digits="3309">
        <article data-testid="benefit-tracker-card">
          <h3>5% Cash Back Quarterly Bonus Categories</h3>
          <p>$750 of $1,500 spent in Q4 2026</p>
          <p>Activated</p>
        </article>
      </section>
    </main>
  </body>
</html>`;

test.describe("Chrome Extension v2.0.0 Chase Benefit & Offer Reader E2E", () => {
  test("scans Chase recurring credits + Chase Offers locally and delivers a one-time /integrations/chase-sync mailbox handoff", async ({ context, page }) => {
    const extensionStorage = new Map<string, unknown>();
    const unexpectedRequests: string[] = [];

    await context.exposeBinding("__e2eChromeGet", (_source, key?: string | null) => {
      if (!key) return Object.fromEntries(extensionStorage.entries());
      return extensionStorage.has(key) ? { [key]: extensionStorage.get(key) } : {};
    });
    await context.exposeBinding("__e2eChromeSet", (_source, items: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(items)) extensionStorage.set(k, v);
    });
    await context.exposeBinding("__e2eChromeRemove", (_source, keys: string | string[]) => {
      for (const k of Array.isArray(keys) ? keys : [keys]) extensionStorage.delete(k);
    });

    await context.addInitScript(() => {
      const w = window as unknown as {
        __e2eChromeGet: (key?: string | null) => Promise<Record<string, unknown>>;
        __e2eChromeSet: (items: Record<string, unknown>) => Promise<void>;
        __e2eChromeRemove: (keys: string | string[]) => Promise<void>;
        chrome: unknown;
      };
      w.chrome = {
        storage: {
          local: {
            get: (key?: string | null) => w.__e2eChromeGet(key ?? null),
            set: (items: Record<string, unknown>) => w.__e2eChromeSet(items),
            remove: (keys: string | string[]) => w.__e2eChromeRemove(keys),
          },
        },
      };
    });

    await context.route("**/*", async (route) => {
      const url = route.request().url();
      if (url.startsWith("https://secure.chase.com/web/auth/dashboard")) {
        await route.fulfill({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: SYNTHETIC_CHASE_HTML,
        });
        return;
      }
      if (url.startsWith("https://www.perks-reminder.com/integrations/chase-sync")) {
        await route.fulfill({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: "<!doctype html><html><head><meta charset='utf-8'><title>Chase Sync Handoff</title></head><body><h1>Chase Handoff</h1></body></html>",
        });
        return;
      }
      unexpectedRequests.push(url);
      await route.abort();
    });

    const contentScript = await readFile(CHROME_CONTENT_BUNDLE, "utf8");

    await page.goto(SYNTHETIC_CHASE_BENEFITS_URL);
    await page.addScriptTag({ content: contentScript });

    const host = page.locator("#perks-reminder-chase-reader");
    await expect(host).toHaveAttribute("data-reader-version", "2.0.0");
    await expect(host.getByRole("heading", { name: "Chase benefits" })).toBeVisible();
    await expect(host.getByRole("heading", { name: "$300 Annual Travel Credit" })).toBeVisible();
    await expect(host.getByRole("heading", { name: "$500 The Edit by Chase Travel Credit" })).toBeVisible();
    await expect(host.getByRole("heading", { name: /10% back at Shake Shack/ })).toBeVisible();
    await expect(host.getByRole("heading", { name: "5% Cash Back Quarterly Bonus Categories" })).toBeVisible();
    await expect(host.getByText(/\$37\.50 of \$75/)).toBeVisible();

    const syncButton = host.getByRole("button", { name: "Sync to Perks Reminder" });
    await expect(syncButton).toBeEnabled();
    const popupPromise = context.waitForEvent("page");
    await syncButton.click();
    const handoffPage = await popupPromise;
    await handoffPage.waitForURL(/^https:\/\/www\.perks-reminder\.com\/integrations\/chase-sync\?transfer=/);

    const handoffUrl = new URL(handoffPage.url());
    expect(handoffUrl.origin).toBe("https://www.perks-reminder.com");
    expect(handoffUrl.pathname).toBe("/integrations/chase-sync");
    const transferId = handoffUrl.searchParams.get("transfer")!;
    expect(transferId).toMatch(/^[a-f0-9]{32}$/);
    expect(extensionStorage.has("perksReminder.chaseBenefitReader.syncMailbox.v1")).toBe(true);

    // Inject the extension content script on the opened Chase sync handoff tab and verify mailbox bridge + consumption
    await handoffPage.addScriptTag({ content: contentScript });

    const payloadResult = await handoffPage.evaluate(async (expectedTransferId) => {
      return await new Promise<{
        envelopeVersion: string;
        cardCount: number;
        rowCount: number;
        exclusions: Array<{ reason: string; count: number }>;
      }>((resolvePromise, rejectPromise) => {
        const timeout = window.setTimeout(() => rejectPromise(new Error("Timed out waiting for Chase handoff payload")), 5_000);
        window.addEventListener("message", (event) => {
          const data = event.data as {
            type?: string;
            transferId?: string;
            nonce?: string;
            envelope?: {
              envelopeVersion: string;
              cards: Array<{ rows: unknown[] }>;
              exclusions: Array<{ reason: string; count: number }>;
            };
          };
          if (data?.type !== "perks-reminder:chase-sync-payload" || data.transferId !== expectedTransferId || !data.envelope) {
            return;
          }
          window.clearTimeout(timeout);
          window.postMessage(
            {
              type: "perks-reminder:chase-sync-accepted",
              transferId: expectedTransferId,
              nonce: data.nonce,
            },
            window.location.origin,
          );
          resolvePromise({
            envelopeVersion: data.envelope.envelopeVersion,
            cardCount: data.envelope.cards.length,
            rowCount: data.envelope.cards.reduce((sum, c) => sum + c.rows.length, 0),
            exclusions: data.envelope.exclusions,
          });
        });
        window.postMessage(
          { type: "perks-reminder:chase-sync-ready", transferId: expectedTransferId },
          window.location.origin,
        );
      });
    }, transferId);

    expect(payloadResult).toEqual({
      envelopeVersion: "chase-sync-envelope/1",
      cardCount: 2,
      rowCount: 3,
      exclusions: [{ reason: "local_offer_only", count: 1 }],
    });

    await expect.poll(() => extensionStorage.has("perksReminder.chaseBenefitReader.syncMailbox.v1")).toBe(false);
    expect(unexpectedRequests).toEqual([]);
  });

  test("does not mount the Chase reader panel on Chase login/authentication pages", async ({ context, page }) => {
    await context.addInitScript(() => {
      (window as unknown as { chrome: unknown }).chrome = {
        storage: {
          local: {
            get: async () => ({}),
            set: async () => undefined,
            remove: async () => undefined,
          },
        },
      };
    });
    await context.route("**/*", async (route) => {
      if (route.request().url().startsWith(SYNTHETIC_CHASE_LOGIN_URL)) {
        await route.fulfill({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: "<!doctype html><html><body><h1>Sign in to Chase</h1></body></html>",
        });
        return;
      }
      await route.abort();
    });

    const contentScript = await readFile(CHROME_CONTENT_BUNDLE, "utf8");
    await page.goto(SYNTHETIC_CHASE_LOGIN_URL);
    await page.addScriptTag({ content: contentScript });
    await expect(page.locator("#perks-reminder-chase-reader")).toHaveCount(0);
  });
});
