/** @jest-environment-options {"url":"https://www.perks-reminder.com/integrations/chase-sync"} */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { fireEvent, render, screen } from "@testing-library/react";
import {
  digestChaseSyncEnvelope,
  parseChaseSyncEnvelope,
} from "@/lib/chase-benefit-reader/sync-contract";
import { AmexSyncHandoffClient } from "@/app/integrations/amex-sync/AmexSyncHandoffClient";

const transferId = "b".repeat(32);
const nonce = "c".repeat(32);
const scanTime = new Date(Date.now() - 60_000).toISOString();

const envelope = parseChaseSyncEnvelope({
  envelopeVersion: "chase-sync-envelope/1",
  observationContractVersion: "chase-benefits/1",
  scanId: "22222222-2222-4222-8222-222222222222",
  scanFinishedAt: scanTime,
  cards: [{
    sourceLocalCardId: "11111111-1111-4111-8111-111111111111",
    providerProductName: "Chase Sapphire Reserve",
    productKey: "chase-sapphire-reserve",
    endingDigits: "4821",
    observedAt: scanTime,
    parserVersion: "chase-reader-us/2.0.0",
    rows: [{
      providerTitle: "$500 Credit for Stays with The Edit",
      providerCategory: "usage",
      sourceCreditKey: "chase-sapphire-reserve:the-edit",
      creditFamilyKey: "chase-sapphire-reserve:the-edit",
      sourcePeriod: {
        kind: "calendar_date_range",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        timeZone: "UTC",
      },
      enrollmentState: "not_required",
      completionState: "incomplete",
      earnedOrUsed: { value: "300", unit: "USD", currency: "USD" },
      targetOrLimit: { value: "500", unit: "USD", currency: "USD" },
    }],
  }],
  exclusions: [{ reason: "local_offer_only", count: 3 }],
});

const splitGroupId = "d".repeat(64);
const splitRows = [
  {
    sourceRowIdentity: "1".repeat(64),
    atomicGroupIdentity: splitGroupId,
    sourceLocalCardId: envelope.cards[0].sourceLocalCardId,
    productKey: "chase-sapphire-reserve",
    creditFamilyKey: "chase-sapphire-reserve:the-edit",
    disposition: "proposed",
    reason: "proposed_update",
    destinationCardId: "card-csr-1",
    before: { usedAmount: 0, isCompleted: false, completedAt: null, isNotUsable: false },
    after: { usedAmount: 250, isCompleted: true, completedAt: scanTime, isNotUsable: false },
    changes: { amountDecrease: false, amountIncrease: true, completionSet: true, completionCleared: false },
  },
  {
    sourceRowIdentity: "2".repeat(64),
    atomicGroupIdentity: splitGroupId,
    sourceLocalCardId: envelope.cards[0].sourceLocalCardId,
    productKey: "chase-sapphire-reserve",
    creditFamilyKey: "chase-sapphire-reserve:the-edit",
    disposition: "proposed",
    reason: "proposed_update",
    destinationCardId: "card-csr-1",
    before: { usedAmount: 0, isCompleted: false, completedAt: null, isNotUsable: false },
    after: { usedAmount: 50, isCompleted: false, completedAt: null, isNotUsable: false },
    changes: { amountDecrease: false, amountIncrease: true, completionSet: false, completionCleared: false },
  },
];

function response(value: unknown, ok = true, status = 200) {
  return Promise.resolve({ ok, status, json: async () => value } as Response);
}

async function deliverPayload(payloadEnvelope = envelope) {
  const digest = await digestChaseSyncEnvelope(payloadEnvelope);
  window.dispatchEvent(new MessageEvent("message", {
    origin: "https://www.perks-reminder.com",
    source: window,
    data: { type: "perks-reminder:chase-sync-payload", transferId, nonce, digest, envelope: payloadEnvelope },
  }));
}

describe("Chase sync handoff client", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.history.replaceState(null, "", `/integrations/chase-sync?transfer=${transferId}`);
    jest.spyOn(window, "postMessage").mockImplementation(() => undefined);
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("previews multi-occurrence Chase credits, acknowledges the Chase mailbox, and confirms updates", async () => {
    (global.fetch as jest.Mock)
      .mockReturnValueOnce(response({
        mode: "write",
        rows: splitRows,
        proposalToken: "chase-proposal-token".repeat(3),
        proposalExpiresAt: new Date(Date.now() + 300_000).toISOString(),
        cardSkips: [],
      }))
      .mockReturnValueOnce(response({
        attemptId: "chase-attempt-1",
        replayed: false,
        rows: splitRows.map((row) => ({ ...row, disposition: "updated" })),
        updatedCount: 2,
      }));

    const view = render(<AmexSyncHandoffClient transferId={transferId} initialMode="write" issuer="chase" />);
    expect(screen.getByRole("status")).toHaveTextContent("Waiting for the local Chase reader");

    await deliverPayload();
    expect(await screen.findByRole("heading", { name: "Chase Sapphire Reserve •••• 4821" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/integrations/chase-sync");
    expect(window.location.search).toBe("");
    expect(window.postMessage).toHaveBeenCalledWith({
      type: "perks-reminder:chase-sync-accepted",
      transferId,
      nonce,
    }, "https://www.perks-reminder.com");
    expect(global.fetch).toHaveBeenCalledWith("/api/integrations/chase-sync/preview", expect.objectContaining({ method: "POST" }));
    expect(screen.getByText("Chase Offers stay in your local browser reader")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Confirm 2 updates" }));
    await screen.findByText("Confirmation recorded");
    expect(global.fetch).toHaveBeenLastCalledWith("/api/integrations/chase-sync/confirm", expect.objectContaining({ method: "POST" }));
    view.unmount();
  });

  it("renders four-digit guidance for owned Chase cards missing ending digits", async () => {
    (global.fetch as jest.Mock).mockReturnValue(response({
      mode: "write",
      rows: [{
        ...splitRows[0],
        atomicGroupIdentity: "9".repeat(64),
        disposition: "skipped",
        reason: "destination_last_four_required",
        destinationCardId: null,
        before: null,
        after: null,
        changes: { amountDecrease: false, amountIncrease: false, completionSet: false, completionCleared: false },
      }],
      proposalToken: "chase-skip-proposal".repeat(3),
      proposalExpiresAt: new Date(Date.now() + 300_000).toISOString(),
      cardSkips: [{
        destinationCardId: "card-csr-1",
        reason: "destination_last_four_required",
        label: "Chase Sapphire Reserve",
        editHref: "/cards/card-csr-1/edit#lastFourDigits",
      }],
    }));

    const view = render(<AmexSyncHandoffClient transferId={transferId} initialMode="write" issuer="chase" />);
    await deliverPayload();
    const editLink = await screen.findByRole("link", { name: "Add four ending digits for Chase Sapphire Reserve" });
    expect(editLink).toHaveTextContent("Add four ending digits");
    expect(editLink).toHaveAttribute("href", "/cards/card-csr-1/edit#lastFourDigits");
    view.unmount();
  });
});
