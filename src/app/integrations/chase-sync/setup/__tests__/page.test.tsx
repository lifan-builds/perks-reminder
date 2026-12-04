// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { render, screen } from "@testing-library/react";
import {
  AMEX_READER_SETUP_PATH,
  AMEX_READER_SUPPORT_URL,
  CHASE_READER_SETUP_PATH,
} from "@/lib/amex-benefit-reader/public-links";
import { AMEX_CHROME_WEB_STORE_URL } from "@/lib/amex-reader-suggestion";
import ChaseReaderSetupPage, { metadata } from "../page";

describe("public Chase & Amex reader setup page", () => {
  it("explains Chrome Extension v2.0 setup, four-digit Chase matching, and local-only offer privacy", () => {
    render(<ChaseReaderSetupPage />);

    expect(
      screen.getByRole("heading", {
        name: "Set up the Perks Reminder Chase & Amex benefit reader",
        level: 1,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Chrome Extension v2.0")).toBeInTheDocument();
    expect(screen.getByText(/exact four ending digits/i)).toBeInTheDocument();
    expect(screen.getByText(/Recurring credits sync; Chase Offers stay local/i)).toBeInTheDocument();

    const installLink = screen.getByRole("link", { name: /Add to Chrome/i });
    expect(installLink).toHaveAttribute("href", AMEX_CHROME_WEB_STORE_URL);
    expect(installLink).toHaveAttribute("target", "_blank");
    expect(installLink).toHaveAttribute("rel", "noopener noreferrer");

    expect(screen.getByRole("link", { name: /Amex & Greasy Fork setup/i })).toHaveAttribute(
      "href",
      AMEX_READER_SETUP_PATH,
    );
    expect(screen.getByRole("link", { name: "Read the privacy policy" })).toHaveAttribute("href", "/privacy");
    expect(screen.getByRole("link", { name: "reader support" })).toHaveAttribute("href", AMEX_READER_SUPPORT_URL);
  });

  it("publishes a canonical, indexable setup route", () => {
    expect(metadata).toMatchObject({
      title: "Set up the Chase & Amex benefit reader",
      alternates: { canonical: CHASE_READER_SETUP_PATH },
    });
  });
});
