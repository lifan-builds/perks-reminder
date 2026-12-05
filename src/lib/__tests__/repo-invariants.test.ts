// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import path from 'node:path';

const REPO_ROOT = path.resolve(__dirname, '../../..');

describe('repository deployment and workflow invariants', () => {
  it('never runs prisma migrations or destructive resets during Render Docker deploy', () => {
    const dockerfile = fs.readFileSync(path.join(REPO_ROOT, 'Dockerfile'), 'utf8');
    const renderYaml = fs.readFileSync(path.join(REPO_ROOT, 'render.yaml'), 'utf8');
    for (const content of [dockerfile, renderYaml]) {
      expect(content).not.toMatch(/prisma\s+migrate\s+(deploy|reset)/);
      expect(content).not.toContain('--force-reset');
    }
  });

  it('keeps daily cron workflow waking /landing with CRON_SECRET auth', () => {
    const cronYml = fs.readFileSync(
      path.join(REPO_ROOT, '.github/workflows/daily-crons.yml'),
      'utf8',
    );
    expect(cronYml).toContain('/landing');
    expect(cronYml).toContain('CRON_SECRET');
    expect(cronYml).toContain('/api/cron/check-benefits');
    expect(cronYml).toContain('/api/cron/send-notifications');
  });

  it('keeps health check script free of /api/cron/ routes', () => {
    const healthScript = fs.readFileSync(path.join(REPO_ROOT, 'scripts/check-health.mjs'), 'utf8');
    const checksBlock = healthScript.match(/const CHECKS = \[[\s\S]*?\];/)?.[0] ?? '';
    expect(checksBlock).toContain('/api/monitoring/health');
    expect(checksBlock).not.toContain('/api/cron/');
  });

  it('preserves lifan-builds agent notice in AGENTS.md', () => {
    const agentsMd = fs.readFileSync(path.join(REPO_ROOT, 'AGENTS.md'), 'utf8');
    expect(agentsMd.startsWith('<!-- lifan-builds:agent-notice -->')).toBe(true);
    expect(agentsMd).toContain('<!-- /lifan-builds:agent-notice -->');
  });
});
