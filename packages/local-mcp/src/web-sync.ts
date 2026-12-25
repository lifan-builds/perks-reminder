// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { spawn } from 'node:child_process';
import {
  LedgerDocumentV2Schema,
  PerksCoreError,
  PerksErrorCode,
  type AgentIssueReceipt,
  type ImportLedgerMode,
  type LedgerDocumentV2,
  type ValidatedAgentIssueInput,
} from '@perks-reminder/core';

export interface CliAuthStartResponse {
  deviceCode: string;
  userCode: string;
  verificationUrl: string;
  expiresIn: number;
  intervalSeconds: number;
}

export type CliAuthPollResponse =
  | { status: 'pending' }
  | {
      status: 'approved';
      token: string;
      tokenPrefix: string;
      email: string;
      name: string | null;
    }
  | { status: 'denied' }
  | { status: 'expired' }
  | { status: 'consumed' }
  | { status: 'not_found' };

export type CliAuthMeResult =
  | {
      valid: true;
      email: string;
      name: string | null;
      tokenName: string;
      tokenPrefix: string;
      scopes: string[];
      createdAt: string;
    }
  | {
      valid: false;
      offline?: boolean;
      status?: number;
      error: string;
    };

export interface WebLedgerImportSummary {
  mode: ImportLedgerMode;
  cardsCreated: number;
  cardsUpdated: number;
  eventsCreated: number;
  customBenefitsUpserted: number;
  benefitStatusesUpserted: number;
  trackingPreferencesUpserted: number;
  statementClaimsUpserted: number;
  skippedUnknownCatalogKeys: string[];
}

export interface WebPushResponse {
  message: string;
  result: WebLedgerImportSummary;
}

interface FetchOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function getFetch(fetchImpl?: typeof fetch): typeof fetch {
  const resolved = fetchImpl ?? globalThis.fetch;
  if (typeof resolved !== 'function') {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Fetch API is unavailable in this Node runtime.'
    );
  }
  return resolved;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  options: FetchOptions = {}
): Promise<Response> {
  const fetchImpl = getFetch(options.fetchImpl);
  const timeoutMs = options.timeoutMs ?? 15_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function readJsonSafe(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const text = await response.text();
    if (!text.trim()) return null;
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function pickErrorMessage(body: Record<string, unknown> | null, fallback: string): string {
  if (body) {
    if (typeof body.error === 'string' && body.error.trim()) return body.error.trim();
    if (body.error && typeof body.error === 'object') {
      const nested = body.error as Record<string, unknown>;
      if (typeof nested.message === 'string' && nested.message.trim()) {
        return nested.message.trim();
      }
    }
    if (typeof body.error_description === 'string' && body.error_description.trim()) {
      return body.error_description.trim();
    }
    if (typeof body.message === 'string' && body.message.trim()) return body.message.trim();
  }
  return fallback;
}

const UNSAFE_BROWSER_URL_PATTERN = /[\u0000-\u001f\u007f\s&|;<>^`"$\\!'%()]/;

/**
 * Validates that a URL is an http(s) URL free of control characters, whitespace,
 * embedded credentials, or shell metacharacters before launching a system browser
 * opener (`open` / `xdg-open` / `cmd /c start`).
 */
export function isSafeBrowserUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed !== rawUrl) return false;
  if (UNSAFE_BROWSER_URL_PATTERN.test(trimmed)) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }
  return true;
}

/**
 * Best-effort opens a validated http(s) URL in the user's default browser on macOS,
 * Windows, or Linux. Never throws; returns false if URL validation or launching fails.
 */
export function openUrlInBrowser(url: string, platform: NodeJS.Platform = process.platform): boolean {
  if (!isSafeBrowserUrl(url)) {
    return false;
  }
  try {
    let command: string;
    let args: string[];
    if (platform === 'darwin') {
      command = 'open';
      args = [url];
    } else if (platform === 'win32') {
      command = 'cmd';
      args = ['/c', 'start', '', url];
    } else {
      command = 'xdg-open';
      args = [url];
    }
    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore',
    });
    child.on('error', () => {
      // Ignore launcher failures; the URL is always printed for manual opening.
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export async function startCliAuth(
  webUrl: string,
  options: FetchOptions & { clientName?: string } = {}
): Promise<CliAuthStartResponse> {
  const endpoint = `${webUrl}/api/auth/cli/start`;
  let response: Response;
  try {
    response = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(
          options.clientName ? { clientName: options.clientName } : {}
        ),
      },
      options
    );
  } catch (error) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Could not reach ${endpoint}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  const body = await readJsonSafe(response);
  if (!response.ok) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `CLI login start failed (HTTP ${response.status}): ${pickErrorMessage(body, 'Unexpected server response.')}`
    );
  }

  const deviceCode = typeof body?.deviceCode === 'string' ? body.deviceCode.trim() : '';
  const userCode = typeof body?.userCode === 'string' ? body.userCode.trim() : '';
  const verificationUrl =
    typeof body?.verificationUrl === 'string' ? body.verificationUrl.trim() : '';
  const expiresIn =
    typeof body?.expiresIn === 'number' && Number.isFinite(body.expiresIn) && body.expiresIn > 0
      ? body.expiresIn
      : 600;
  const intervalSeconds =
    typeof body?.intervalSeconds === 'number' &&
    Number.isFinite(body.intervalSeconds) &&
    body.intervalSeconds > 0
      ? body.intervalSeconds
      : 2;

  if (!deviceCode || !userCode || !verificationUrl) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Server at ${webUrl} returned an incomplete CLI login response.`
    );
  }

  if (!isSafeBrowserUrl(verificationUrl)) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Server at ${webUrl} returned an invalid or unsafe verificationUrl.`
    );
  }

  return {
    deviceCode,
    userCode,
    verificationUrl,
    expiresIn,
    intervalSeconds,
  };
}

export async function pollCliAuthOnce(
  webUrl: string,
  deviceCode: string,
  options: FetchOptions = {}
): Promise<CliAuthPollResponse> {
  const endpoint = `${webUrl}/api/auth/cli/poll`;
  let response: Response;
  try {
    response = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ deviceCode }),
      },
      options
    );
  } catch (error) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Could not poll ${endpoint}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  const body = await readJsonSafe(response);
  const status = typeof body?.status === 'string' ? body.status : '';

  if (response.status === 202 || status === 'pending') {
    return { status: 'pending' };
  }
  if (response.status === 403 || status === 'denied') {
    return { status: 'denied' };
  }
  if (response.status === 404 || status === 'not_found') {
    return { status: 'not_found' };
  }
  if (response.status === 410) {
    return { status: status === 'consumed' ? 'consumed' : 'expired' };
  }

  if (response.ok && status === 'approved') {
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    const rawUser =
      body?.user && typeof body.user === 'object'
        ? (body.user as Record<string, unknown>)
        : null;
    const email = typeof rawUser?.email === 'string' ? rawUser.email.trim() : '';
    const name = typeof rawUser?.name === 'string' ? rawUser.name : null;
    const tokenPrefix =
      typeof body?.tokenPrefix === 'string' && body.tokenPrefix.trim()
        ? body.tokenPrefix.trim()
        : token.slice(0, 12);

    if (!token) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Server at ${webUrl} approved login but returned no token.`
      );
    }

    return {
      status: 'approved',
      token,
      tokenPrefix,
      email,
      name,
    };
  }

  throw new PerksCoreError(
    PerksErrorCode.VALIDATION_ERROR,
    `CLI login poll failed (HTTP ${response.status}): ${pickErrorMessage(body, 'Unexpected server response.')}`
  );
}

export async function fetchCliAuthMe(
  webUrl: string,
  token: string,
  options: FetchOptions = {}
): Promise<CliAuthMeResult> {
  const endpoint = `${webUrl}/api/auth/cli/me`;
  let response: Response;
  try {
    response = await fetchWithTimeout(
      endpoint,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      },
      options
    );
  } catch (error) {
    return {
      valid: false,
      offline: true,
      error: `Unable to reach ${endpoint}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  const body = await readJsonSafe(response);
  if (response.status === 401) {
    return {
      valid: false,
      status: 401,
      error: pickErrorMessage(body, 'Token is invalid or has been revoked.'),
    };
  }

  if (!response.ok) {
    return {
      valid: false,
      status: response.status,
      error: pickErrorMessage(body, `Auth check failed with HTTP ${response.status}.`),
    };
  }

  const email = typeof body?.email === 'string' ? body.email : '';
  const name = typeof body?.name === 'string' ? body.name : null;
  const tokenName = typeof body?.tokenName === 'string' ? body.tokenName : 'Perks Reminder CLI';
  const tokenPrefix = typeof body?.tokenPrefix === 'string' ? body.tokenPrefix : '';
  const scopes = Array.isArray(body?.scopes)
    ? body.scopes.filter((s): s is string => typeof s === 'string')
    : [];
  const createdAt = typeof body?.createdAt === 'string' ? body.createdAt : '';

  return {
    valid: true,
    email,
    name,
    tokenName,
    tokenPrefix,
    scopes,
    createdAt,
  };
}

export async function revokeCliAuthToken(
  webUrl: string,
  token: string,
  options: FetchOptions = {}
): Promise<{ revoked: boolean; warning?: string }> {
  const endpoint = `${webUrl}/api/auth/cli/logout`;
  let response: Response;
  try {
    response = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      },
      options
    );
  } catch (error) {
    return {
      revoked: false,
      warning: `Could not reach ${endpoint} to revoke token remotely (${error instanceof Error ? error.message : String(error)}); local credentials cleared.`,
    };
  }

  if (response.ok) {
    return { revoked: true };
  }
  if (response.status === 401) {
    return { revoked: false };
  }
  const body = await readJsonSafe(response);
  return {
    revoked: false,
    warning: `Remote revoke returned HTTP ${response.status} (${pickErrorMessage(body, 'unknown error')}); local credentials cleared.`,
  };
}

export async function pullRemoteLedgerV2(
  webUrl: string,
  token: string,
  options: FetchOptions = {}
): Promise<LedgerDocumentV2> {
  const endpoint = `${webUrl}/api/ledger/export`;
  let response: Response;
  try {
    response = await fetchWithTimeout(
      endpoint,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      },
      { ...options, timeoutMs: options.timeoutMs ?? 60_000 }
    );
  } catch (error) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Could not reach ${endpoint}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  if (response.status === 401) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Authentication failed (HTTP 401). Your token may have been revoked; run "perks-reminder auth login" to reconnect.'
    );
  }

  const rawText = await response.text();
  if (!response.ok) {
    let parsedError: Record<string, unknown> | null = null;
    try {
      const candidate: unknown = JSON.parse(rawText);
      if (candidate && typeof candidate === 'object') {
        parsedError = candidate as Record<string, unknown>;
      }
    } catch {
      // non-JSON error body
    }
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Failed to pull ledger from ${webUrl} (HTTP ${response.status}): ${pickErrorMessage(parsedError, 'Unexpected server response.')}`
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch (error) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Server at ${webUrl} returned invalid JSON for ledger export: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  const validated = LedgerDocumentV2Schema.safeParse(parsedJson);
  if (!validated.success) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Remote ledger from ${webUrl} failed ledger.json v2.0 validation: ${validated.error.issues[0]?.message ?? 'schema mismatch'}`,
      { details: { issues: validated.error.issues } }
    );
  }

  return validated.data;
}

export async function pushLocalLedgerV2(
  webUrl: string,
  token: string,
  document: LedgerDocumentV2,
  mode: ImportLedgerMode,
  options: FetchOptions = {}
): Promise<WebPushResponse> {
  const endpoint = `${webUrl}/api/ledger/import?mode=${encodeURIComponent(mode)}`;
  let response: Response;
  try {
    response = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode, document }),
      },
      { ...options, timeoutMs: options.timeoutMs ?? 60_000 }
    );
  } catch (error) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Could not reach ${endpoint}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  const body = await readJsonSafe(response);
  if (response.status === 401) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Authentication failed (HTTP 401). Your token may have been revoked; run "perks-reminder auth login" to reconnect.'
    );
  }

  if (!response.ok) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Failed to push ledger to ${webUrl} (HTTP ${response.status}): ${pickErrorMessage(body, 'Unexpected server response.')}`
    );
  }

  const rawResult =
    body?.result && typeof body.result === 'object'
      ? (body.result as Record<string, unknown>)
      : {};
  const result: WebLedgerImportSummary = {
    mode: rawResult.mode === 'replace' ? 'replace' : mode,
    cardsCreated: typeof rawResult.cardsCreated === 'number' ? rawResult.cardsCreated : 0,
    cardsUpdated: typeof rawResult.cardsUpdated === 'number' ? rawResult.cardsUpdated : 0,
    eventsCreated: typeof rawResult.eventsCreated === 'number' ? rawResult.eventsCreated : 0,
    customBenefitsUpserted:
      typeof rawResult.customBenefitsUpserted === 'number'
        ? rawResult.customBenefitsUpserted
        : 0,
    benefitStatusesUpserted:
      typeof rawResult.benefitStatusesUpserted === 'number'
        ? rawResult.benefitStatusesUpserted
        : 0,
    trackingPreferencesUpserted:
      typeof rawResult.trackingPreferencesUpserted === 'number'
        ? rawResult.trackingPreferencesUpserted
        : 0,
    statementClaimsUpserted:
      typeof rawResult.statementClaimsUpserted === 'number'
        ? rawResult.statementClaimsUpserted
        : 0,
    skippedUnknownCatalogKeys: Array.isArray(rawResult.skippedUnknownCatalogKeys)
      ? rawResult.skippedUnknownCatalogKeys.filter((k): k is string => typeof k === 'string')
      : [],
  };

  return {
    message:
      typeof body?.message === 'string' && body.message.trim()
        ? body.message.trim()
        : `Pushed ledger (${result.mode}) to ${webUrl}.`,
    result,
  };
}

export async function submitAgentIssue(
  webUrl: string,
  token: string,
  input: ValidatedAgentIssueInput,
  options: FetchOptions = {}
): Promise<AgentIssueReceipt> {
  const endpoint = `${webUrl}/api/agent/issues`;
  let response: Response;
  try {
    response = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(input),
      },
      options
    );
  } catch (error) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Could not reach ${endpoint}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  const body = await readJsonSafe(response);
  if (response.status === 401) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Authentication failed (HTTP 401). Your token may have been revoked; run "perks-reminder auth login" to reconnect.'
    );
  }

  if (!response.ok) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Failed to submit issue to ${webUrl} (HTTP ${response.status}): ${pickErrorMessage(body, 'Unexpected server response.')}`
    );
  }

  const issueId = typeof body?.issueId === 'string' ? body.issueId.trim() : '';
  const submittedAt = typeof body?.submittedAt === 'string' ? body.submittedAt.trim() : '';
  if (!issueId || !submittedAt) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Server at ${webUrl} returned an incomplete issue receipt.`
    );
  }

  return {
    issueId,
    status: 'open',
    category: input.category,
    title: typeof body?.title === 'string' && body.title.trim() ? body.title.trim() : input.title,
    ...(typeof body?.cardSlug === 'string' && body.cardSlug.trim()
      ? { cardSlug: body.cardSlug.trim() }
      : input.cardSlug
        ? { cardSlug: input.cardSlug }
        : {}),
    ...(typeof body?.benefitId === 'string' && body.benefitId.trim()
      ? { benefitId: body.benefitId.trim() }
      : input.benefitId
        ? { benefitId: input.benefitId }
        : {}),
    submittedAt,
  };
}
