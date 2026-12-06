// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Atomically writes UTF-8 text to `filePath` by creating a temporary file in
 * the exact same directory, flushing with `fsync`, and atomically replacing
 * the target via `renameSync`. Parent directories are created automatically.
 */
export function atomicWriteFileSync(filePath: string, content: string, mode = 0o600): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const base = path.basename(filePath);
  const suffix = `${process.pid}.${Date.now()}.${randomBytes(6).toString('hex')}`;
  const tmpPath = path.join(dir, `.${base}.${suffix}.tmp`);

  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpPath, 'w', mode);
    fs.writeFileSync(fd, content, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, filePath);
  } catch (error) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close failure during cleanup.
      }
    }
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Ignore unlink failure during cleanup.
    }
    throw error;
  }
}

/**
 * Atomically creates `filePath` ONLY if it does not already exist (`O_CREAT | O_EXCL`),
 * flushing with `fsync`. Returns `true` if created, or `false` if the file already existed.
 */
export function createFileExclusiveSync(filePath: string, content: string, mode = 0o600): boolean {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'wx', mode);
    fs.writeFileSync(fd, content, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    return true;
  } catch (error) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close failure during cleanup.
      }
    }
    if ((error as NodeJS.ErrnoException | undefined)?.code === 'EEXIST') {
      return false;
    }
    throw error;
  }
}
