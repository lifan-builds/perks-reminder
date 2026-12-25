// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { z } from 'zod';
import type { AuditActor } from '../repository/ledger-schema.js';
import { PerksCoreError, PerksErrorCode } from '../types/index.js';

export const AGENT_ISSUE_CATEGORIES = [
  'bug',
  'missing_perk',
  'wrong_benefit',
  'feature_request',
  'other',
] as const;

export type AgentIssueCategory = (typeof AGENT_ISSUE_CATEGORIES)[number];

export const AGENT_ISSUE_LIMITS = {
  titleMin: 3,
  titleMax: 160,
  descriptionMin: 10,
  descriptionMax: 4000,
  cardSlugMax: 120,
  benefitIdMax: 160,
  sourceContextMax: 500,
} as const;

const IDENTIFIER_RE = /^[a-z0-9:_-]+$/i;
const SINGLE_LINE_CONTROL_RE = /[\u0000-\u001f\u007f]/;
const MULTILINE_CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

const SENSITIVE_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  {
    label: 'private key material',
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i,
  },
  {
    label: 'credentialed connection URI',
    pattern: /(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s/:@]+:[^\s/@]+@/i,
  },
  {
    label: 'Perks Reminder token',
    pattern: /\bpr_(?:pat|oat|ort|sec|ac)_[A-Za-z0-9_-]{6,}\b/,
  },
  {
    label: 'Bearer authorization token',
    pattern: /\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*/i,
  },
  {
    label: 'API key or access token',
    pattern:
      /\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}|sk_(?:live|test)_[A-Za-z0-9]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/,
  },
  {
    label: 'Social Security Number',
    pattern: /\b\d{3}-\d{2}-\d{4}\b/,
  },
  {
    label: 'email address',
    pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  },
];

const PAYMENT_CARD_SEQUENCE_RE = /(?<![A-Za-z0-9])(?:\d[ -]?){13,19}(?![A-Za-z0-9])/g;

export const AgentIssueInputShape = {
  category: z
    .enum(AGENT_ISSUE_CATEGORIES)
    .describe(
      'Issue category: "bug", "missing_perk", "wrong_benefit", "feature_request", or "other".'
    ),
  title: z
    .string()
    .describe(
      `Concise single-line issue summary (${AGENT_ISSUE_LIMITS.titleMin}-${AGENT_ISSUE_LIMITS.titleMax} characters; no PII, card numbers, or secrets).`
    ),
  description: z
    .string()
    .describe(
      `Detailed issue description, expected vs actual behavior, or official issuer source (${AGENT_ISSUE_LIMITS.descriptionMin}-${AGENT_ISSUE_LIMITS.descriptionMax} characters; never include PII, emails, full card numbers, or tokens).`
    ),
  cardSlug: z
    .string()
    .optional()
    .describe(
      'Optional card slug or catalog key (e.g. "amex-platinum" or "card:american-express-platinum-card").'
    ),
  benefitId: z
    .string()
    .optional()
    .describe(
      'Optional benefit catalog key or identifier (e.g. "benefit:american-express-platinum-card:resy:quarterly").'
    ),
  sourceContext: z
    .string()
    .optional()
    .describe(
      `Optional non-PII diagnostic context such as tool name, error code, or official issuer URL (max ${AGENT_ISSUE_LIMITS.sourceContextMax} chars).`
    ),
};

export const AgentIssueInputSchema = z.object(AgentIssueInputShape);

export type AgentIssueInput = z.infer<typeof AgentIssueInputSchema>;

export interface ValidatedAgentIssueInput {
  category: AgentIssueCategory;
  title: string;
  description: string;
  cardSlug?: string;
  benefitId?: string;
  sourceContext?: string;
}

export interface AgentIssueReceipt {
  issueId: string;
  status: 'open';
  category: AgentIssueCategory;
  title: string;
  cardSlug?: string;
  benefitId?: string;
  submittedAt: string;
}

export interface SubmitAgentIssueMeta {
  actor: AuditActor;
  clientName?: string;
}

export type SubmitAgentIssueFn = (
  input: ValidatedAgentIssueInput,
  meta: SubmitAgentIssueMeta
) => Promise<AgentIssueReceipt>;

/**
 * Detects sensitive data (secrets, tokens, emails, SSNs, or 13-19 digit payment
 * card / account numbers) so issue reports never persist user PII or credentials.
 */
export function detectSensitiveData(text: string): string | null {
  for (const rule of SENSITIVE_PATTERNS) {
    if (rule.pattern.test(text)) {
      return rule.label;
    }
  }
  PAYMENT_CARD_SEQUENCE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PAYMENT_CARD_SEQUENCE_RE.exec(text)) !== null) {
    const digits = match[0].replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19) {
      return 'payment card or account number';
    }
  }
  return null;
}

function assertCleanField(fieldName: string, value: string): void {
  const detected = detectSensitiveData(value);
  if (detected) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Field "${fieldName}" appears to contain ${detected}. Remove all PII, card numbers, emails, and secrets before submitting.`
    );
  }
}

/**
 * Validates and normalizes an external agent issue-report payload once at the API/MCP boundary.
 */
export function parseAgentIssueInput(raw: unknown): ValidatedAgentIssueInput {
  const parsed = AgentIssueInputSchema.safeParse(raw);
  if (!parsed.success) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      parsed.error.issues[0]?.message ?? 'Invalid issue report payload.',
      { details: { issues: parsed.error.issues } }
    );
  }

  const data = parsed.data;
  const title = data.title.trim();
  if (
    title.length < AGENT_ISSUE_LIMITS.titleMin ||
    title.length > AGENT_ISSUE_LIMITS.titleMax
  ) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `title must be between ${AGENT_ISSUE_LIMITS.titleMin} and ${AGENT_ISSUE_LIMITS.titleMax} characters.`
    );
  }
  if (SINGLE_LINE_CONTROL_RE.test(title)) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'title must be a single line without control characters.'
    );
  }

  const description = data.description.trim();
  if (
    description.length < AGENT_ISSUE_LIMITS.descriptionMin ||
    description.length > AGENT_ISSUE_LIMITS.descriptionMax
  ) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `description must be between ${AGENT_ISSUE_LIMITS.descriptionMin} and ${AGENT_ISSUE_LIMITS.descriptionMax} characters.`
    );
  }
  if (MULTILINE_CONTROL_RE.test(description)) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'description contains invalid control characters.'
    );
  }

  let cardSlug: string | undefined;
  if (data.cardSlug !== undefined) {
    const trimmed = data.cardSlug.trim();
    if (!trimmed || trimmed.length > AGENT_ISSUE_LIMITS.cardSlugMax || !IDENTIFIER_RE.test(trimmed)) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `cardSlug must be 1-${AGENT_ISSUE_LIMITS.cardSlugMax} characters using letters, numbers, ":", "_", or "-".`
      );
    }
    cardSlug = trimmed;
  }

  let benefitId: string | undefined;
  if (data.benefitId !== undefined) {
    const trimmed = data.benefitId.trim();
    if (!trimmed || trimmed.length > AGENT_ISSUE_LIMITS.benefitIdMax || !IDENTIFIER_RE.test(trimmed)) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `benefitId must be 1-${AGENT_ISSUE_LIMITS.benefitIdMax} characters using letters, numbers, ":", "_", or "-".`
      );
    }
    benefitId = trimmed;
  }

  let sourceContext: string | undefined;
  if (data.sourceContext !== undefined) {
    const trimmed = data.sourceContext.trim();
    if (!trimmed || trimmed.length > AGENT_ISSUE_LIMITS.sourceContextMax) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `sourceContext must be 1-${AGENT_ISSUE_LIMITS.sourceContextMax} characters when provided.`
      );
    }
    if (MULTILINE_CONTROL_RE.test(trimmed)) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        'sourceContext contains invalid control characters.'
      );
    }
    sourceContext = trimmed;
  }

  assertCleanField('title', title);
  assertCleanField('description', description);
  if (sourceContext !== undefined) {
    assertCleanField('sourceContext', sourceContext);
  }

  return {
    category: data.category,
    title,
    description,
    ...(cardSlug !== undefined ? { cardSlug } : {}),
    ...(benefitId !== undefined ? { benefitId } : {}),
    ...(sourceContext !== undefined ? { sourceContext } : {}),
  };
}

export async function reportAgentIssue(
  rawInput: unknown,
  deps: {
    submitIssue?: SubmitAgentIssueFn;
    actor: AuditActor;
    clientName?: string;
  }
): Promise<AgentIssueReceipt> {
  const validated = parseAgentIssueInput(rawInput);
  if (!deps.submitIssue) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Issue reporting requires a connected Perks Reminder Web account. Run "perks-reminder auth login" or open an issue at https://github.com/lifan-builds/perks-reminder/issues.'
    );
  }
  return deps.submitIssue(validated, {
    actor: deps.actor,
    ...(deps.clientName ? { clientName: deps.clientName } : {}),
  });
}
