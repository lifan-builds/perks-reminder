// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { inflateRawSync, inflateSync } from 'node:zlib';

/**
 * Deterministic, zero-dependency PDF text extractor built on Node's native zlib.
 * Decodes FlateDecode and uncompressed PDF content streams, resolves ToUnicode
 * CMap glyph tables, and reconstructs horizontal statement rows from BT..ET
 * text positioning operators (Tm, Td, TD, T*, Tj, TJ, ', ").
 */

interface TextFragment {
  x: number;
  y: number;
  text: string;
}

function tryDecompressStream(rawBytes: Buffer, dictHeader: string): Buffer | null {
  const isFlate = /\/FlateDecode\b|\/Fl\b/.test(dictHeader);
  if (!isFlate) {
    // Reject image/font binary streams that are not text or CMap streams
    if (/\/Subtype\s*\/Image\b|\/Length1\b|\/Subtype\s*\/Type1C\b/.test(dictHeader)) {
      return null;
    }
    return rawBytes;
  }

  // Trim leading/trailing CR/LF around compressed payload if present
  let slice = rawBytes;
  if (slice.length > 0 && slice[0] === 0x0d && slice[1] === 0x0a) {
    slice = slice.subarray(2);
  } else if (slice.length > 0 && slice[0] === 0x0a) {
    slice = slice.subarray(1);
  }

  for (const candidate of [slice, slice.subarray(0, Math.max(0, slice.length - 1)), slice.subarray(0, Math.max(0, slice.length - 2))]) {
    if (candidate.length === 0) continue;
    try {
      return inflateSync(candidate);
    } catch {
      try {
        return inflateRawSync(candidate);
      } catch {
        // continue
      }
    }
  }
  return null;
}

function decodeHexToUnicode(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  if (!clean) return '';
  if (clean.length % 4 === 0) {
    let out = '';
    for (let i = 0; i < clean.length; i += 4) {
      const code = parseInt(clean.slice(i, i + 4), 16);
      if (!Number.isNaN(code) && code > 0) {
        out += String.fromCodePoint(code);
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

function parseToUnicodeCMap(content: string, cmap: Map<number, string>, codeLengths: Set<number>): void {
  if (!content.includes('begincmap') && !content.includes('beginbfchar') && !content.includes('beginbfrange')) {
    return;
  }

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
    const directRanges = block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g);
    for (const range of directRanges) {
      const startHex = range[1];
      const start = parseInt(startHex, 16);
      const end = parseInt(range[2], 16);
      const targetStart = parseInt(range[3], 16);
      codeLengths.add(startHex.length);
      if (Number.isNaN(start) || Number.isNaN(end) || Number.isNaN(targetStart)) continue;
      const limit = Math.min(end, start + 1024);
      for (let code = start; code <= limit; code++) {
        cmap.set(code, String.fromCodePoint(targetStart + (code - start)));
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
}

function decodePdfLiteralString(raw: string, cmap: Map<number, string>): string {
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
    if (byte >= 32 && byte <= 126) {
      out += String.fromCharCode(byte);
    } else if (cmap.has(byte)) {
      out += cmap.get(byte);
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

function extractTextFromBtBlock(
  btContent: string,
  cmap: Map<number, string>,
  codeLengths: Set<number>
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
      i = j;
      continue;
    }
    let j = i;
    while (j < btContent.length && !/[\s()<>[\]{}/%]/.test(btContent[j])) j++;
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

  const decodeTjArray = (arrSrc: string): string => {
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
        out += decodePdfLiteralString(parsed.value, cmap);
        idx = parsed.nextIndex;
        continue;
      }
      if (c === '<') {
        const end = arrSrc.indexOf('>', idx + 1);
        if (end === -1) break;
        out += decodePdfHexString(arrSrc.slice(idx + 1, end), cmap, codeLengths);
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
        const arg = operandStack[operandStack.length - 1];
        if (arg?.kind === 'str') {
          pushFragment(decodePdfLiteralString(arg.raw, cmap));
        } else if (arg?.kind === 'hex') {
          pushFragment(decodePdfHexString(arg.raw, cmap, codeLengths));
        } else if (arg?.kind === 'arr') {
          pushFragment(decodeTjArray(arg.raw));
        }
        break;
      }
      case "'":
      case '"': {
        lineY -= leading || 12;
        x = lineX;
        y = lineY;
        const arg = operandStack[operandStack.length - 1];
        if (arg?.kind === 'str') {
          pushFragment(decodePdfLiteralString(arg.raw, cmap));
        } else if (arg?.kind === 'hex') {
          pushFragment(decodePdfHexString(arg.raw, cmap, codeLengths));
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

export function extractTextFromPdfBuffer(pdfBuffer: Buffer): string {
  const headerProbe = pdfBuffer.subarray(0, Math.min(pdfBuffer.length, 64)).toString('latin1');
  if (!headerProbe.includes('%PDF-')) {
    throw new Error('Uploaded file is not a valid PDF document.');
  }

  const rawLatin1 = pdfBuffer.toString('latin1');
  const decodedStreams: string[] = [];
  const cmap = new Map<number, string>();
  const codeLengths = new Set<number>();

  let cursor = 0;
  while (cursor < rawLatin1.length) {
    const streamMarker = rawLatin1.indexOf('stream', cursor);
    if (streamMarker === -1) break;

    // Must not be 'endstream'
    if (streamMarker >= 3 && rawLatin1.slice(streamMarker - 3, streamMarker) === 'end') {
      cursor = streamMarker + 6;
      continue;
    }

    let dataStart = streamMarker + 6;
    if (rawLatin1[dataStart] === '\r' && rawLatin1[dataStart + 1] === '\n') {
      dataStart += 2;
    } else if (rawLatin1[dataStart] === '\n' || rawLatin1[dataStart] === '\r') {
      dataStart += 1;
    } else {
      cursor = streamMarker + 6;
      continue;
    }

    const endStream = rawLatin1.indexOf('endstream', dataStart);
    if (endStream === -1) break;

    const dictWindowStart = Math.max(0, streamMarker - 512);
    const dictHeader = rawLatin1.slice(dictWindowStart, streamMarker);
    const rawStreamBytes = pdfBuffer.subarray(dataStart, endStream);

    const decoded = tryDecompressStream(rawStreamBytes, dictHeader);
    if (decoded && decoded.length > 0) {
      const content = decoded.toString('latin1');
      parseToUnicodeCMap(content, cmap, codeLengths);
      decodedStreams.push(content);
    }

    cursor = endStream + 9;
  }

  const allLines: string[] = [];
  for (const content of decodedStreams) {
    if (!content.includes('BT') || content.includes('begincmap')) continue;
    const pageFragments: TextFragment[] = [];
    const btBlocks = content.matchAll(/\bBT\b([\s\S]*?)\bET\b/g);
    for (const block of btBlocks) {
      pageFragments.push(...extractTextFromBtBlock(block[1], cmap, codeLengths));
    }
    allLines.push(...reconstructLinesFromFragments(pageFragments));
  }

  return allLines.join('\n');
}
