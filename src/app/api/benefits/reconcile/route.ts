// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { extractTextFromPdfBuffer } from '@/lib/statement-reconciler/pdf-text';
import {
  extractTextFromScreenshot,
  isScreenshotMimeType,
} from '@/lib/statement-reconciler/vision-ocr';
import {
  applyStatementReconciliationClaims,
  previewStatementReconciliationForUser,
} from '@/lib/statement-reconciler/service';
import type { StatementSourceFormat } from '@/lib/statement-reconciler/types';

export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const applyRequestSchema = z.object({
  action: z.literal('apply'),
  claims: z
    .array(
      z.object({
        benefitStatusId: z.string().min(1),
        lines: z
          .array(
            z.object({
              lineFingerprint: z.string().min(8).max(128),
              postedDate: z.string().nullable(),
              description: z.string().min(1).max(500),
              amount: z.number().finite().positive(),
            })
          )
          .min(1)
          .max(100),
      })
    )
    .min(1)
    .max(100),
});

const jsonPreviewSchema = z.object({
  action: z.literal('preview').optional().default('preview'),
  text: z.string().min(1, 'Paste statement lines or upload a file to reconcile.').max(1_000_000),
  sourceFormat: z.enum(['csv', 'pdf', 'text', 'image']).optional(),
  fileName: z.string().max(255).nullable().optional(),
  playerFilter: z.string().max(50).nullable().optional(),
  creditCardId: z.string().max(64).nullable().optional(),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const userId = session.user.id;
  const contentType = request.headers.get('content-type') ?? '';

  try {
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      const pastedText = typeof formData.get('text') === 'string' ? (formData.get('text') as string) : '';
      const playerFilter =
        typeof formData.get('playerFilter') === 'string' ? (formData.get('playerFilter') as string) : null;
      const creditCardId =
        typeof formData.get('creditCardId') === 'string' && (formData.get('creditCardId') as string).trim()
          ? (formData.get('creditCardId') as string).trim()
          : null;

      let extractedText = pastedText.trim();
      let sourceFormat: StatementSourceFormat | undefined;
      let fileName: string | null = null;

      if (file && typeof (file as Blob).arrayBuffer === 'function' && (file as File).size > 0) {
        const uploadedFile = file as File;
        if (uploadedFile.size > MAX_UPLOAD_BYTES) {
          return NextResponse.json(
            { error: 'File exceeds 10 MB limit. Export a single statement PDF or CSV.' },
            { status: 400 }
          );
        }

        fileName = uploadedFile.name || null;
        const mime = uploadedFile.type || '';
        const buffer = Buffer.from(await uploadedFile.arrayBuffer());

        const isPdf =
          mime === 'application/pdf' ||
          Boolean(fileName && /\.pdf$/i.test(fileName)) ||
          buffer.subarray(0, 8).toString('latin1').includes('%PDF-');

        if (isPdf) {
          sourceFormat = 'pdf';
          const pdfText = extractTextFromPdfBuffer(buffer);
          if (!pdfText.trim() && !extractedText) {
            return NextResponse.json(
              {
                error:
                  'No selectable text streams were found in this PDF (it appears to be a scanned image). Export a CSV from your bank or copy/paste the statement rows.',
              },
              { status: 422 }
            );
          }
          extractedText = [pdfText, extractedText].filter(Boolean).join('\n');
        } else if (isScreenshotMimeType(mime, fileName)) {
          sourceFormat = 'image';
          const ocr = await extractTextFromScreenshot(buffer, mime);
          if (!ocr.ok) {
            if (!extractedText) {
              return NextResponse.json(
                { error: ocr.message, code: ocr.code },
                { status: ocr.code === 'VISION_UNCONFIGURED' ? 422 : 502 }
              );
            }
          } else {
            extractedText = [ocr.text, extractedText].filter(Boolean).join('\n');
          }
        } else {
          sourceFormat =
            mime.includes('csv') || (fileName && /\.(?:csv|tsv)$/i.test(fileName))
              ? 'csv'
              : 'text';
          extractedText = [buffer.toString('utf8'), extractedText].filter(Boolean).join('\n');
        }
      }

      if (!extractedText.trim()) {
        return NextResponse.json(
          { error: 'Upload a statement PDF/CSV or paste statement text to reconcile.' },
          { status: 400 }
        );
      }

      const preview = await previewStatementReconciliationForUser(prisma, {
        userId,
        text: extractedText,
        sourceFormat,
        fileName,
        playerFilter,
        creditCardId,
      });

      return NextResponse.json(preview, { status: 200 });
    }

    const body = await request.json();

    if (body?.action === 'apply') {
      const parsedApply = applyRequestSchema.safeParse(body);
      if (!parsedApply.success) {
        return NextResponse.json(
          { error: 'Invalid claim selection payload.' },
          { status: 400 }
        );
      }

      const applied = await applyStatementReconciliationClaims(prisma, {
        userId,
        claims: parsedApply.data.claims,
      });

      if (applied.updatedCount > 0) {
        revalidatePath('/benefits');
        revalidatePath('/');
      }

      return NextResponse.json(applied, { status: 200 });
    }

    const parsedPreview = jsonPreviewSchema.safeParse(body);
    if (!parsedPreview.success) {
      return NextResponse.json(
        { error: parsedPreview.error.errors[0]?.message || 'Invalid statement preview request.' },
        { status: 400 }
      );
    }

    const preview = await previewStatementReconciliationForUser(prisma, {
      userId,
      text: parsedPreview.data.text,
      sourceFormat: parsedPreview.data.sourceFormat,
      fileName: parsedPreview.data.fileName ?? null,
      playerFilter: parsedPreview.data.playerFilter ?? null,
      creditCardId: parsedPreview.data.creditCardId ?? null,
    });

    return NextResponse.json(preview, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Statement reconciliation failed.';
    if (message.includes('not found or permission denied')) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    if (message.includes('not a valid PDF')) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    console.error('Statement reconciliation API error:', error);
    return NextResponse.json(
      { error: 'Failed to process statement reconciliation.' },
      { status: 500 }
    );
  }
}
