// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import path from 'node:path';
import { createFileExclusiveSync } from './storage/atomic-write.js';
import { getDefaultConfigDir } from './storage/config.js';

export const STAR_HINT_MARKER_FILENAME = '.star-hint-shown';
export const STAR_HINT_URL = 'https://github.com/lifan-builds/perks-reminder';
export const STAR_HINT_TEXT = `Enjoying Perks Reminder? Star it on GitHub: ${STAR_HINT_URL}\n`;

export interface StarHintOptions {
  cacheDir?: string;
  homeDir?: string;
  writeStderr: (text: string) => void;
}

const READ_ONLY_FS_CODES = new Set(['EACCES', 'EPERM', 'EROFS']);

/**
 * Shows the GitHub Star hint once per machine after a verified local success.
 * The exclusive marker makes concurrent CLI invocations safe and persistent.
 */
export function maybePrintFirstSuccessStarHint(options: StarHintOptions): boolean {
  const markerPath = path.join(
    options.cacheDir ?? getDefaultConfigDir(options.homeDir),
    STAR_HINT_MARKER_FILENAME
  );
  let created: boolean;
  try {
    created = createFileExclusiveSync(markerPath, `${STAR_HINT_URL}\n`);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code && READ_ONLY_FS_CODES.has(code)) {
      return false;
    }
    throw error;
  }
  if (!created) return false;
  options.writeStderr(STAR_HINT_TEXT);
  return true;
}
