// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

/**
 * Optional vision OCR adapter for statement screenshots when the deployment
 * explicitly configures OPENAI_API_KEY or GEMINI_API_KEY. Never required:
 * PDF, CSV, TSV, and pasted text run 100% locally with zero paid API dependency.
 */

export type ScreenshotOcrResult =
  | { ok: true; text: string; provider: 'gemini' | 'openai' }
  | { ok: false; code: 'VISION_UNCONFIGURED' | 'VISION_FAILED'; message: string };

const OCR_SYSTEM_PROMPT =
  'Extract all credit card statement header lines (account ending digits, card product, statement dates) and every transaction or statement credit row verbatim as plain text lines formatted "YYYY-MM-DD  DESCRIPTION  -$AMOUNT" for credits and "+$AMOUNT" for charges. Output plain text lines only, no markdown.';

export function isScreenshotMimeType(mimeType: string, fileName: string | null): boolean {
  if (/^image\/(?:png|jpeg|jpg|webp)$/i.test(mimeType.trim())) return true;
  if (fileName && /\.(?:png|jpe?g|webp)$/i.test(fileName.trim())) return true;
  return false;
}

export function resolveScreenshotMimeType(
  mimeType: string,
  fileName?: string | null,
  imageBytes?: Buffer
): 'image/png' | 'image/jpeg' | 'image/webp' {
  const cleanMime = mimeType.trim().toLowerCase();
  if (cleanMime === 'image/jpeg' || cleanMime === 'image/jpg') {
    return 'image/jpeg';
  }
  if (cleanMime === 'image/png') {
    return 'image/png';
  }
  if (cleanMime === 'image/webp') {
    return 'image/webp';
  }

  if (fileName) {
    const cleanName = fileName.trim();
    if (/\.jpe?g$/i.test(cleanName)) return 'image/jpeg';
    if (/\.webp$/i.test(cleanName)) return 'image/webp';
    if (/\.png$/i.test(cleanName)) return 'image/png';
  }

  if (imageBytes && imageBytes.length >= 12) {
    if (imageBytes[0] === 0xff && imageBytes[1] === 0xd8 && imageBytes[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      imageBytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
      imageBytes.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }
  } else if (
    imageBytes &&
    imageBytes.length >= 3 &&
    imageBytes[0] === 0xff &&
    imageBytes[1] === 0xd8 &&
    imageBytes[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  return 'image/png';
}

export async function extractTextFromScreenshot(
  imageBytes: Buffer,
  mimeType: string,
  fileName?: string | null
): Promise<ScreenshotOcrResult> {
  const geminiKey =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    '';
  const openaiKey = process.env.OPENAI_API_KEY?.trim() || '';

  if (!geminiKey && !openaiKey) {
    return {
      ok: false,
      code: 'VISION_UNCONFIGURED',
      message:
        'Screenshot OCR is not configured on this server (zero paid API mode). Upload a statement PDF or CSV, or copy text directly from your screenshot using Live Text and paste it below.',
    };
  }

  const normalizedMime = resolveScreenshotMimeType(mimeType, fileName, imageBytes);
  const base64Data = imageBytes.toString('base64');

  if (geminiKey) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: OCR_SYSTEM_PROMPT },
                  { inline_data: { mime_type: normalizedMime, data: base64Data } },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(20_000),
        }
      );
      if (!response.ok) {
        return {
          ok: false,
          code: 'VISION_FAILED',
          message: `Screenshot OCR request failed (HTTP ${response.status}). Upload a PDF/CSV or paste statement text instead.`,
        };
      }
      const payload = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text =
        payload.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? '')
          .join('\n')
          .trim() ?? '';
      if (!text) {
        return {
          ok: false,
          code: 'VISION_FAILED',
          message: 'No readable statement rows were found in this image.',
        };
      }
      return { ok: true, text, provider: 'gemini' };
    } catch {
      return {
        ok: false,
        code: 'VISION_FAILED',
        message: 'Screenshot OCR timed out or could not reach the vision endpoint. Upload a PDF/CSV or paste statement text instead.',
      };
    }
  }

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0,
        messages: [
          { role: 'system', content: OCR_SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              {
                type: 'image_url',
                image_url: { url: `data:${normalizedMime};base64,${base64Data}` },
              },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      return {
        ok: false,
        code: 'VISION_FAILED',
        message: `Screenshot OCR request failed (HTTP ${response.status}). Upload a PDF/CSV or paste statement text instead.`,
      };
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = payload.choices?.[0]?.message?.content?.trim() ?? '';
    if (!text) {
      return {
        ok: false,
        code: 'VISION_FAILED',
        message: 'No readable statement rows were found in this image.',
      };
    }
    return { ok: true, text, provider: 'openai' };
  } catch {
    return {
      ok: false,
      code: 'VISION_FAILED',
      message: 'Screenshot OCR timed out or could not reach the vision endpoint. Upload a PDF/CSV or paste statement text instead.',
    };
  }
}
