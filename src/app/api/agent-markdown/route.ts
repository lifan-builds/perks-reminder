// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const dynamic = 'force-static';

const AGENT_MARKDOWN_HEADERS = {
  'Content-Type': 'text/markdown; charset=utf-8',
  Vary: 'Accept',
  'Content-Signal': 'ai-train=yes, search=yes, ai-input=yes',
  Link: '</onboarding.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby", </openapi.json>; rel="service-desc", </catalog.json>; rel="catalog"',
  'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
} as const;

async function readOnboardingMarkdown(): Promise<string> {
  const filePath = path.join(process.cwd(), 'public', 'onboarding.md');
  return readFile(filePath, 'utf8');
}

export async function GET(): Promise<Response> {
  const markdown = await readOnboardingMarkdown();
  return new Response(markdown, {
    status: 200,
    headers: AGENT_MARKDOWN_HEADERS,
  });
}

export async function HEAD(): Promise<Response> {
  return new Response(null, {
    status: 200,
    headers: AGENT_MARKDOWN_HEADERS,
  });
}
