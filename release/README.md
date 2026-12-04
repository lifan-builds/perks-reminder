# Perks Reminder AMEX & Chase reader release

Chrome Extension version 2.0.0 expands the Perks Reminder browser reader from AMEX-only (1.5.0) to Multi-Issuer (American Express + Chase). On Chase (`*.chase.com`), the reader inspects authenticated card benefit trackers (Sapphire Reserve, Sapphire Preferred, Sapphire Reserve for Business, Ritz-Carlton, Freedom 5% quarterly categories, Ink, United, and Southwest) and Chase Offers locally with zero bank credential storage, showing a local review drawer before optional user-confirmed sync to Perks Reminder (`/integrations/chase-sync`).

All existing American Express reader and `/integrations/amex-sync` handoff behavior is preserved 100%, and the Greasy Fork AMEX userscript remains published alongside the unpacked Chrome extension and upload-ready Chrome ZIP (`perks-reminder-amex-reader-chrome-2.0.0.zip`). Enable one edition at a time.

Build with `npm run build:amex-reader-extension` and verify with `npm run check:amex-reader-extension`. Building does not publish artifacts externally.
