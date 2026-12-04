# Perks Reminder — AMEX & Chase Benefit Reader 2.0.0

## Chrome Web Store short description

Track your Amex and Chase card benefits and offers. See what’s remaining, what’s used, and sync to Perks Reminder.

## Long description

See your American Express and Chase card benefits and offers in a private, local-only reader panel right inside your signed-in browser session.

- Inspect American Express benefit trackers across personal and business Amex cards.
- Inspect Chase recurring statement credits (Sapphire Reserve, Sapphire Preferred, Sapphire Reserve for Business, Ritz-Carlton, Freedom 5% quarterly categories, Ink, United, and Southwest) plus Chase Offers.
- Search by benefit, offer, card name, or ending digits. Switch between Remaining and Used.
- See which recurring credits are eligible for sync and why local-only offers or unmapped items stay in your browser.
- Choose Sync to Perks Reminder to preview matched benefits in a separate tab before confirming any update.
- Keep saved history for canceled cards.

Version 2.0.0 adds Multi-Issuer support for Chase card benefits and Chase Offers alongside American Express while preserving 100% of existing Amex sync data and behavior.

The reader uses your existing signed-in Amex or Chase browser session. It never asks for or stores bank passwords, MFA codes, cookies, full card numbers, or session tokens, and it does not enroll offers or modify your bank account. Transfer to Perks Reminder happens only when you explicitly choose Sync to Perks Reminder. Use one edition at a time on Amex: Chrome extension or Tampermonkey userscript.

Perks Reminder is independent and is not affiliated with or endorsed by American Express or JPMorgan Chase & Co.

Privacy: https://www.perks-reminder.com/privacy
Support: https://github.com/lifan-builds/perks-reminder/issues

## Single-purpose statement

View American Express and Chase card benefit and offer usage in your browser and optionally send normalized observations to Perks Reminder for review.

## Permission justification

- storage: saves normalized benefit observations, local card fingerprints, and the temporary sync handoff on this device.
- global.americanexpress.com: displays the Amex benefits panel and reads account, tracker, and catalog data through the existing signed-in session.
- *.chase.com: displays the Chase benefits & offers panel and reads visible card benefit trackers, Chase Offers, and same-origin session state on authenticated Chase pages.
- www.perks-reminder.com/integrations/amex-sync and www.perks-reminder.com/integrations/chase-sync: deliver the one-time local handoff only after the user chooses Sync to Perks Reminder.

No tabs, activeTab, scripting, background worker, analytics, or remote executable code is used.

## Data-use answers

- Handles card product names, 4- or 5-digit card endings, benefit/offer titles, amounts, usage, enrollment status, periods, and a local card fingerprint for app functionality.
- Uses the existing browser session without reading passwords or cookies. Raw provider responses, full card numbers, and account tokens are never saved or included in the handoff.
- Stores observations locally in `chrome.storage.local`. An explicit sync transfers normalized recurring-credit observations to Perks Reminder for preview and confirmation.
- No sale, advertising use, or unrelated sharing of reader observations.

## Release notes

2.0.0 — Multi-Issuer support: added read-only Chase card benefit & Chase Offer reader alongside American Express, with local drawer preview and user-confirmed `/integrations/chase-sync` handoff. Existing Amex sync behavior and saved reader data are preserved unchanged.
