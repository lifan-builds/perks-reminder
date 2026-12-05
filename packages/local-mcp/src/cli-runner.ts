// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 lifan-builds and contributors.

import fs from 'node:fs';
import path from 'node:path';
import {
  addCards,
  exportExpiringIcs,
  exportLedgerV2,
  importLedgerV2,
  isPerksCoreError,
  parseBulkCardInput,
  PERKS_REMINDER_ATTRIBUTION,
  PERKS_REMINDER_VERSION,
  PerksCoreError,
  PerksErrorCode,
  reconcileStatementLines,
  setBenefitUsage,
  undoOrListAuditEntries,
  getWalletSummary,
  type ImportLedgerMode,
  type StatementSourceFormat,
  type WalletStatusFilter,
} from '@perks-reminder/core';
import { loadCatalog, refreshCatalog } from './catalog/catalog-loader.js';
import { runStdioMcpServer } from './mcp-stdio.js';
import { extractTextFromPdfBuffer } from './pdf-text.js';
import { atomicWriteFileSync } from './storage/atomic-write.js';
import {
  clearConfiguredLedgerPath,
  expandUserPath,
  getDefaultLedgerPath,
  resolveLedgerPath,
  setConfiguredLedgerPath,
} from './storage/config.js';
import { JsonLedgerRepository } from './storage/json-ledger-repository.js';

export interface CliRuntimeOptions {
  env?: Record<string, string | undefined>;
  homeDir?: string;
  configPath?: string;
  cacheDir?: string;
  cwd?: string;
  now?: () => Date;
  fetchImpl?: typeof fetch;
  readStdinBuffer?: () => Promise<Buffer>;
  writeStdout?: (text: string) => void;
  writeStderr?: (text: string) => void;
}

const VALUE_FLAGS = new Set([
  '--ledger',
  '--expiring-days',
  '--expiring',
  '--player',
  '--card',
  '--status',
  '--opened',
  '--last4',
  '--last5',
  '--nickname',
  '--amount',
  '--idempotency-key',
  '--out',
  '--mode',
  '--days',
  '--horizon',
  '--url',
]);

const BOOLEAN_FLAGS = new Set([
  '--json',
  '--help',
  '-h',
  '--version',
  '-v',
  '--complete',
  '--unused',
  '--not-usable',
  '--preview',
  '--apply',
]);

interface ParsedArgs {
  positionals: string[];
  values: Map<string, string>;
  booleans: Set<string>;
  listLimitSpecified: boolean;
  listLimit?: string;
}

function parseArgv(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const values = new Map<string, string>();
  const booleans = new Set<string>();
  let listLimitSpecified = false;
  let listLimit: string | undefined;

  let stopFlags = false;
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (stopFlags) {
      positionals.push(token);
      continue;
    }
    if (token === '--') {
      stopFlags = true;
      continue;
    }
    if (token === '-' || !token.startsWith('-')) {
      positionals.push(token);
      continue;
    }

    const eqIndex = token.indexOf('=');
    const flag = eqIndex >= 0 ? token.slice(0, eqIndex) : token;
    const inlineValue = eqIndex >= 0 ? token.slice(eqIndex + 1) : undefined;

    if (flag === '--list') {
      listLimitSpecified = true;
      if (inlineValue !== undefined) {
        listLimit = inlineValue;
      } else {
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('-') && /^\d+$/.test(next)) {
          listLimit = next;
          i += 1;
        }
      }
      continue;
    }

    if (BOOLEAN_FLAGS.has(flag)) {
      if (inlineValue !== undefined) {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          `Flag ${flag} does not accept a value.`
        );
      }
      booleans.add(flag);
      continue;
    }

    if (VALUE_FLAGS.has(flag)) {
      const value = inlineValue !== undefined ? inlineValue : argv[i + 1];
      if (
        value === undefined ||
        (inlineValue === undefined &&
          (value.startsWith('--') || BOOLEAN_FLAGS.has(value) || VALUE_FLAGS.has(value)))
      ) {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          `Missing required value for ${flag}.`
        );
      }
      if (inlineValue === undefined) {
        i += 1;
      }
      values.set(flag, value);
      continue;
    }

    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Unknown option: ${flag}. Run "perks-reminder --help" for usage.`
    );
  }

  return {
    positionals,
    values,
    booleans,
    listLimitSpecified,
    listLimit,
  };
}

function parseNonNegativeInt(raw: string, flagName: string): number {
  if (!/^\d+$/.test(raw.trim())) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid ${flagName} "${raw}"; expected a non-negative integer.`
    );
  }
  const value = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid ${flagName} "${raw}"; expected a non-negative integer.`
    );
  }
  return value;
}

function parsePositiveInt(raw: string, flagName: string): number {
  const value = parseNonNegativeInt(raw, flagName);
  if (value < 1) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid ${flagName} "${raw}"; expected an integer >= 1.`
    );
  }
  return value;
}

function parseNonNegativeUsd(raw: string, flagName: string): number {
  const cleaned = raw.trim().replace(/^\$/, '');
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid ${flagName} "${raw}"; expected a non-negative USD amount.`
    );
  }
  return value;
}

async function readProcessStdinBuffer(): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function formatUsd(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  return `${sign}$${Number.isInteger(abs) ? abs : abs.toFixed(2)}`;
}

function formatHelpText(): string {
  return [
    `Perks Reminder Local CLI & stdio MCP server (v${PERKS_REMINDER_VERSION})`,
    PERKS_REMINDER_ATTRIBUTION,
    '',
    'Usage:',
    '  perks-reminder <command> [options]',
    '',
    'Commands:',
    '  mcp [--ledger <path>]                                  Start stdio MCP server (13 tools)',
    '  status [--expiring-days N|--expiring N] [--player P]   Show open perks, ROI, and expiring queue',
    '         [--card <id>] [--status open|completed|ignored|all] [--json]',
    '  add <shorthand...> [--player P] [--opened YYYY-MM-DD]  Add cards via shorthand (e.g. "plat x2, vx, csr")',
    '      [--last4 1234|12345] [--nickname N] [--json]',
    '  use <card> <benefit> [--amount N | --complete |        Record benefit cycle usage',
    '      --unused | --not-usable] [--card <id>] [--player P] [--last4 1234|12345] [--idempotency-key K] [--json]',
    '  use <benefitStatusId> [--amount N | --complete |       Update a specific benefit status by ID',
    '      --unused | --not-usable] [--idempotency-key K] [--json]',
    '  reconcile <file.csv|file.pdf|-> [--preview|--apply]    Match & record statement credits',
    '            [--player P] [--card <id>] [--idempotency-key K] [--json]',
    '  undo [<auditId> | --list [N]] [--json]                 Inspect recent mutations or revert an auditId',
    '  export [--out <file>]                                  Export lossless ledger.json v2.0',
    '  import <file|-> [--mode merge|replace] [--json]        Import ledger.json v2.0 (default: merge)',
    '  ics [--days N|--horizon N] [--player P] [--out <file>] Generate expiring credits RFC 5545 .ics',
    '  catalog refresh [--url <url>] [--json]                 Refresh cached catalog via ETag',
    '  config [show | set-ledger <path> | clear-ledger]       Show or update persistent ledger path config',
    '',
    'Global Options:',
    '  --ledger <path>   Override ledger file path (precedence: --ledger > PERKS_LEDGER_PATH >',
    '                    PERKS_REMINDER_LEDGER > ~/.perks-reminder/config.json > ~/.perks-reminder/ledger.json)',
    '  --json            Emit machine-readable JSON output',
    '  -v, --version     Show version and attribution',
    '  -h, --help        Show this help message',
    '',
  ].join('\n');
}

function formatVersionText(): string {
  return `perks-reminder ${PERKS_REMINDER_VERSION}\n${PERKS_REMINDER_ATTRIBUTION}\n`;
}

function normalizeShorthandToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function runCli(
  argv: string[],
  runtime: CliRuntimeOptions = {}
): Promise<number> {
  const writeStdout = runtime.writeStdout ?? ((text: string) => process.stdout.write(text));
  const writeStderr = runtime.writeStderr ?? ((text: string) => process.stderr.write(text));
  const readStdin = runtime.readStdinBuffer ?? readProcessStdinBuffer;
  const env = runtime.env ?? process.env;
  const homeDir = runtime.homeDir;
  const configPath = runtime.configPath;
  const cacheDir = runtime.cacheDir;
  const cwd = runtime.cwd ?? process.cwd();
  const getNow = runtime.now ?? (() => new Date());

  let jsonMode = argv.includes('--json');

  try {
    const parsed = parseArgv(argv);
    jsonMode = parsed.booleans.has('--json');

    if (parsed.booleans.has('--version') || parsed.booleans.has('-v')) {
      if (jsonMode) {
        writeStdout(
          `${JSON.stringify(
            {
              name: 'perks-reminder',
              version: PERKS_REMINDER_VERSION,
              attribution: PERKS_REMINDER_ATTRIBUTION,
            },
            null,
            2
          )}\n`
        );
      } else {
        writeStdout(formatVersionText());
      }
      return 0;
    }

    const command = parsed.positionals[0];
    if (!command || parsed.booleans.has('--help') || parsed.booleans.has('-h')) {
      writeStdout(formatHelpText());
      return 0;
    }

    const cliLedgerPath = parsed.values.get('--ledger');

    if (command === 'mcp') {
      await runStdioMcpServer({
        ledgerPath: cliLedgerPath,
        cacheDir,
        homeDir,
        configPath,
        env,
        now: getNow,
      });
      return 0;
    }

    if (command === 'config') {
      const sub = parsed.positionals[1] ?? 'show';
      if (sub === 'show') {
        const resolved = resolveLedgerPath({
          cliLedgerPath,
          env,
          homeDir,
          configPath,
          cwd,
        });
        const payload = {
          ...resolved,
          defaultLedgerPath: getDefaultLedgerPath(homeDir),
        };
        if (jsonMode) {
          writeStdout(`${JSON.stringify(payload, null, 2)}\n`);
        } else {
          writeStdout(
            [
              `Active ledger:     ${payload.ledgerPath} (source: ${payload.source})`,
              `Config file:       ${payload.configPath}`,
              `Configured path:   ${payload.configuredLedgerPath ?? '(unset)'}`,
              `Default path:      ${payload.defaultLedgerPath}`,
              '',
            ].join('\n')
          );
        }
        return 0;
      }

      if (sub === 'set-ledger') {
        const target = parsed.positionals[2];
        if (!target) {
          throw new PerksCoreError(
            PerksErrorCode.VALIDATION_ERROR,
            'Usage: perks-reminder config set-ledger <path>'
          );
        }
        const saved = setConfiguredLedgerPath(target, { homeDir, configPath, cwd });
        if (jsonMode) {
          writeStdout(`${JSON.stringify(saved, null, 2)}\n`);
        } else {
          writeStdout(`Saved ledgerPath to ${saved.configPath}: ${saved.ledgerPath}\n`);
        }
        return 0;
      }

      if (sub === 'clear-ledger') {
        const cleared = clearConfiguredLedgerPath({ homeDir, configPath });
        const active = resolveLedgerPath({
          cliLedgerPath,
          env,
          homeDir,
          configPath,
          cwd,
        });
        const payload = {
          ...cleared,
          activeLedgerPath: active.ledgerPath,
          activeSource: active.source,
        };
        if (jsonMode) {
          writeStdout(`${JSON.stringify(payload, null, 2)}\n`);
        } else {
          writeStdout(
            `Cleared configured ledgerPath in ${cleared.configPath}. Active ledger: ${active.ledgerPath} (${active.source})\n`
          );
        }
        return 0;
      }

      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Unknown config subcommand "${sub}". Expected: show, set-ledger <path>, or clear-ledger.`
      );
    }

    if (command === 'catalog') {
      const sub = parsed.positionals[1];
      if (sub !== 'refresh') {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          'Usage: perks-reminder catalog refresh [--url <url>] [--json]'
        );
      }
      const refreshResult = await refreshCatalog({
        url: parsed.values.get('--url'),
        cacheDir,
        homeDir,
        env,
        fetchImpl: runtime.fetchImpl,
        now: getNow,
      });
      const payload = {
        status: refreshResult.status,
        catalogVersion: refreshResult.catalogVersion,
        source: refreshResult.source,
        url: refreshResult.url,
        cachePath: refreshResult.cachePath,
        etag: refreshResult.etag,
        counts: refreshResult.counts,
        ...(refreshResult.warning ? { warning: refreshResult.warning } : {}),
      };
      if (jsonMode) {
        writeStdout(`${JSON.stringify(payload, null, 2)}\n`);
      } else {
        const statusLabel =
          refreshResult.status === 'updated'
            ? 'Catalog updated'
            : refreshResult.status === 'not_modified'
              ? 'Catalog already up to date (304 Not Modified)'
              : 'Catalog refresh fell back to offline catalog';
        const lines = [
          `${statusLabel}: v${refreshResult.catalogVersion} (${refreshResult.counts.cards} cards, ${refreshResult.counts.benefits} benefits, ${refreshResult.counts.usageWays} guides)`,
          `Source: ${refreshResult.source} | Cache: ${refreshResult.cachePath}`,
        ];
        if (refreshResult.warning) {
          lines.push(`Warning: ${refreshResult.warning}`);
        }
        writeStdout(`${lines.join('\n')}\n`);
      }
      return 0;
    }

    const loadedCatalog = loadCatalog({ cacheDir, homeDir });
    const catalog = loadedCatalog.catalog;
    const resolvedLedger = resolveLedgerPath({
      cliLedgerPath,
      env,
      homeDir,
      configPath,
      cwd,
    });
    const repo = new JsonLedgerRepository({
      ledgerPath: resolvedLedger.ledgerPath,
      catalog,
      now: getNow,
    });

    if (command === 'status') {
      const expiringRaw =
        parsed.values.get('--expiring-days') ?? parsed.values.get('--expiring');
      const expiringWithinDays =
        expiringRaw !== undefined ? parseNonNegativeInt(expiringRaw, '--expiring-days') : undefined;
      const statusRaw = parsed.values.get('--status');
      if (
        statusRaw !== undefined &&
        statusRaw !== 'open' &&
        statusRaw !== 'completed' &&
        statusRaw !== 'ignored' &&
        statusRaw !== 'all'
      ) {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          `Invalid --status "${statusRaw}"; expected open, completed, ignored, or all.`
        );
      }

      const summary = await getWalletSummary(repo, catalog, {
        playerLabel: parsed.values.get('--player'),
        cardId: parsed.values.get('--card'),
        status: (statusRaw as WalletStatusFilter | undefined) ?? 'open',
        expiringWithinDays,
        now: getNow(),
      });

      if (jsonMode) {
        writeStdout(`${JSON.stringify(summary, null, 2)}\n`);
      } else if (summary.isEmpty) {
        const examples = summary.onboarding?.shorthandExamples ?? ['plat, gold, csr'];
        writeStdout(
          [
            summary.onboarding?.message ?? 'Your Perks Reminder wallet is empty.',
            `Quick start: perks-reminder add "${examples[0]}"`,
            '',
          ].join('\n')
        );
      } else {
        const lines: string[] = [
          `Perks Reminder Wallet (rev ${summary.revision}) — Claimed: ${formatUsd(summary.totals.claimedUsd)} | Remaining: ${formatUsd(summary.totals.remainingUsd)} | Annual Fees: ${formatUsd(summary.totals.annualFeesUsd)} | Net ROI: ${formatUsd(summary.totals.netRoiUsd)}`,
          `Cards (${summary.cards.length}): ${summary.cards
            .map((c) => {
              const showDigits =
                c.lastFourDigits && !c.displayName.includes(c.lastFourDigits);
              const tags = [
                c.playerLabel && !c.displayName.includes(c.playerLabel) ? `[${c.playerLabel}]` : '',
                showDigits ? `••${c.lastFourDigits}` : '',
              ]
                .filter(Boolean)
                .join(' ');
              return tags ? `${c.displayName} ${tags}` : c.displayName;
            })
            .join(', ')}`,
        ];

        if (summary.benefitStatuses.length === 0) {
          lines.push('No matching benefit cycles.');
        } else {
          lines.push('');
          for (const item of summary.benefitStatuses) {
            const cardTag = item.cardDisplayName ?? 'Custom';
            const playerTag = item.playerLabel ? `[${item.playerLabel}] ` : '';
            const slowTag = item.slowPosting ? ' [slow-posting 7d]' : '';
            const sunsetTag = item.sunsetAfter ? ` [last chance: ${item.sunsetAfter}]` : '';
            lines.push(
              `- ${playerTag}${cardTag} · ${item.description}: ${formatUsd(item.remainingAmount)} left (used ${formatUsd(item.usedAmount)}/${formatUsd(item.maxAmount)}) — safe by ${item.safeByDate} (${item.daysUntilCycleEnd}d left)${slowTag}${sunsetTag}`
            );
          }
        }
        writeStdout(`${lines.join('\n')}\n`);
      }
      return 0;
    }

    if (command === 'add') {
      const shorthand = parsed.positionals.slice(1).join(' ').trim();
      if (!shorthand) {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          'Usage: perks-reminder add <shorthand...> [--player P] [--opened YYYY-MM-DD] [--last4 1234] [--nickname N]'
        );
      }

      const playerLabel = parsed.values.get('--player');
      const openedDate = parsed.values.get('--opened');
      const lastFourDigits = parsed.values.get('--last4') ?? parsed.values.get('--last5');
      const nickname = parsed.values.get('--nickname');
      const audit = { actor: 'human' as const, toolName: 'add_cards' };

      let result;
      if (nickname !== undefined) {
        const bulkCatalog = catalog.cards.map((c) => ({
          id: c.catalogKey,
          name: c.name,
          issuer: c.issuer,
        }));
        const parsedItems = parseBulkCardInput(shorthand, bulkCatalog);
        const allUnambiguous =
          parsedItems.length > 0 &&
          parsedItems.every((item) => {
            if (!item.matchedCard) return false;
            const normInput = normalizeShorthandToken(item.input);
            const isExact = normalizeShorthandToken(item.matchedCard.name) === normInput;
            const tied =
              !isExact && item.candidates.length > 1
                ? item.candidates.filter((c) => normalizeShorthandToken(c.name).includes(normInput))
                : [];
            return tied.length <= 1;
          });

        if (allUnambiguous) {
          result = await addCards(repo, catalog, {
            cards: parsedItems.map((item) => ({
              cardCatalogKey: item.matchedCard!.id,
              openedDate: openedDate ?? null,
              lastFourDigits: parsedItems.length === 1 ? (lastFourDigits ?? null) : null,
              nickname,
              playerLabel: playerLabel ?? null,
            })),
            audit,
            now: getNow(),
          });
        } else {
          // Delegate to addCards(shorthand) to produce canonical AMBIGUOUS_CARD / NOT_FOUND error.
          result = await addCards(repo, catalog, {
            shorthand,
            playerLabel,
            openedDate,
            lastFourDigits,
            audit,
            now: getNow(),
          });
        }
      } else {
        result = await addCards(repo, catalog, {
          shorthand,
          playerLabel,
          openedDate,
          lastFourDigits,
          audit,
          now: getNow(),
        });
      }

      if (jsonMode) {
        writeStdout(`${JSON.stringify(result, null, 2)}\n`);
      } else {
        const cardNames = result.cards
          .map((c) => {
            const extras = [
              c.nickname ? `"${c.nickname}"` : '',
              c.playerLabel ? `[${c.playerLabel}]` : '',
              c.lastFourDigits ? `••${c.lastFourDigits}` : '',
            ]
              .filter(Boolean)
              .join(' ');
            return extras ? `${c.name} (${extras})` : c.name;
          })
          .join(', ');
        writeStdout(
          `Added ${result.cards.length} card${result.cards.length === 1 ? '' : 's'}: ${cardNames}. Materialized ${result.materializedCycleCount} active benefit cycle(s). (audit: ${result.auditId})\n`
        );
      }
      return 0;
    }

    if (command === 'use') {
      const rest = parsed.positionals.slice(1);
      const explicitCardId = parsed.values.get('--card');
      const explicitDigits = parsed.values.get('--last4') ?? parsed.values.get('--last5');
      let benefitStatusId: string | undefined;
      let cardQuery: string | undefined;
      let benefitQuery: string | undefined;

      if (explicitCardId && rest.length >= 1) {
        benefitQuery = rest.join(' ');
      } else if (rest.length === 1 && !explicitDigits) {
        benefitStatusId = rest[0];
      } else if (rest.length === 1 && explicitDigits) {
        benefitQuery = rest[0];
      } else if (rest.length >= 2) {
        cardQuery = rest[0];
        benefitQuery = rest.slice(1).join(' ');
      } else {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          'Usage: perks-reminder use <card> <benefit> [--amount N | --complete | --unused | --not-usable] [--card <id>] [--player P] [--last4 1234|12345]'
        );
      }

      const amountRaw = parsed.values.get('--amount');
      const usedAmount =
        amountRaw !== undefined ? parseNonNegativeUsd(amountRaw, '--amount') : undefined;
      const markComplete = parsed.booleans.has('--complete') || undefined;
      const markUnused = parsed.booleans.has('--unused') || undefined;
      const markNotUsable = parsed.booleans.has('--not-usable') || undefined;
      const idempotencyKey = parsed.values.get('--idempotency-key');

      const result = await setBenefitUsage(repo, catalog, {
        benefitStatusId,
        cardId: explicitCardId,
        cardQuery,
        benefitQuery,
        playerLabel: parsed.values.get('--player'),
        lastFourDigits: explicitDigits,
        usedAmount,
        markComplete,
        markUnused,
        markNotUsable,
        idempotencyKey,
        audit: {
          actor: 'human',
          toolName: 'set_benefit_usage',
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
        now: getNow(),
      });

      if (jsonMode) {
        writeStdout(`${JSON.stringify(result, null, 2)}\n`);
      } else {
        const statusWord = result.benefitStatus.isNotUsable
          ? 'not usable'
          : result.benefitStatus.isCompleted
            ? `complete (${formatUsd(result.benefitStatus.usedAmount)})`
            : `${formatUsd(result.benefitStatus.usedAmount)} used`;
        const replayNote = result.replayed ? ' [replayed]' : '';
        writeStdout(
          `Updated ${benefitQuery ?? result.benefitStatus.id}: ${statusWord}${replayNote} (audit: ${result.auditId})\n`
        );
      }
      return 0;
    }

    if (command === 'reconcile') {
      const target = parsed.positionals[1];
      if (!target) {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          'Usage: perks-reminder reconcile <file.csv|file.pdf|-> [--preview|--apply] [--player P] [--card <id>] [--json]'
        );
      }

      const isPreview = parsed.booleans.has('--preview');
      const isApply = parsed.booleans.has('--apply');
      if (isPreview && isApply) {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          'Cannot specify both --preview and --apply.'
        );
      }

      let rawBuffer: Buffer;
      let fileName: string | null = null;
      if (target === '-') {
        rawBuffer = await readStdin();
      } else {
        const resolvedFile = expandUserPath(target, { homeDir, cwd });
        fileName = path.basename(resolvedFile);
        try {
          rawBuffer = fs.readFileSync(resolvedFile);
        } catch (error) {
          throw new PerksCoreError(
            PerksErrorCode.NOT_FOUND,
            `Failed to read statement file ${resolvedFile}: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }

      const isPdf =
        (fileName !== null && /\.pdf$/i.test(fileName)) ||
        rawBuffer.subarray(0, 16).toString('latin1').includes('%PDF-');

      let text: string;
      let sourceFormat: StatementSourceFormat | undefined;
      if (isPdf) {
        sourceFormat = 'pdf';
        try {
          text = extractTextFromPdfBuffer(rawBuffer);
        } catch (error) {
          throw new PerksCoreError(
            PerksErrorCode.VALIDATION_ERROR,
            error instanceof Error ? error.message : String(error)
          );
        }
        if (!text.trim()) {
          throw new PerksCoreError(
            PerksErrorCode.VALIDATION_ERROR,
            'No selectable text streams were found in this PDF. Export a CSV statement or pass extracted lines.'
          );
        }
      } else {
        text = rawBuffer.toString('utf8');
        if (fileName && /\.(?:csv|tsv)$/i.test(fileName)) {
          sourceFormat = 'csv';
        }
      }

      const idempotencyKey = parsed.values.get('--idempotency-key');
      const result = await reconcileStatementLines(repo, catalog, {
        text,
        sourceFormat,
        fileName,
        mode: isPreview ? 'preview' : 'apply',
        playerFilter: parsed.values.get('--player') ?? null,
        creditCardId: parsed.values.get('--card') ?? null,
        idempotencyKey,
        audit: {
          actor: 'human',
          toolName: 'reconcile_statement_lines',
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
        now: getNow(),
      });

      if (jsonMode) {
        writeStdout(`${JSON.stringify(result, null, 2)}\n`);
      } else {
        const lines = [
          `Reconcile (${result.mode}) — credit lines: ${result.metadata.creditLinesDetected}, matched: ${result.matchedBenefits.length}, applied: ${result.summary.appliedCount} (${formatUsd(result.summary.totalRecordedAmount)}), already claimed: ${result.alreadyClaimedBenefits.length}, ambiguous: ${result.ambiguousCredits.length}, missing: ${result.missingCredits.length}`,
        ];
        if (result.auditId) {
          lines.push(`Audit: ${result.auditId} (rev ${result.revision})`);
        }
        for (const amb of result.ambiguousCredits) {
          lines.push(
            `  Ambiguous: ${amb.line.description} (${formatUsd(amb.line.amount)}) -> ${amb.candidates.map((c) => `${c.card?.displayName ?? 'Card'} (${c.benefitDescription})`).join(' | ')}`
          );
        }
        writeStdout(`${lines.join('\n')}\n`);
      }
      return 0;
    }

    if (command === 'undo') {
      const auditIdArg = parsed.positionals[1];
      if (auditIdArg && parsed.listLimitSpecified) {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          'Provide either <auditId> or --list [N], not both.'
        );
      }

      const listRecentLimit = parsed.listLimitSpecified
        ? parsed.listLimit !== undefined
          ? parsePositiveInt(parsed.listLimit, '--list')
          : 10
        : auditIdArg
          ? undefined
          : 10;

      const result = await undoOrListAuditEntries(repo, {
        auditId: auditIdArg,
        listRecentLimit,
        audit: { actor: 'human', toolName: 'undo_audit_entry' },
      });

      if (jsonMode) {
        writeStdout(`${JSON.stringify(result, null, 2)}\n`);
      } else if ('entries' in result) {
        if (result.entries.length === 0) {
          writeStdout('No audit log entries recorded yet.\n');
        } else {
          const lines = result.entries.map((entry) => {
            const undone = entry.undoneByAuditId ? ` [undone by ${entry.undoneByAuditId}]` : '';
            return `${entry.id}  ${entry.createdAt}  ${entry.toolName}  ${entry.summary}${undone}`;
          });
          writeStdout(`${lines.join('\n')}\n`);
        }
      } else {
        writeStdout(
          `${result.restoredSummary} (compensating audit: ${result.compensatingAuditId}, rev ${result.revision})\n`
        );
      }
      return 0;
    }

    if (command === 'export') {
      const doc = await exportLedgerV2(repo);
      const serialized = `${JSON.stringify(doc, null, 2)}\n`;
      const outArg = parsed.values.get('--out');
      if (outArg) {
        const outPath = expandUserPath(outArg, { homeDir, cwd });
        atomicWriteFileSync(outPath, serialized);
        if (jsonMode) {
          writeStdout(
            `${JSON.stringify(
              {
                outPath,
                revision: doc.revision,
                counts: {
                  cards: doc.cards.length,
                  customBenefits: doc.customBenefits.length,
                  benefitStatuses: doc.benefitStatuses.length,
                  trackingPreferences: doc.trackingPreferences.length,
                  statementClaims: doc.statementClaims.length,
                },
              },
              null,
              2
            )}\n`
          );
        } else {
          writeStdout(`Exported ledger.json v2.0 (rev ${doc.revision}) to ${outPath}\n`);
        }
      } else {
        writeStdout(serialized);
      }
      return 0;
    }

    if (command === 'import') {
      const fileArg = parsed.positionals[1];
      if (!fileArg) {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          'Usage: perks-reminder import <file|-> [--mode merge|replace] [--json]'
        );
      }

      const modeRaw = parsed.values.get('--mode') ?? 'merge';
      if (modeRaw !== 'merge' && modeRaw !== 'replace') {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          `Invalid --mode "${modeRaw}"; expected merge or replace.`
        );
      }

      let rawText: string;
      if (fileArg === '-') {
        rawText = (await readStdin()).toString('utf8');
      } else {
        const resolvedFile = expandUserPath(fileArg, { homeDir, cwd });
        try {
          rawText = fs.readFileSync(resolvedFile, 'utf8');
        } catch (error) {
          throw new PerksCoreError(
            PerksErrorCode.NOT_FOUND,
            `Failed to read import file ${resolvedFile}: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch (error) {
        throw new PerksCoreError(
          PerksErrorCode.VALIDATION_ERROR,
          `Import file is not valid JSON: ${error instanceof Error ? error.message : String(error)}`
        );
      }

      const result = await importLedgerV2(repo, parsedJson, modeRaw as ImportLedgerMode, {
        actor: 'human',
        toolName: 'import_ledger_v2',
      });

      if (jsonMode) {
        writeStdout(`${JSON.stringify(result, null, 2)}\n`);
      } else {
        writeStdout(
          `Imported ledger.json v2.0 (${result.mode}) -> rev ${result.revision} (${result.counts.cards} cards, ${result.counts.benefitStatuses} statuses, ${result.counts.customBenefits} custom benefits, ${result.counts.statementClaims} claims)\n`
        );
      }
      return 0;
    }

    if (command === 'ics') {
      const daysRaw = parsed.values.get('--days') ?? parsed.values.get('--horizon');
      const horizonDays =
        daysRaw !== undefined ? parseNonNegativeInt(daysRaw, '--days') : 45;
      const result = await exportExpiringIcs(repo, catalog, {
        horizonDays,
        playerLabel: parsed.values.get('--player'),
        now: getNow(),
      });

      const outArg = parsed.values.get('--out');
      if (outArg) {
        const outPath = expandUserPath(outArg, { homeDir, cwd });
        atomicWriteFileSync(outPath, result.ics, 0o644);
        if (jsonMode) {
          writeStdout(
            `${JSON.stringify(
              {
                outPath,
                eventCount: result.eventCount,
                generatedAt: result.generatedAt,
              },
              null,
              2
            )}\n`
          );
        } else {
          writeStdout(
            `Wrote ${result.eventCount} expiring perk reminder(s) to ${outPath}\n`
          );
        }
      } else if (jsonMode) {
        writeStdout(`${JSON.stringify(result, null, 2)}\n`);
      } else {
        writeStdout(result.ics);
      }
      return 0;
    }

    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Unknown command "${command}". Run "perks-reminder --help" for usage.`
    );
  } catch (error) {
    if (isPerksCoreError(error)) {
      const payload = error.toPayload();
      if (jsonMode) {
        writeStderr(`${JSON.stringify({ error: payload }, null, 2)}\n`);
      } else {
        const lines = [`Error [${payload.code}]: ${payload.message}`];
        if (payload.candidates && payload.candidates.length > 0) {
          lines.push('Candidates:');
          for (const cand of payload.candidates) {
            if ('displayName' in cand) {
              const showDigits =
                cand.lastFourDigits && !cand.displayName.includes(cand.lastFourDigits);
              const showNick =
                cand.nickname && cand.displayName !== cand.nickname;
              const tags = [
                cand.playerLabel && !cand.displayName.includes(cand.playerLabel) ? `[${cand.playerLabel}]` : '',
                showDigits ? `••${cand.lastFourDigits}` : '',
                showNick ? `"${cand.nickname}"` : '',
              ]
                .filter(Boolean)
                .join(' ');
              lines.push(`  - ${cand.displayName}${tags ? ` ${tags}` : ''} (${cand.id})`);
            } else {
              lines.push(
                `  - ${cand.cardDisplayName ?? 'Card'} · ${cand.description} (${cand.benefitStatusId ?? cand.benefitCatalogKey ?? cand.customBenefitId})`
              );
            }
          }
        }
        writeStderr(`${lines.join('\n')}\n`);
      }
      return 1;
    }

    const message = error instanceof Error ? error.message : String(error);
    if (jsonMode) {
      writeStderr(
        `${JSON.stringify(
          { error: { code: PerksErrorCode.VALIDATION_ERROR, message } },
          null,
          2
        )}\n`
      );
    } else {
      writeStderr(`Error: ${message}\n`);
    }
    return 1;
  }
}
