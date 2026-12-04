// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  ChaseBenefitCollector,
  ChaseReadError,
  extractChaseDomObservations,
  isChaseAuthOrLoginRoute,
  isPrimaryChaseBenefitsOrOffersRoute,
  isSupportedChaseOrigin,
  parseChaseJsonPayload,
} from "../chase-collector";

const REF_DATE = new Date("2026-12-04T12:00:00.000Z");

describe("Chase benefit & offer collector", () => {
  it("validates supported HTTPS Chase origins and excludes login/auth routes", () => {
    expect(isSupportedChaseOrigin({ protocol: "https:", hostname: "secure.chase.com" })).toBe(true);
    expect(isSupportedChaseOrigin({ protocol: "https:", hostname: "secure05c.chase.com" })).toBe(true);
    expect(isSupportedChaseOrigin({ protocol: "https:", hostname: "ultimaterewardspoints.chase.com" })).toBe(true);
    expect(isSupportedChaseOrigin({ protocol: "http:", hostname: "secure.chase.com" })).toBe(false);
    expect(isSupportedChaseOrigin({ protocol: "https:", hostname: "evil-chase.com" })).toBe(false);

    expect(isChaseAuthOrLoginRoute({ pathname: "/web/auth/logon/logon/chaseOnline", hash: "" })).toBe(true);
    expect(isChaseAuthOrLoginRoute({ pathname: "/web/auth/dashboard", hash: "#/dashboard/cardBenefits" })).toBe(false);
    expect(isPrimaryChaseBenefitsOrOffersRoute({ pathname: "/web/auth/dashboard", hash: "#/dashboard/cardBenefits" })).toBe(true);
    expect(isPrimaryChaseBenefitsOrOffersRoute({ pathname: "/web/auth/dashboard", hash: "#/dashboard/chaseOffers" })).toBe(true);
  });

  it("extracts Sapphire Reserve, Sapphire Preferred, Ritz-Carlton, and Freedom 5% trackers plus Chase Offers from DOM", () => {
    const doc = document.implementation.createHTMLDocument("Chase Benefits");
    doc.body.innerHTML = `
      <section data-testid="card-benefits-section" data-card-name="Chase Sapphire Reserve" data-ending-digits="4821">
        <article data-testid="benefit-tracker-card">
          <h3>$300 Annual Travel Credit</h3>
          <p>$185.50 of $300.00 earned</p>
          <p>Valid Jan 1, 2026 - Dec 31, 2026</p>
        </article>
        <article data-testid="benefit-tracker-card">
          <h3>$500 Credit for Stays with The Edit</h3>
          <p>$250 of $500 used</p>
          <p>Valid through Dec 31, 2026</p>
        </article>
        <article data-testid="chase-offer-tile">
          <h4>10% back at Shake Shack</h4>
          <p>Up to $12.00 back · Added to card · Expires Dec 31, 2026</p>
        </article>
        <article data-testid="chase-offer-tile">
          <h4>15% back at Expired Merchant</h4>
          <p>Expired Nov 1, 2026</p>
        </article>
      </section>

      <section data-testid="card-benefits-section">
        <h2>Chase Sapphire Preferred (...9104)</h2>
        <article data-testid="benefit-tracker-card">
          <h3>$50 Annual Chase Travel Hotel Credit</h3>
          <p>$50 of $50 earned · Completed</p>
          <p>Jan 1, 2026 - Dec 31, 2026</p>
        </article>
      </section>

      <section data-testid="card-benefits-section" data-card-name="The Ritz-Carlton Credit Card" data-ending-digits="7712">
        <article data-testid="benefit-tracker-card">
          <h3>$300 Annual Travel Credit</h3>
          <p>$120 of $300 used</p>
          <p>2026-01-01 to 2026-12-31</p>
        </article>
      </section>

      <section data-testid="card-benefits-section" data-card-name="Chase Freedom Flex" data-ending-digits="3309">
        <article data-testid="benefit-tracker-card">
          <h3>5% Cash Back Quarterly Bonus Categories</h3>
          <p>$750 of $1,500 spent in Q4 2026</p>
          <p>Activated</p>
        </article>
      </section>
    `;

    const result = extractChaseDomObservations(doc, REF_DATE);
    expect(result.cards).toHaveLength(4);

    const csr = result.cards.find((c) => c.endingDigits === "4821")!;
    expect(csr.productName).toBe("Chase Sapphire Reserve");
    expect(csr.benefits).toHaveLength(3); // Expired offer is excluded
    const travel = csr.benefits.find((b) => b.title.includes("Travel Credit"))!;
    expect(travel.category).toEqual({ state: "observed", value: "usage" });
    expect(travel.earnedOrUsed).toEqual({ state: "observed", value: { value: "185.50", unit: "USD", currency: "USD" } });
    expect(travel.targetOrLimit).toEqual({ state: "observed", value: { value: "300.00", unit: "USD", currency: "USD" } });
    expect(travel.completionState).toEqual({ state: "observed", value: "incomplete" });

    const offer = csr.benefits.find((b) => b.title.includes("Shake Shack"))!;
    expect(offer.category).toEqual({ state: "observed", value: "offer" });
    expect(offer.enrollmentState).toEqual({ state: "observed", value: "enrolled" });

    const csp = result.cards.find((c) => c.endingDigits === "9104")!;
    expect(csp.benefits[0].completionState).toEqual({ state: "observed", value: "complete" });

    const freedom = result.cards.find((c) => c.endingDigits === "3309")!;
    expect(freedom.benefits).toHaveLength(1);
    // $750 of $1,500 quarterly spend normalized to 5% ($37.50 of $75.00 cashback)
    expect(freedom.benefits[0].earnedOrUsed).toEqual({
      state: "observed",
      value: { value: "37.50", unit: "USD", currency: "USD" },
    });
    expect(freedom.benefits[0].targetOrLimit).toEqual({
      state: "observed",
      value: { value: "75.00", unit: "USD", currency: "USD" },
    });
    expect(freedom.benefits[0].sourcePeriod).toEqual({
      state: "observed",
      value: { kind: "calendar_date_range", startDate: "2026-10-01", endDate: "2026-12-31", timeZone: "UTC" },
    });
  });

  it("parses embedded/same-origin JSON accounts, count-based trackers, skips AU cards, marks closed cards, and strips PANs", () => {
    const payload = {
      accounts: [
        {
          cardIdentifier: "acct-united-1",
          productName: "United Explorer Card",
          endingDigits: "•••• 6042",
          benefits: [
            {
              id: "club-pass",
              title: "2 of 2 United Club One-Time Passes",
              startDate: "2026-01-01",
              endDate: "2026-12-31",
            },
          ],
          offers: [
            {
              offerId: "off-1",
              merchantName: "Starbucks",
              headline: "10% cash back",
              status: "Available to add",
              maxAmount: 5,
              expirationDate: "2026-12-31",
            },
          ],
        },
        {
          cardIdentifier: "acct-au-ignored",
          productName: "Chase Sapphire Reserve",
          endingDigits: "5555",
          authorizedUser: true,
          benefits: [{ title: "$300 Annual Travel Credit", usedAmount: 100, maxAmount: 300 }],
        },
        {
          cardIdentifier: "acct-closed",
          productName: "Ink Business Premier Credit Card",
          endingDigits: "8810",
          closed: true,
        },
        {
          // Contains a 16-digit PAN-like number -> must be rejected
          cardIdentifier: "4147 2024 8888 1234",
          productName: "Card 4147 2024 8888 1234",
          endingDigits: "4147202488881234",
        },
      ],
    };

    const result = parseChaseJsonPayload(payload, REF_DATE);
    expect(result.cards).toHaveLength(2);

    const united = result.cards.find((c) => c.endingDigits === "6042")!;
    expect(united.canceled).toBeUndefined();
    const clubPass = united.benefits.find((b) => b.title.includes("United Club"))!;
    expect(clubPass.earnedOrUsed).toEqual({ state: "observed", value: { value: "2", unit: "count", currency: null } });
    expect(clubPass.targetOrLimit).toEqual({ state: "observed", value: { value: "2", unit: "count", currency: null } });
    expect(clubPass.completionState).toEqual({ state: "observed", value: "complete" });

    const starbucks = united.benefits.find((b) => b.title.includes("Starbucks"))!;
    expect(starbucks.category).toEqual({ state: "observed", value: "offer" });
    expect(starbucks.enrollmentState).toEqual({ state: "observed", value: "required" });

    const closed = result.cards.find((c) => c.endingDigits === "8810")!;
    expect(closed.canceled).toBe(true);
    expect(JSON.stringify(result)).not.toContain("4147");
  });

  it("rejects login routes and cross-origin redirects in ChaseBenefitCollector", async () => {
    const doc = document.implementation.createHTMLDocument("Login");
    const loginCollector = new ChaseBenefitCollector({
      root: doc,
      location: {
        origin: "https://secure.chase.com",
        protocol: "https:",
        hostname: "secure.chase.com",
        pathname: "/web/auth/logon/logon/chaseOnline",
        hash: "",
      },
    });
    await expect(loginCollector.collect(new AbortController().signal, REF_DATE)).rejects.toMatchObject({
      issueCode: "signed_out",
    } satisfies Partial<ChaseReadError>);

    const redirectCollector = new ChaseBenefitCollector({
      root: doc,
      location: {
        origin: "https://secure.chase.com",
        protocol: "https:",
        hostname: "secure.chase.com",
        pathname: "/web/auth/dashboard",
        hash: "#/dashboard/cardBenefits",
      },
      sameOriginEndpointPath: "/svc/rr/accounts/benefits",
      fetch: async () =>
        ({
          ok: true,
          status: 200,
          type: "basic",
          redirected: true,
          url: "https://evil.example/login",
          headers: new Headers({ "content-type": "application/json" }),
          json: async () => ({}),
        }) as unknown as Response,
    });
    await expect(redirectCollector.collect(new AbortController().signal, REF_DATE)).rejects.toMatchObject({
      issueCode: "redirect_rejected",
    } satisfies Partial<ChaseReadError>);
  });
});
