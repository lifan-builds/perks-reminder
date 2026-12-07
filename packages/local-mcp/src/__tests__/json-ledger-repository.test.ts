/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  addCards,
  BenefitTrackingMode,
  exportLedgerV2,
  getDefaultCatalogIndex,
  getWalletSummary,
  importLedgerV2,
  manageCustomBenefit,
  PerksErrorCode,
  reconcileStatementLines,
  setBenefitUsage,
  setTrackingMode,
  undoOrListAuditEntries,
  updateCard,
} from '@perks-reminder/core';
import {
  clearConfiguredLedgerPath,
  expandUserPath,
  resolveLedgerPath,
  setConfiguredLedgerPath,
} from '../storage/config.js';
import { JsonLedgerRepository } from '../storage/json-ledger-repository.js';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const LOCAL_MCP_DIR = path.join(REPO_ROOT, 'packages/local-mcp');

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('Ledger path config & precedence', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir('perks-config-');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('enforces strict precedence: --ledger > PERKS_LEDGER_PATH > PERKS_REMINDER_LEDGER > config.json > default', () => {
    const homeDir = path.join(tmpDir, 'home');
    const configPath = path.join(homeDir, '.perks-reminder', 'config.json');

    // 1. Default when nothing is configured
    const def = resolveLedgerPath({ homeDir, configPath, env: {} });
    expect(def.source).toBe('default');
    expect(def.ledgerPath).toBe(path.join(homeDir, '.perks-reminder', 'ledger.json'));

    // 2. Persistent config.json overrides default (and expands ~)
    setConfiguredLedgerPath('~/custom/config-ledger.json', { homeDir, configPath });
    const fromConfig = resolveLedgerPath({ homeDir, configPath, env: {} });
    expect(fromConfig.source).toBe('config');
    expect(fromConfig.ledgerPath).toBe(path.join(homeDir, 'custom', 'config-ledger.json'));

    // 3. PERKS_REMINDER_LEDGER overrides config.json
    const fromSkillEnv = resolveLedgerPath({
      homeDir,
      configPath,
      env: { PERKS_REMINDER_LEDGER: '~/skill-env/ledger.json' },
    });
    expect(fromSkillEnv.source).toBe('env:PERKS_REMINDER_LEDGER');
    expect(fromSkillEnv.ledgerPath).toBe(path.join(homeDir, 'skill-env', 'ledger.json'));

    // 4. PERKS_LEDGER_PATH overrides PERKS_REMINDER_LEDGER & config.json
    const fromPrimaryEnv = resolveLedgerPath({
      homeDir,
      configPath,
      env: {
        PERKS_LEDGER_PATH: '~/primary-env/ledger.json',
        PERKS_REMINDER_LEDGER: '~/skill-env/ledger.json',
      },
    });
    expect(fromPrimaryEnv.source).toBe('env:PERKS_LEDGER_PATH');
    expect(fromPrimaryEnv.ledgerPath).toBe(path.join(homeDir, 'primary-env', 'ledger.json'));

    // 5. Explicit --ledger overrides everything
    const fromCli = resolveLedgerPath({
      cliLedgerPath: '~/cli-override/ledger.json',
      homeDir,
      configPath,
      env: {
        PERKS_LEDGER_PATH: '~/primary-env/ledger.json',
        PERKS_REMINDER_LEDGER: '~/skill-env/ledger.json',
      },
    });
    expect(fromCli.source).toBe('cli');
    expect(fromCli.ledgerPath).toBe(path.join(homeDir, 'cli-override', 'ledger.json'));

    // 6. Clearing config falls back to default
    const cleared = clearConfiguredLedgerPath({ homeDir, configPath });
    expect(cleared.cleared).toBe(true);
    const afterClear = resolveLedgerPath({ homeDir, configPath, env: {} });
    expect(afterClear.source).toBe('default');
    expect(expandUserPath('~', { homeDir })).toBe(homeDir);
  });
});

describe('JsonLedgerRepository persistence, atomic writes, and CAS enforcement', () => {
  const catalog = getDefaultCatalogIndex();
  const fixedNow = new Date('2026-12-05T12:00:00.000Z');
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir('perks-ledger-');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('auto-initializes nested directory & clean v2.0 document and leaves no temp files', async () => {
    const ledgerPath = path.join(tmpDir, 'nested', 'dir', 'ledger.json');
    const repo = new JsonLedgerRepository({ ledgerPath, catalog, now: () => fixedNow });

    expect(fs.existsSync(ledgerPath)).toBe(false);
    const rev = await repo.getRevision();
    expect(rev).toBe(0);
    expect(fs.existsSync(ledgerPath)).toBe(true);

    const diskJson = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    expect(diskJson.schemaVersion).toBe('2.0');
    expect(diskJson.revision).toBe(0);
    expect(diskJson.cards).toEqual([]);

    const filesInDir = fs.readdirSync(path.dirname(ledgerPath));
    expect(filesInDir).toEqual(['ledger.json']);
  });

  it('persists full LedgerRepository workflow across reloads, idempotency, tracking, reconcile, custom benefits, undo, and export/import', async () => {
    const ledgerPath = path.join(tmpDir, 'wallet.json');
    const repo1 = new JsonLedgerRepository({ ledgerPath, catalog, now: () => fixedNow });

    const added = await addCards(repo1, catalog, {
      cards: [
        {
          cardCatalogKey: 'card:american-express-platinum-card',
          openedDate: '2024-01-10',
          lastFourDigits: '1008',
          playerLabel: 'P1',
          nickname: 'Primary Plat',
        },
      ],
      now: fixedNow,
    });
    expect(added.cards).toHaveLength(1);
    const cardId = added.cards[0].id;

    // Reload from a brand-new repository instance
    const repo2 = new JsonLedgerRepository({ ledgerPath, catalog, now: () => fixedNow });
    const summary = await getWalletSummary(repo2, catalog, { now: fixedNow });
    expect(summary.isEmpty).toBe(false);
    expect(summary.cards[0].id).toBe(cardId);
    expect(summary.cards[0].nickname).toBe('Primary Plat');

    // Update card + set benefit usage + idempotencyKey replay
    await updateCard(repo2, catalog, {
      cardId,
      appendEvent: {
        eventType: 'NOTE',
        eventDate: '2026-12-01',
        description: 'Verified fee due date',
      },
      now: fixedNow,
    });

    const usage1 = await setBenefitUsage(repo2, catalog, {
      cardId,
      benefitQuery: 'Lululemon',
      usedAmount: 75,
      idempotencyKey: 'lulu-dec-2026',
      now: fixedNow,
    });
    expect(usage1.replayed).toBe(false);
    expect(usage1.benefitStatus.isCompleted).toBe(true);

    const usageReplay = await setBenefitUsage(repo2, catalog, {
      cardId,
      benefitQuery: 'Lululemon',
      usedAmount: 75,
      idempotencyKey: 'lulu-dec-2026',
      now: fixedNow,
    });
    expect(usageReplay.replayed).toBe(true);
    expect(usageReplay.auditId).toBe(usage1.auditId);

    // Tracking mode AUTO_CLAIM + revert back to TRACK
    const autoRes = await setTrackingMode(repo2, catalog, {
      cardId,
      benefitQuery: 'Walmart',
      mode: BenefitTrackingMode.AUTO_CLAIM,
      now: fixedNow,
    });
    expect(autoRes.updatedOpenStatus?.claimSource).toBe('AUTO');

    const trackRes = await setTrackingMode(repo2, catalog, {
      cardId,
      benefitQuery: 'Walmart',
      mode: BenefitTrackingMode.TRACK,
      now: fixedNow,
    });
    expect(trackRes.updatedOpenStatus?.usedAmount).toBe(0);

    // Custom benefit create + delete
    const custom = await manageCustomBenefit(repo2, catalog, {
      action: 'create',
      creditCardId: cardId,
      description: 'Retention Bonus Credit',
      category: 'Other',
      maxAmount: 100,
      frequency: 'ONE_TIME',
      startDate: '2026-12-01',
      now: fixedNow,
    });
    expect('benefit' in custom).toBe(true);
    if ('benefit' in custom) {
      const deletedCustom = await manageCustomBenefit(repo2, catalog, {
        action: 'delete',
        benefitId: custom.benefit.id,
        now: fixedNow,
      });
      expect('deletedBenefitId' in deletedCustom).toBe(true);
    }

    // Reconcile statement lines + undo
    const reconciled = await reconcileStatementLines(repo2, catalog, {
      lines: [
        { postedDate: '2026-12-03', description: 'AMEX RESY CREDIT', amount: 100, cardDigitsHint: '1008' },
      ],
      now: fixedNow,
    });
    expect(reconciled.applied).toHaveLength(1);
    expect(reconciled.auditId).toBeTruthy();

    const undone = await undoOrListAuditEntries(repo2, { auditId: reconciled.auditId });
    expect('undoneAuditId' in undone && undone.alreadyUndone).toBe(false);

    // Export and import into a clean second file
    const exported = await exportLedgerV2(repo2);
    const secondLedgerPath = path.join(tmpDir, 'copy.json');
    const repoCopy = new JsonLedgerRepository({ ledgerPath: secondLedgerPath, catalog, now: () => fixedNow });
    const imported = await importLedgerV2(repoCopy, exported, 'replace');
    expect(imported.counts.cards).toBe(1);

    const copySummary = await getWalletSummary(repoCopy, catalog, { status: 'all', now: fixedNow });
    expect(copySummary.totals.claimedUsd).toBe(75);

    // Confirm no stray .tmp files were left behind
    const remaining = fs.readdirSync(tmpDir);
    expect(remaining.filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });

  it('enforces CAS CONFLICT_REVISION when an external write advances disk revision (explicit expectedRevision)', async () => {
    const ledgerPath = path.join(tmpDir, 'cas-explicit.json');
    const repoA = new JsonLedgerRepository({ ledgerPath, catalog, now: () => fixedNow });
    const repoB = new JsonLedgerRepository({ ledgerPath, catalog, now: () => fixedNow });

    await addCards(repoA, catalog, { shorthand: 'plat', now: fixedNow });
    const staleRev = await repoA.getRevision();

    // External writer B advances revision on disk
    await setBenefitUsage(repoB, catalog, {
      cardQuery: 'plat',
      benefitQuery: 'Resy',
      usedAmount: 100,
      now: fixedNow,
    });
    const freshRev = await repoB.getRevision();
    expect(freshRev).toBe(staleRev + 1);

    // Writer A attempts write with stale expectedRevision -> reloads disk and rejects with CONFLICT_REVISION
    await expect(
      setBenefitUsage(repoA, catalog, {
        cardQuery: 'plat',
        benefitQuery: 'Lululemon',
        usedAmount: 75,
        expectedRevision: staleRev,
        now: fixedNow,
      })
    ).rejects.toMatchObject({
      code: PerksErrorCode.CONFLICT_REVISION,
      expectedRevision: staleRev,
      actualRevision: freshRev,
    });

    // External writer B's $100 Resy claim remains intact on disk
    const afterSummary = await getWalletSummary(repoB, catalog, { status: 'all', now: fixedNow });
    expect(afterSummary.totals.claimedUsd).toBe(100);
  });

  it('enforces reload-before-write CAS CONFLICT_REVISION if an external process writes mid-transaction before rename', async () => {
    const ledgerPath = path.join(tmpDir, 'cas-inflight.json');
    const externalRepo = new JsonLedgerRepository({ ledgerPath, catalog, now: () => fixedNow });
    const added = await addCards(externalRepo, catalog, { shorthand: 'plat', now: fixedNow });
    const cardId = added.cards[0].id;
    const revBeforeRace = await externalRepo.getRevision();

    // Simulate an external write landing AFTER repoA loaded diskDoc and BEFORE atomic rename
    let injectedExternalWrite = false;
    const repoA = new JsonLedgerRepository({
      ledgerPath,
      catalog,
      now: () => {
        if (!injectedExternalWrite) {
          injectedExternalWrite = true;
          const doc = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
          doc.revision += 1;
          doc.cards[0].nickname = 'External Writer Won';
          fs.writeFileSync(ledgerPath, JSON.stringify(doc, null, 2), 'utf8');
        }
        return fixedNow;
      },
    });

    await expect(
      repoA.updateCard(cardId, { nickname: 'Stale Writer Lost' }, { actor: 'agent', toolName: 'update_card' })
    ).rejects.toMatchObject({
      code: PerksErrorCode.CONFLICT_REVISION,
      expectedRevision: revBeforeRace,
      actualRevision: revBeforeRace + 1,
    });

    // Verify external write was NOT clobbered
    const finalDoc = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    expect(finalDoc.revision).toBe(revBeforeRace + 1);
    expect(finalDoc.cards[0].nickname).toBe('External Writer Won');
  });

  it('rejects corrupted JSON on disk with VALIDATION_ERROR without overwriting the file', async () => {
    const ledgerPath = path.join(tmpDir, 'corrupt.json');
    fs.writeFileSync(ledgerPath, '{not valid json', 'utf8');

    const repo = new JsonLedgerRepository({ ledgerPath, catalog, now: () => fixedNow });
    await expect(repo.getRevision()).rejects.toMatchObject({
      code: PerksErrorCode.VALIDATION_ERROR,
    });
    expect(fs.readFileSync(ledgerPath, 'utf8')).toBe('{not valid json');
  });
});

describe('packages/local-mcp AGPL-3.0-only & MIT skill packaging invariants', () => {
  it('ships AGPL-3.0-only LICENSE, ATTRIBUTION.md, and TRADEMARKS.md with zero native addons and MIT skill license', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(LOCAL_MCP_DIR, 'package.json'), 'utf8'));
    expect(pkg.name).toBe('perks-reminder');
    expect(pkg.license).toBe('AGPL-3.0-only');
    expect(pkg.bin['perks-reminder']).toBe('dist/cli.js');
    expect(Object.keys(pkg.dependencies).sort()).toEqual([
      '@modelcontextprotocol/sdk',
      'zod',
    ]);

    expect(fs.readFileSync(path.join(LOCAL_MCP_DIR, 'LICENSE'), 'utf8')).toBe(
      fs.readFileSync(path.join(REPO_ROOT, 'LICENSE'), 'utf8')
    );
    expect(fs.readFileSync(path.join(LOCAL_MCP_DIR, 'ATTRIBUTION.md'), 'utf8')).toBe(
      fs.readFileSync(path.join(REPO_ROOT, 'ATTRIBUTION.md'), 'utf8')
    );
    expect(fs.readFileSync(path.join(LOCAL_MCP_DIR, 'TRADEMARKS.md'), 'utf8')).toBe(
      fs.readFileSync(path.join(REPO_ROOT, 'TRADEMARKS.md'), 'utf8')
    );
    expect(fs.readFileSync(path.join(REPO_ROOT, 'skills/perks-reminder/LICENSE'), 'utf8')).toContain(
      'MIT License'
    );
  });
});
