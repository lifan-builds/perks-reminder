// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import type { Implementation } from '@modelcontextprotocol/sdk/types.js';

export const PERKS_REMINDER_LICENSE = 'AGPL-3.0-only';

export const PERKS_REMINDER_ATTRIBUTION =
  'Based on Perks Reminder by lifan-builds (https://github.com/lifan-builds/perks-reminder)';

export const PERKS_REMINDER_VERSION = '0.5.14';

/**
 * Canonical MCP serverInfo including Section 7 attribution per ATTRIBUTION.md.
 */
export const PERKS_REMINDER_SERVER_INFO: Implementation = {
  name: 'perks-reminder',
  title: 'Perks Reminder',
  version: PERKS_REMINDER_VERSION,
  description: `Credit card perks, statement credits, and annual-fee ROI ledger. ${PERKS_REMINDER_ATTRIBUTION}`,
  websiteUrl: 'https://www.perks-reminder.com',
};
