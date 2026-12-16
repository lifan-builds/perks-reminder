#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { fileURLToPath } from 'node:url';
import { runCli } from './cli-runner.js';

runCli(process.argv.slice(2), { packageRoot: fileURLToPath(new URL('..', import.meta.url)) })
  .then((code) => {
    if (code !== 0) {
      process.exitCode = code;
    }
  })
  .catch((error: unknown) => {
    process.stderr.write(
      `Fatal error: ${error instanceof Error ? error.message : String(error)}\n`
    );
    process.exitCode = 1;
  });
