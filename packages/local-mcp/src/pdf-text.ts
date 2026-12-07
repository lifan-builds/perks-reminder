// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { inflateRawSync, inflateSync } from 'node:zlib';

/**
 * Deterministic, zero-dependency PDF text extractor built on Node's native zlib.
 * Decodes FlateDecode and uncompressed PDF content streams with strict memory/stream
 * caps, resolves per-font ToUnicode CMap glyph tables, and reconstructs horizontal
 * statement rows from BT..ET text positioning operators (Tf, Tm, Td, TD, T*, Tj, TJ, ', ").
 */

export const MAX_PDF_STREAM_DECOMPRESSED_BYTES = 4 * 1024 * 1024; // 4 MB per stream
export const MAX_PDF_TOTAL_DECOMPRESSED_BYTES = 16 * 1024 * 1024; // 16 MB cumulative
export const MAX_PDF_STREAMS = 500;

interface TextFragment {
  x: number;
  y: number;
  text: string;
}

interface FontCMap {
  cmap: Map<number, string>;
  codeLengths: Set<number>;
}

const EMPTY_CMAP: FontCMap = {
  cmap: new Map<number, string>(),
  codeLengths: new Set<number>(),
};

function isBufferTooLargeError(err: unknown): boolean {
  return (err as NodeJS.ErrnoException | undefined)?.code === 'ERR_BUFFER_TOO_LARGE';
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Audit 3 M7: Reverse PDF /DecodeParms /Predictor (TIFF Predictor 2 and PNG Predictors 10–15)
 * commonly applied to xref/object/content FlateDecode streams.
 */
function applyPdfPredictor(decoded: Buffer, dictHeader: string): Buffer {
  const predictorMatch = /\/Predictor\s+(\d+)/.exec(dictHeader);
  const predictor = predictorMatch ? Number.parseInt(predictorMatch[1], 10) : 1;
  if (predictor <= 1) return decoded;

  const columnsMatch = /\/Columns\s+(\d+)/.exec(dictHeader);
  const colorsMatch = /\/Colors\s+(\d+)/.exec(dictHeader);
  const bpcMatch = /\/BitsPerComponent\s+(\d+)/.exec(dictHeader);

  const columns = columnsMatch ? Math.max(1, Number.parseInt(columnsMatch[1], 10)) : 1;
  const colors = colorsMatch ? Math.max(1, Number.parseInt(colorsMatch[1], 10)) : 1;
  const bitsPerComponent = bpcMatch ? Math.max(1, Number.parseInt(bpcMatch[1], 10)) : 8;

  // TIFF Predictor 2 (horizontal differencing, 8-bit components)
  if (predictor === 2) {
    if (bitsPerComponent !== 8) return decoded;
    const rowBytes = columns * colors;
    if (rowBytes <= 0 || decoded.length % rowBytes !== 0) return decoded;
    const out = Buffer.from(decoded);
    for (let offset = 0; offset < out.length; offset += rowBytes) {
      for (let i = colors; i < rowBytes; i += 1) {
        out[offset + i] = (out[offset + i] + out[offset + i - colors]) & 0xff;
      }
    }
    return out;
  }

  // PNG Predictors 10–15: each row starts with a 1-byte PNG filter type (0..4)
  if (predictor >= 10 && predictor <= 15) {
    const bpp = Math.max(1, Math.ceil((colors * bitsPerComponent) / 8));
    const rowBytes = Math.ceil((columns * colors * bitsPerComponent) / 8);
    const stride = rowBytes + 1;
    if (rowBytes <= 0 || decoded.length === 0 || decoded.length % stride !== 0) {
      return decoded;
    }

    const rowCount = decoded.length / stride;
    const out = Buffer.allocUnsafe(rowCount * rowBytes);

    for (let row = 0; row < rowCount; row += 1) {
      const srcOffset = row * stride;
      const dstOffset = row * rowBytes;
      const filterType = decoded[srcOffset];
      const prevOffset = dstOffset - rowBytes;

      for (let i = 0; i < rowBytes; i += 1) {
        const rawByte = decoded[srcOffset + 1 + i];
        const left = i >= bpp ? out[dstOffset + i - bpp] : 0;
        const up = row > 0 ? out[prevOffset + i] : 0;
        const upLeft = row > 0 && i >= bpp ? out[prevOffset + i - bpp] : 0;

        let val: number;
        switch (filterType) {
          case 0: // None
            val = rawByte;
            break;
          case 1: // Sub
            val = (rawByte + left) & 0xff;
            break;
          case 2: // Up
            val = (rawByte + up) & 0xff;
            break;
          case 3: // Average
            val = (rawByte + ((left + up) >> 1)) & 0xff;
            break;
          case 4: // Paeth
            val = (rawByte + paethPredictor(left, up, upLeft)) & 0xff;
            break;
          default:
            return decoded;
        }
        out[dstOffset + i] = val;
      }
    }
    return out;
  }

  return decoded;
}

function tryDecompressStream(
  rawBytes: Buffer,
  dictHeader: string,
  maxOutputLength: number
): Buffer | null {
  if (maxOutputLength <= 0) return null;

  const isFlate = /\/FlateDecode\b|\/Fl\b/.test(dictHeader);
  if (!isFlate) {
    // Reject image/font binary streams that are not text or CMap streams
    if (/\/Subtype\s*\/Image\b|\/Length1\b|\/Subtype\s*\/Type1C\b/.test(dictHeader)) {
      return null;
    }
    if (rawBytes.length > maxOutputLength) {
      return null;
    }
    return rawBytes;
  }

  // Trim leading CR/LF around compressed payload if present
  let slice = rawBytes;
  if (slice.length > 0 && slice[0] === 0x0d && slice[1] === 0x0a) {
    slice = slice.subarray(2);
  } else if (slice.length > 0 && slice[0] === 0x0a) {
    slice = slice.subarray(1);
  }

  for (const candidate of [
    slice,
    slice.subarray(0, Math.max(0, slice.length - 1)),
    slice.subarray(0, Math.max(0, slice.length - 2)),
  ]) {
    if (candidate.length === 0) continue;
    try {
      return applyPdfPredictor(inflateSync(candidate, { maxOutputLength }), dictHeader);
    } catch (err) {
      if (isBufferTooLargeError(err)) {
        return null;
      }
      try {
        return applyPdfPredictor(inflateRawSync(candidate, { maxOutputLength }), dictHeader);
      } catch (rawErr) {
        if (isBufferTooLargeError(rawErr)) {
          return null;
        }
      }
    }
  }
  return null;
}

export function decodeHexToUnicode(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  if (!clean) return '';
  if (clean.length % 4 === 0) {
    let out = '';
    for (let i = 0; i < clean.length; i += 4) {
      const code = parseInt(clean.slice(i, i + 4), 16);
      if (!Number.isNaN(code) && code > 0) {
        out += String.fromCharCode(code);
      }
    }
    return out;
  }
  let out = '';
  for (let i = 0; i < clean.length; i += 2) {
    const code = parseInt(clean.slice(i, i + 2), 16);
    if (!Number.isNaN(code) && code > 0) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function parseToUnicodeCMap(content: string): FontCMap | null {
  if (
    !content.includes('begincmap') &&
    !content.includes('beginbfchar') &&
    !content.includes('beginbfrange')
  ) {
    return null;
  }

  const cmap = new Map<number, string>();
  const codeLengths = new Set<number>();

  const bfcharBlocks = content.matchAll(/beginbfchar([\s\S]*?)endbfchar/g);
  for (const block of bfcharBlocks) {
    const pairs = block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g);
    for (const pair of pairs) {
      const srcHex = pair[1];
      const dstHex = pair[2];
      codeLengths.add(srcHex.length);
      const srcCode = parseInt(srcHex, 16);
      const decoded = decodeHexToUnicode(dstHex);
      if (!Number.isNaN(srcCode) && decoded) {
        cmap.set(srcCode, decoded);
      }
    }
  }

  const bfrangeBlocks = content.matchAll(/beginbfrange([\s\S]*?)endbfrange/g);
  for (const block of bfrangeBlocks) {
    const directRanges = block[1].matchAll(
      /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g
    );
    for (const range of directRanges) {
      const startHex = range[1];
      const start = parseInt(startHex, 16);
      const end = parseInt(range[2], 16);
      const targetHex = range[3].replace(/[^0-9a-fA-F]/g, '');
      codeLengths.add(startHex.length);
      if (Number.isNaN(start) || Number.isNaN(end) || !targetHex) continue;

      // ISO 32000-1 §9.10.3: in multi-codepoint or UTF-16BE bfrange targets,
      // only the trailing code unit increments across the range.
      const tailLen = targetHex.length > 4 ? 4 : targetHex.length;
      const prefixHex = targetHex.slice(0, targetHex.length - tailLen);
      const tailHex = targetHex.slice(targetHex.length - tailLen);
      const tailStart = parseInt(tailHex, 16);
      if (Number.isNaN(tailStart)) continue;
      const maxTailValue = tailLen <= 2 ? 0xff : 0xffff;

      const limit = Math.min(end, start + 1024);
      for (let code = start; code <= limit; code++) {
        const nextTail = tailStart + (code - start);
        if (nextTail > maxTailValue) break;
        const stepHex = prefixHex + nextTail.toString(16).padStart(tailLen, '0');
        const decoded = decodeHexToUnicode(stepHex);
        if (decoded) {
          cmap.set(code, decoded);
        }
      }
    }

    const arrayRanges = block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\[([\s\S]*?)\]/g);
    for (const range of arrayRanges) {
      const startHex = range[1];
      const start = parseInt(startHex, 16);
      const end = parseInt(range[2], 16);
      codeLengths.add(startHex.length);
      if (Number.isNaN(start) || Number.isNaN(end)) continue;
      const targets = [...range[3].matchAll(/<([0-9a-fA-F]+)>/g)].map((m) => m[1]);
      for (let idx = 0; idx < targets.length && start + idx <= end; idx++) {
        const decoded = decodeHexToUnicode(targets[idx]);
        if (decoded) {
          cmap.set(start + idx, decoded);
        }
      }
    }
  }

  return { cmap, codeLengths };
}

export function decodePdfLiteralString(raw: string, cmap: Map<number, string>): string {
  const bytes: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\') {
      const next = raw[i + 1];
      if (next === undefined) break;
      if (next === 'n') { bytes.push(10); i++; }
      else if (next === 'r') { bytes.push(13); i++; }
      else if (next === 't') { bytes.push(9); i++; }
      else if (next === 'b') { bytes.push(8); i++; }
      else if (next === 'f') { bytes.push(12); i++; }
      else if (next === '(' || next === ')' || next === '\\') { bytes.push(next.charCodeAt(0)); i++; }
      else if (next === '\r' || next === '\n') {
        if (next === '\r' && raw[i + 2] === '\n') i += 2;
        else i += 1;
      } else if (next >= '0' && next <= '7') {
        let octal = next;
        if (raw[i + 2] >= '0' && raw[i + 2] <= '7') octal += raw[i + 2];
        if (raw[i + 3] >= '0' && raw[i + 3] <= '7') octal += raw[i + 3];
        bytes.push(parseInt(octal, 8) & 0xff);
        i += octal.length;
      } else {
        bytes.push(next.charCodeAt(0));
        i++;
      }
    } else {
      bytes.push(ch.charCodeAt(0) & 0xff);
    }
  }

  // UTF-16BE BOM inside literal string
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return out;
  }

  let out = '';
  for (const byte of bytes) {
    // Check the active font's ToUnicode CMap first because subsetted fonts frequently
    // remap glyph IDs in the 0x20-0x7E range to arbitrary Unicode characters.
    if (cmap.has(byte)) {
      out += cmap.get(byte);
    } else if (byte >= 32 && byte <= 126) {
      out += String.fromCharCode(byte);
    } else if (byte === 9 || byte === 10 || byte === 13) {
      out += ' ';
    } else if (byte >= 160) {
      out += String.fromCharCode(byte);
    }
  }
  return out;
}

function decodePdfHexString(hex: string, cmap: Map<number, string>, codeLengths: Set<number>): string {
  const clean = hex.replace(/\s+/g, '');
  if (!clean) return '';

  if (/^feff/i.test(clean) && clean.length >= 8) {
    return decodeHexToUnicode(clean.slice(4));
  }

  const preferFourHex = codeLengths.has(4) && !codeLengths.has(2) && clean.length % 4 === 0;
  const step = preferFourHex ? 4 : 2;
  let out = '';
  for (let i = 0; i < clean.length; i += step) {
    const chunk = clean.slice(i, i + step);
    const padded = chunk.length < step ? chunk.padEnd(step, '0') : chunk;
    const code = parseInt(padded, 16);
    if (Number.isNaN(code)) continue;
    if (cmap.has(code)) {
      out += cmap.get(code);
    } else if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    } else if (code >= 160 && code <= 255) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function readParenthesized(src: string, startIndex: number): { value: string; nextIndex: number } {
  let depth = 0;
  let i = startIndex;
  let inner = '';
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') {
      inner += ch + (src[i + 1] ?? '');
      i += 2;
      continue;
    }
    if (ch === '(') {
      if (depth > 0) inner += ch;
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0) {
        return { value: inner, nextIndex: i + 1 };
      }
      inner += ch;
    } else if (depth > 0) {
      inner += ch;
    }
    i++;
  }
  return { value: inner, nextIndex: i };
}

interface FontStateTracker {
  activeFontName: string | null;
  stack: Array<string | null>;
}

function updateFontStateOutsideTextBlock(segment: string, state: FontStateTracker): void {
  // Track q, Q, and "/FontName size Tf" outside BT..ET blocks.
  const tokenRe = /\/([A-Za-z0-9_.+-]+)\s+[+-]?(?:\d+\.?\d*|\.\d+)\s+Tf\b|\b([qQ])\b/g;
  for (const match of segment.matchAll(tokenRe)) {
    if (match[1]) {
      state.activeFontName = match[1];
    } else if (match[2] === 'q') {
      state.stack.push(state.activeFontName);
    } else if (match[2] === 'Q') {
      state.activeFontName = state.stack.pop() ?? state.activeFontName;
    }
  }
}

function extractTextFromBtBlock(
  btContent: string,
  fontState: FontStateTracker,
  resolveFontCmap: (fontName: string | null) => FontCMap
): TextFragment[] {
  const fragments: TextFragment[] = [];
  let x = 0;
  let y = 0;
  let lineX = 0;
  let lineY = 0;
  let leading = 12;

  type Token =
    | { kind: 'str'; raw: string }
    | { kind: 'hex'; raw: string }
    | { kind: 'arr'; raw: string }
    | { kind: 'name'; value: string }
    | { kind: 'num'; value: number }
    | { kind: 'op'; name: string };

  const tokens: Token[] = [];
  let i = 0;
  while (i < btContent.length) {
    const ch = btContent[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '%') {
      while (i < btContent.length && btContent[i] !== '\n' && btContent[i] !== '\r') i++;
      continue;
    }
    if (ch === '(') {
      const parsed = readParenthesized(btContent, i);
      tokens.push({ kind: 'str', raw: parsed.value });
      i = parsed.nextIndex;
      continue;
    }
    if (ch === '<' && btContent[i + 1] !== '<') {
      const end = btContent.indexOf('>', i + 1);
      if (end === -1) break;
      tokens.push({ kind: 'hex', raw: btContent.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (ch === '<' && btContent[i + 1] === '<') {
      // Skip inline dictionary delimiters inside marked-content operators (BDC)
      i += 2;
      continue;
    }
    if (ch === '>' && btContent[i + 1] === '>') {
      i += 2;
      continue;
    }
    if (ch === '[') {
      let j = i + 1;
      let bracketDepth = 1;
      while (j < btContent.length && bracketDepth > 0) {
        if (btContent[j] === '(') {
          j = readParenthesized(btContent, j).nextIndex;
          continue;
        }
        if (btContent[j] === '[') bracketDepth++;
        else if (btContent[j] === ']') bracketDepth--;
        j++;
      }
      tokens.push({ kind: 'arr', raw: btContent.slice(i + 1, Math.max(i + 1, j - 1)) });
      i = j;
      continue;
    }
    if (ch === '/') {
      let j = i + 1;
      while (j < btContent.length && !/[\s()<>[\]{}/%]/.test(btContent[j])) j++;
      tokens.push({ kind: 'name', value: btContent.slice(i + 1, j) });
      i = j;
      continue;
    }
    let j = i;
    while (j < btContent.length && !/[\s()<>[\]{}/%]/.test(btContent[j])) j++;
    if (j === i) {
      i++;
      continue;
    }
    const word = btContent.slice(i, j);
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word)) {
      tokens.push({ kind: 'num', value: parseFloat(word) });
    } else if (word) {
      tokens.push({ kind: 'op', name: word });
    }
    i = j;
  }

  const operandStack: Token[] = [];
  const pushFragment = (text: string) => {
    const cleaned = text.replace(/\u0000/g, '');
    if (!cleaned.trim()) return;
    fragments.push({ x, y, text: cleaned });
    x += cleaned.length * 4.5;
  };

  const decodeTjArray = (arrSrc: string, activeCmap: FontCMap): string => {
    let out = '';
    let idx = 0;
    while (idx < arrSrc.length) {
      const c = arrSrc[idx];
      if (/\s/.test(c)) {
        idx++;
        continue;
      }
      if (c === '(') {
        const parsed = readParenthesized(arrSrc, idx);
        out += decodePdfLiteralString(parsed.value, activeCmap.cmap);
        idx = parsed.nextIndex;
        continue;
      }
      if (c === '<') {
        const end = arrSrc.indexOf('>', idx + 1);
        if (end === -1) break;
        out += decodePdfHexString(arrSrc.slice(idx + 1, end), activeCmap.cmap, activeCmap.codeLengths);
        idx = end + 1;
        continue;
      }
      let end = idx;
      while (end < arrSrc.length && !/[\s()<>[\]]/.test(arrSrc[end])) end++;
      const num = parseFloat(arrSrc.slice(idx, end));
      if (!Number.isNaN(num) && num < -130 && out.length > 0 && !out.endsWith(' ')) {
        out += ' ';
      }
      idx = end;
    }
    return out;
  };

  for (const token of tokens) {
    if (token.kind !== 'op') {
      operandStack.push(token);
      continue;
    }

    switch (token.name) {
      case 'q': {
        fontState.stack.push(fontState.activeFontName);
        break;
      }
      case 'Q': {
        fontState.activeFontName = fontState.stack.pop() ?? fontState.activeFontName;
        break;
      }
      case 'Tf': {
        for (let idx = operandStack.length - 1; idx >= 0; idx--) {
          const item = operandStack[idx];
          if (item.kind === 'name') {
            fontState.activeFontName = item.value;
            break;
          }
        }
        break;
      }
      case 'Tm': {
        if (operandStack.length >= 6) {
          const f = operandStack[operandStack.length - 1];
          const e = operandStack[operandStack.length - 2];
          if (e.kind === 'num' && f.kind === 'num') {
            lineX = e.value;
            lineY = f.value;
            x = lineX;
            y = lineY;
          }
        }
        break;
      }
      case 'Td':
      case 'TD': {
        if (operandStack.length >= 2) {
          const ty = operandStack[operandStack.length - 1];
          const tx = operandStack[operandStack.length - 2];
          if (tx.kind === 'num' && ty.kind === 'num') {
            if (token.name === 'TD') leading = -ty.value;
            lineX += tx.value;
            lineY += ty.value;
            x = lineX;
            y = lineY;
          }
        }
        break;
      }
      case 'TL': {
        const tl = operandStack[operandStack.length - 1];
        if (tl?.kind === 'num') leading = tl.value;
        break;
      }
      case 'T*': {
        lineY -= leading || 12;
        x = lineX;
        y = lineY;
        break;
      }
      case 'Tj':
      case 'TJ': {
        const activeCmap = resolveFontCmap(fontState.activeFontName);
        const arg = operandStack[operandStack.length - 1];
        if (arg?.kind === 'str') {
          pushFragment(decodePdfLiteralString(arg.raw, activeCmap.cmap));
        } else if (arg?.kind === 'hex') {
          pushFragment(decodePdfHexString(arg.raw, activeCmap.cmap, activeCmap.codeLengths));
        } else if (arg?.kind === 'arr') {
          pushFragment(decodeTjArray(arg.raw, activeCmap));
        }
        break;
      }
      case "'":
      case '"': {
        lineY -= leading || 12;
        x = lineX;
        y = lineY;
        const activeCmap = resolveFontCmap(fontState.activeFontName);
        const arg = operandStack[operandStack.length - 1];
        if (arg?.kind === 'str') {
          pushFragment(decodePdfLiteralString(arg.raw, activeCmap.cmap));
        } else if (arg?.kind === 'hex') {
          pushFragment(decodePdfHexString(arg.raw, activeCmap.cmap, activeCmap.codeLengths));
        }
        break;
      }
      default:
        break;
    }

    operandStack.length = 0;
  }

  return fragments;
}

function reconstructLinesFromFragments(fragments: TextFragment[]): string[] {
  if (fragments.length === 0) return [];
  const rows: Array<{ y: number; items: TextFragment[] }> = [];

  for (const frag of fragments) {
    const matchingRow = rows.find((row) => Math.abs(row.y - frag.y) <= 2.5);
    if (matchingRow) {
      matchingRow.items.push(frag);
    } else {
      rows.push({ y: frag.y, items: [frag] });
    }
  }

  rows.sort((a, b) => b.y - a.y);

  return rows
    .map((row) => {
      const sorted = [...row.items].sort((a, b) => a.x - b.x);
      let line = '';
      let prevEnd = -Infinity;
      for (const item of sorted) {
        if (line.length > 0 && item.x - prevEnd > 2 && !line.endsWith(' ') && !item.text.startsWith(' ')) {
          line += ' ';
        }
        line += item.text;
        prevEnd = item.x + item.text.length * 4.2;
      }
      return line.replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean);
}

function findEnclosingObjId(nonStreamText: string): number | null {
  let lastObjId: number | null = null;
  for (const match of nonStreamText.matchAll(/(?:^|[\s\r\n])(\d+)\s+\d+\s+obj\b/g)) {
    lastObjId = parseInt(match[1], 10);
  }
  return lastObjId;
}

function parseFontResourceEntries(
  dictBlock: string,
  fontObjToCmap: Map<number, FontCMap | null>,
  out: Map<string, FontCMap | null>
): void {
  for (const match of dictBlock.matchAll(/\/([A-Za-z0-9_.+-]+)\s+(\d+)\s+\d+\s+R\b/g)) {
    const fontName = match[1];
    const fontObjId = parseInt(match[2], 10);
    out.set(fontName, fontObjToCmap.get(fontObjId) ?? null);
  }
}

function extractFontsFromDictText(
  dictText: string,
  objDictById: Map<number, string>,
  fontObjToCmap: Map<number, FontCMap | null>,
  out: Map<string, FontCMap | null>,
  visited = new Set<number>()
): void {
  // Inline /Font << /F1 10 0 R /F2 11 0 R >>
  for (const inlineFont of dictText.matchAll(/\/Font\s*<<([\s\S]*?)>>/g)) {
    parseFontResourceEntries(inlineFont[1], fontObjToCmap, out);
  }
  // Indirect /Font 15 0 R
  for (const indirectFont of dictText.matchAll(/\/Font\s+(\d+)\s+\d+\s+R\b/g)) {
    const refId = parseInt(indirectFont[1], 10);
    const refDict = objDictById.get(refId);
    if (refDict) {
      parseFontResourceEntries(refDict, fontObjToCmap, out);
    }
  }
  // Indirect /Resources 6 0 R
  for (const indirectRes of dictText.matchAll(/\/Resources\s+(\d+)\s+\d+\s+R\b/g)) {
    const resId = parseInt(indirectRes[1], 10);
    if (visited.has(resId)) continue;
    visited.add(resId);
    const resDict = objDictById.get(resId);
    if (resDict) {
      extractFontsFromDictText(resDict, objDictById, fontObjToCmap, out, visited);
    }
  }
}

export function extractTextFromPdfBuffer(pdfBuffer: Buffer): string {
  const headerProbe = pdfBuffer.subarray(0, Math.min(pdfBuffer.length, 64)).toString('latin1');
  if (!headerProbe.includes('%PDF-')) {
    throw new Error('Uploaded file is not a valid PDF document.');
  }

  const rawLatin1 = pdfBuffer.toString('latin1');
  const objDictById = new Map<number, string>();
  const nonStreamSegments: string[] = [];
  const cmapByObjId = new Map<number, FontCMap>();
  const allCmaps: FontCMap[] = [];
  const contentStreams: Array<{ objId: number | null; content: string }> = [];

  let cursor = 0;
  let streamsProcessed = 0;
  let totalDecompressedBytes = 0;

  while (cursor < rawLatin1.length) {
    const streamMarker = rawLatin1.indexOf('stream', cursor);
    if (streamMarker === -1) {
      nonStreamSegments.push(rawLatin1.slice(cursor));
      break;
    }

    // Must not be 'endstream'
    if (streamMarker >= 3 && rawLatin1.slice(streamMarker - 3, streamMarker) === 'end') {
      nonStreamSegments.push(rawLatin1.slice(cursor, streamMarker + 6));
      cursor = streamMarker + 6;
      continue;
    }

    let dataStart = streamMarker + 6;
    if (rawLatin1[dataStart] === '\r' && rawLatin1[dataStart + 1] === '\n') {
      dataStart += 2;
    } else if (rawLatin1[dataStart] === '\n' || rawLatin1[dataStart] === '\r') {
      dataStart += 1;
    } else {
      nonStreamSegments.push(rawLatin1.slice(cursor, streamMarker + 6));
      cursor = streamMarker + 6;
      continue;
    }

    const endStream = rawLatin1.indexOf('endstream', dataStart);
    if (endStream === -1) {
      nonStreamSegments.push(rawLatin1.slice(cursor, streamMarker));
      break;
    }

    const preStreamSegment = rawLatin1.slice(cursor, streamMarker);
    nonStreamSegments.push(preStreamSegment);

    if (
      streamsProcessed < MAX_PDF_STREAMS &&
      totalDecompressedBytes < MAX_PDF_TOTAL_DECOMPRESSED_BYTES
    ) {
      streamsProcessed += 1;
      // Audit 3 M7: Scan back to enclosing `obj` boundary (capped at 16 KB) so large
      // inline Font/Resource/DecodeParms dictionaries aren't truncated at 1 KB.
      const maxDictLookback = Math.max(0, streamMarker - 16384);
      const lastObjIdx = rawLatin1.lastIndexOf(' obj', streamMarker);
      let dictWindowStart = maxDictLookback;
      if (lastObjIdx >= maxDictLookback) {
        const lineStart = rawLatin1.lastIndexOf('\n', lastObjIdx);
        dictWindowStart = Math.max(maxDictLookback, lineStart >= 0 ? lineStart + 1 : lastObjIdx - 16);
      }
      const dictHeader = rawLatin1.slice(dictWindowStart, streamMarker);
      const objId = findEnclosingObjId(dictHeader);
      if (objId !== null) {
        objDictById.set(objId, dictHeader);
      }

      const remainingBudget = Math.min(
        MAX_PDF_STREAM_DECOMPRESSED_BYTES,
        MAX_PDF_TOTAL_DECOMPRESSED_BYTES - totalDecompressedBytes
      );
      const rawStreamBytes = pdfBuffer.subarray(dataStart, endStream);
      const decoded = tryDecompressStream(rawStreamBytes, dictHeader, remainingBudget);
      if (decoded && decoded.length > 0) {
        totalDecompressedBytes += decoded.length;
        const content = decoded.toString('latin1');
        const parsedCmap = parseToUnicodeCMap(content);
        if (parsedCmap) {
          allCmaps.push(parsedCmap);
          if (objId !== null) {
            cmapByObjId.set(objId, parsedCmap);
          }
        } else {
          contentStreams.push({ objId, content });
        }
      }
    }

    cursor = endStream + 9;
  }

  // Parse non-stream indirect object dictionaries (Font, Resources, Page)
  const combinedNonStream = nonStreamSegments.join('\n');
  for (const match of combinedNonStream.matchAll(/(?:^|[\s\r\n])(\d+)\s+\d+\s+obj\b([\s\S]*?)\bendobj\b/g)) {
    const objId = parseInt(match[1], 10);
    if (!objDictById.has(objId)) {
      objDictById.set(objId, match[2]);
    }
  }
  // Also decode ObjStm (PDF 1.5+ object streams) dictionaries if present
  for (const cs of contentStreams) {
    if (cs.objId !== null && /\/Type\s*\/ObjStm\b/.test(objDictById.get(cs.objId) ?? '')) {
      const firstMatch = /\/First\s+(\d+)/.exec(objDictById.get(cs.objId) ?? '');
      const firstOffset = firstMatch ? parseInt(firstMatch[1], 10) : 0;
      if (firstOffset > 0 && firstOffset < cs.content.length) {
        const headerPairs = [...cs.content.slice(0, firstOffset).matchAll(/(\d+)\s+(\d+)/g)];
        const body = cs.content.slice(firstOffset);
        for (let idx = 0; idx < headerPairs.length; idx++) {
          const embeddedObjId = parseInt(headerPairs[idx][1], 10);
          const relStart = parseInt(headerPairs[idx][2], 10);
          const relEnd =
            idx + 1 < headerPairs.length ? parseInt(headerPairs[idx + 1][2], 10) : body.length;
          if (!objDictById.has(embeddedObjId) && relStart >= 0 && relEnd > relStart) {
            objDictById.set(embeddedObjId, body.slice(relStart, relEnd));
          }
        }
      }
    }
  }

  // Map Font object IDs -> their ToUnicode CMap (or null for standard-encoded fonts)
  const fontObjToCmap = new Map<number, FontCMap | null>();
  for (const [objId, dict] of objDictById) {
    const toUnicodeMatch = /\/ToUnicode\s+(\d+)\s+\d+\s+R\b/.exec(dict);
    if (toUnicodeMatch) {
      const cmapObjId = parseInt(toUnicodeMatch[1], 10);
      fontObjToCmap.set(objId, cmapByObjId.get(cmapObjId) ?? EMPTY_CMAP);
    } else if (
      /\/Type\s*\/Font\b|\/Subtype\s*\/(?:Type0|Type1|TrueType|MMType1|Type3|CIDFontType[02])\b/.test(
        dict
      )
    ) {
      fontObjToCmap.set(objId, null);
    }
  }

  // Build per-page content-stream -> Font resource map + document-wide fallback map
  const docFontMap = new Map<string, FontCMap | null>();
  const pageFontMapByContentObj = new Map<number, Map<string, FontCMap | null>>();

  for (const [, dict] of objDictById) {
    extractFontsFromDictText(dict, objDictById, fontObjToCmap, docFontMap);
    if (/\/Type\s*\/Page\b(?!s)/.test(dict)) {
      const pageFonts = new Map<string, FontCMap | null>();
      extractFontsFromDictText(dict, objDictById, fontObjToCmap, pageFonts);
      if (pageFonts.size > 0) {
        const arrayContents = /\/Contents\s*\[([^\]]*)\]/.exec(dict);
        if (arrayContents) {
          for (const ref of arrayContents[1].matchAll(/(\d+)\s+\d+\s+R\b/g)) {
            pageFontMapByContentObj.set(parseInt(ref[1], 10), pageFonts);
          }
        } else {
          const singleContents = /\/Contents\s+(\d+)\s+\d+\s+R\b/.exec(dict);
          if (singleContents) {
            pageFontMapByContentObj.set(parseInt(singleContents[1], 10), pageFonts);
          }
        }
      }
    }
  }

  // Fallback CMap ONLY for minimal synthetic PDFs that contain no /Font dictionaries at all
  let unscopedFallbackCmap: FontCMap = EMPTY_CMAP;
  if (docFontMap.size === 0 && fontObjToCmap.size === 0 && allCmaps.length > 0) {
    const mergedMap = new Map<number, string>();
    const mergedLengths = new Set<number>();
    for (const entry of allCmaps) {
      for (const [k, v] of entry.cmap) mergedMap.set(k, v);
      for (const len of entry.codeLengths) mergedLengths.add(len);
    }
    unscopedFallbackCmap = { cmap: mergedMap, codeLengths: mergedLengths };
  }

  const allLines: string[] = [];
  for (const { objId, content } of contentStreams) {
    if (!content.includes('BT')) continue;
    const fontMap = (objId !== null ? pageFontMapByContentObj.get(objId) : undefined) ?? docFontMap;
    const resolveFontCmap = (fontName: string | null): FontCMap => {
      if (fontName && fontMap.has(fontName)) {
        return fontMap.get(fontName) ?? EMPTY_CMAP;
      }
      if (!fontName && fontMap.size === 0) {
        return unscopedFallbackCmap;
      }
      return EMPTY_CMAP;
    };

    const fontState: FontStateTracker = { activeFontName: null, stack: [] };
    const pageFragments: TextFragment[] = [];
    let lastEnd = 0;

    for (const block of content.matchAll(/\bBT\b([\s\S]*?)\bET\b/g)) {
      const btStart = block.index ?? lastEnd;
      if (btStart > lastEnd) {
        updateFontStateOutsideTextBlock(content.slice(lastEnd, btStart), fontState);
      }
      pageFragments.push(...extractTextFromBtBlock(block[1], fontState, resolveFontCmap));
      lastEnd = btStart + block[0].length;
    }

    allLines.push(...reconstructLinesFromFragments(pageFragments));
  }

  return allLines.join('\n');
}
