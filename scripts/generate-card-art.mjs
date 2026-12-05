#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
/**
 * Deterministic, self-owned studio card art for every Catalog card.
 *
 *   npm run card-art:generate            # write public/images/cards/* + manifest.json
 *   npm run card-art:generate -- --check # exit 1 if any committed art differs from a fresh render
 *
 * Artwork is ISO/IEC 7810 ID-1 (85.60 x 53.98 mm, 1.586:1) at 682x430 px with
 * transparent rounded corners, sized for crisp retina rendering and fast static
 * CDN delivery. It carries a material finish per card family, a metallic EMV
 * chip, a contactless glyph, and generic tier typography — never an issuer or
 * network logo, wordmark, or scraped pixel.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { predefinedCardsData } from "../src/lib/static-catalog.ts";

export const GENERATOR_VERSION = "studio-2";
export const ART_WIDTH = 682;
export const ART_HEIGHT = 430;
const CORNER = 26;
const OUTPUT_DIR = path.join(process.cwd(), "public", "images", "cards");
const MANIFEST_PATH = path.join(OUTPUT_DIR, "manifest.json");

/** Material family per card — distinct visual finishes so cards in a wallet read apart at a glance. */
const FAMILY_BY_CARD = {
  "card:american-express-platinum-card": "platinum-silver",
  "card:american-express-business-platinum-card": "platinum-slate",
  "card:citi-strata-elite": "platinum-slate",
  "card:hilton-honors-american-express-aspire-card": "pearl-aspire",
  "card:delta-skymiles-platinum-american-express-card": "airline-indigo",
  "card:csr": "obsidian",
  "card:sapphire-reserve-business": "obsidian-navy",
  "card:venture-x": "obsidian-navy",
  "card:bilt-obsidian": "obsidian",
  "card:ritz-carlton": "obsidian",
  "card:delta-skymiles-reserve-american-express-card": "burgundy-reserve",
  "card:marriott-bonvoy-brilliant-american-express-card": "burgundy-reserve",
  "card:csp": "sapphire",
  "card:freedom-flex": "sapphire",
  "card:ink-business-preferred": "sapphire",
  "card:united-explorer": "airline-indigo",
  "card:united-quest": "airline-indigo",
  "card:united-business": "airline-indigo",
  "card:southwest-plus": "airline-copper",
  "card:southwest-priority": "airline-copper",
  "card:southwest-premier": "airline-copper",
  "card:southwest-performance-business": "airline-copper",
  "card:bilt-blue": "sapphire",
  "card:american-express-gold-card": "champagne-gold",
  "card:american-express-business-gold-card": "champagne-gold",
  "card:delta-skymiles-gold-american-express-card": "airline-copper",
  "card:hilton-honors-american-express-surpass-card": "pearl-aspire",
  "card:marriott-bonvoy-business-american-express-card": "champagne-gold",
  "card:marriott-boundless": "champagne-gold",
  "card:discover-it": "airline-copper",
  "card:alaska-visa": "emerald",
  "card:atmos-summit": "emerald",
  "card:atmos-ascent": "emerald",
  "card:atmos-business": "emerald",
  "card:ihg-premier": "emerald",
  "card:ihg-premier-business": "emerald",
  "card:hilton-honors-american-express-business-card": "emerald",
  "card:bilt-palladium": "titanium",
  "card:citi-strata-premier": "titanium",
  "card:hsbc-elite": "burgundy-reserve",
  "card:citi-aadvantage-executive": "titanium",
  "card:citi-aadvantage-globe": "airline-indigo",
  "card:citi-aadvantage-mileup": "titanium",
  "card:citi-aadvantage-platinum-select": "titanium",
  "card:citi-aadvantage-business": "platinum-slate",
};

/** [deep, mid, light, ink, accent] */
const FAMILIES = {
  "platinum-silver": {
    colors: ["#9aa1ab", "#d2d7de", "#f4f6f8", "#1d2229", "#5c6675"],
    chip: "silver",
    texture: "brushed",
    hueSpread: 6,
    darkInk: true,
  },
  "platinum-slate": {
    colors: ["#202631", "#3a4353", "#647085", "#f3f6fb", "#94a3b8"],
    chip: "silver",
    texture: "brushed",
    hueSpread: 10,
    darkInk: false,
  },
  obsidian: {
    colors: ["#090b10", "#171b24", "#2d3342", "#eef2f8", "#d4af63"],
    chip: "gold",
    texture: "carbon",
    hueSpread: 12,
    darkInk: false,
  },
  "obsidian-navy": {
    colors: ["#081226", "#13264a", "#26467e", "#eef4ff", "#7fa8f8"],
    chip: "silver",
    texture: "facets",
    hueSpread: 14,
    darkInk: false,
  },
  sapphire: {
    colors: ["#0c2459", "#1a4aa3", "#4178dc", "#f2f7ff", "#9ec0ff"],
    chip: "silver",
    texture: "facets",
    hueSpread: 16,
    darkInk: false,
  },
  "champagne-gold": {
    colors: ["#7c5426", "#c69653", "#f0d39a", "#281909", "#fff2d1"],
    chip: "gold",
    texture: "arcs",
    hueSpread: 10,
    darkInk: true,
  },
  "pearl-aspire": {
    colors: ["#253549", "#465e79", "#7b93ad", "#f5f8fc", "#e2c792"],
    chip: "gold",
    texture: "guilloche",
    hueSpread: 12,
    darkInk: false,
  },
  "airline-indigo": {
    colors: ["#0c1738", "#1b316b", "#3a5ca8", "#f1f5ff", "#8fb3ff"],
    chip: "silver",
    texture: "arcs",
    hueSpread: 16,
    darkInk: false,
  },
  "airline-copper": {
    colors: ["#5a2618", "#9a462a", "#d47c4e", "#fff6f0", "#f8caa8"],
    chip: "gold",
    texture: "fluted",
    hueSpread: 14,
    darkInk: false,
  },
  "burgundy-reserve": {
    colors: ["#2b0b18", "#591731", "#8c2b4f", "#fdf2f6", "#e8a8bd"],
    chip: "gold",
    texture: "guilloche",
    hueSpread: 12,
    darkInk: false,
  },
  emerald: {
    colors: ["#062a21", "#0f5c47", "#2b9474", "#edfbf5", "#7ce0be"],
    chip: "gold",
    texture: "fluted",
    hueSpread: 16,
    darkInk: false,
  },
  titanium: {
    colors: ["#2d333d", "#555e6c", "#8c96a5", "#f6f8fb", "#cbd5e1"],
    chip: "silver",
    texture: "guilloche",
    hueSpread: 10,
    darkInk: false,
  },
};

/** Generic English tier words only — no product marks, issuer names, or networks. */
const TIER_WORDS = [
  "Reserve", "Preferred", "Platinum", "Gold", "Elite", "Premier", "Executive", "Summit", "Ascent",
  "Performance", "Priority", "Explorer", "Quest", "Globe", "Select", "Plus", "Flex", "Obsidian",
  "Palladium", "Blue", "Cash Back", "Aspire", "Surpass", "Brilliant", "Boundless", "Venture", "Business",
];

function tierWords(name) {
  const words = TIER_WORDS.filter((word) => new RegExp(`\\b${word}\\b`, "i").test(name));
  const primary = words.find((word) => word !== "Business") ?? (words.includes("Business") ? "Business" : "Rewards");
  const business = words.includes("Business") || /\bInk\b/i.test(name);
  let subtitle = "";
  if (business && primary !== "Business") {
    subtitle = "BUSINESS";
  } else if (/\bHotel|Hilton|Marriott|IHG|Ritz/i.test(name)) {
    subtitle = "HOSPITALITY";
  } else if (/\bAirlines|SkyMiles|United|Southwest|AAdvantage|Atmos/i.test(name)) {
    subtitle = "AVIATION";
  } else if (/\bTravel|Venture|Sapphire/i.test(name)) {
    subtitle = "TRAVEL";
  }
  return { primary, subtitle };
}

function seededRandom(seedText) {
  let state = crypto.createHash("sha256").update(seedText).digest().readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  if (max === min) return [0, 0, lightness];
  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  const hue = max === r ? (g - b) / delta + (g < b ? 6 : 0) : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return [hue * 60, saturation, lightness];
}

function shiftHue(hex, degrees) {
  const [h, s, l] = hexToHsl(hex);
  const hue = (((h + degrees) % 360) + 360) % 360;
  return `hsl(${hue.toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%)`;
}

const round = (value) => Math.round(value * 100) / 100;

function textureMarkup(texture, random, palette) {
  const [, , light, , accent] = palette;
  switch (texture) {
    case "brushed": {
      const lines = [];
      for (let y = 0; y < ART_HEIGHT; y += 2) {
        const opacity = round(0.025 + random() * 0.065);
        lines.push(`<rect x="0" y="${y}" width="${ART_WIDTH}" height="1" fill="${random() > 0.5 ? "#ffffff" : "#000000"}" opacity="${opacity}"/>`);
      }
      return `<g>${lines.join("")}</g>`;
    }
    case "carbon":
      return `<defs><pattern id="weave" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="7" height="14" fill="#ffffff" opacity="0.03"/><rect x="7" width="7" height="7" fill="#ffffff" opacity="0.06"/>
        <rect x="0" y="7" width="7" height="7" fill="#000000" opacity="0.22"/></pattern></defs>
        <rect width="${ART_WIDTH}" height="${ART_HEIGHT}" fill="url(#weave)"/>`;
    case "facets": {
      const polygons = [];
      const columns = 8;
      const rows = 5;
      const point = (column, row) => [
        (column / columns) * ART_WIDTH + (column % columns ? (random() - 0.5) * 48 : 0),
        (row / rows) * ART_HEIGHT + (row % rows ? (random() - 0.5) * 40 : 0),
      ];
      const grid = Array.from({ length: rows + 1 }, (_, row) => Array.from({ length: columns + 1 }, (_, column) => point(column, row)));
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          const [a, b, c, d] = [grid[row][column], grid[row][column + 1], grid[row + 1][column + 1], grid[row + 1][column]];
          for (const triangle of [[a, b, c], [a, c, d]]) {
            const opacity = round(random() * 0.12);
            polygons.push(`<polygon points="${triangle.map(([x, y]) => `${round(x)},${round(y)}`).join(" ")}" fill="${random() > 0.45 ? light : "#000814"}" opacity="${opacity}"/>`);
          }
        }
      }
      return `<g>${polygons.join("")}</g>`;
    }
    case "arcs": {
      const arcs = [];
      const cx = ART_WIDTH * (0.85 + random() * 0.12);
      const cy = ART_HEIGHT * (1.05 + random() * 0.18);
      for (let radius = 48; radius < 920; radius += 10) {
        arcs.push(`<circle cx="${round(cx)}" cy="${round(cy)}" r="${radius}" fill="none" stroke="${radius % 30 === 8 ? "#ffffff" : accent}" stroke-width="0.85" opacity="${round(radius % 30 === 8 ? 0.18 : 0.08)}"/>`);
      }
      return `<g>${arcs.join("")}</g>`;
    }
    case "fluted": {
      const bands = [];
      const width = 20;
      for (let x = -width; x < ART_WIDTH + width; x += width) {
        bands.push(`<rect x="${x}" y="0" width="${width}" height="${ART_HEIGHT}" fill="url(#flute)"/>`);
      }
      return `<defs><linearGradient id="flute" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stop-color="#000000" stop-opacity="0.18"/><stop offset="0.45" stop-color="#ffffff" stop-opacity="0.09"/>
        <stop offset="0.7" stop-color="#ffffff" stop-opacity="0.02"/><stop offset="1" stop-color="#000000" stop-opacity="0.16"/></linearGradient></defs>
        <g opacity="0.85">${bands.join("")}</g>`;
    }
    case "guilloche": {
      const paths = [];
      const cx = ART_WIDTH * (0.74 + random() * 0.08);
      const cy = ART_HEIGHT * (0.48 + random() * 0.1);
      const petals = 8 + Math.floor(random() * 5);
      for (let ring = 0; ring < 11; ring += 1) {
        const base = 76 + ring * 16;
        const amplitude = 16 + ring * 1.8;
        const phase = ring * 0.24;
        const points = [];
        for (let step = 0; step <= 480; step += 1) {
          const angle = (step / 480) * Math.PI * 2;
          const radius = base + amplitude * Math.sin(petals * angle + phase) + 5 * Math.cos(3 * petals * angle);
          points.push(`${round(cx + radius * Math.cos(angle))},${round(cy + radius * Math.sin(angle) * 0.8)}`);
        }
        paths.push(`<polyline points="${points.join(" ")}" fill="none" stroke="${ring % 3 === 0 ? "#ffffff" : accent}" stroke-width="0.9" opacity="${ring % 3 === 0 ? 0.24 : 0.12}"/>`);
      }
      return `<g>${paths.join("")}</g>`;
    }
    default:
      throw new Error(`Unknown texture ${texture}`);
  }
}

function chipMarkup(kind) {
  const stops = kind === "gold"
    ? ["#8f6b2a", "#e4c37b", "#f8e5b2", "#b38c40"]
    : ["#848c96", "#d8dde4", "#f7f8fa", "#9fa7b2"];
  const x = 62;
  const y = 172;
  const width = 92;
  const height = 70;
  return `<defs><linearGradient id="chip" x1="0" y1="0" x2="1" y2="1">
      ${stops.map((color, index) => `<stop offset="${index / (stops.length - 1)}" stop-color="${color}"/>`).join("")}
    </linearGradient></defs>
    <g>
      <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="12" fill="url(#chip)"/>
      <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="12" fill="none" stroke="#000000" stroke-opacity="0.24" stroke-width="1.2"/>
      <g fill="none" stroke="#2d2416" stroke-opacity="0.42" stroke-width="1.5">
        <path d="M${x} ${y + 24} H${x + 28} M${x} ${y + 46} H${x + 28} M${x + 64} ${y + 24} H${x + width} M${x + 64} ${y + 46} H${x + width}"/>
        <rect x="${x + 28}" y="${y + 12}" width="36" height="46" rx="7"/>
        <path d="M${x + 46} ${y} V${y + 12} M${x + 46} ${y + 58} V${y + height}"/>
      </g>
    </g>`;
}

function contactlessMarkup(color) {
  const cx = 182;
  const cy = 207;
  return `<g fill="none" stroke="${color}" stroke-width="3.6" stroke-linecap="round" opacity="0.68">
    ${[11, 21, 31, 41].map((radius) => {
      const dx = round(radius * Math.cos(Math.PI / 4));
      const dy = round(radius * Math.sin(Math.PI / 4));
      return `<path d="M${cx + dx} ${cy - dy} A${radius} ${radius} 0 0 1 ${cx + dx} ${cy + dy}"/>`;
    }).join("")}
  </g>`;
}

export function renderCardArtSvg(card) {
  const family = FAMILY_BY_CARD[card.catalogKey];
  if (!family) throw new Error(`No card-art family for ${card.catalogKey}; add it to FAMILY_BY_CARD.`);
  const { colors, chip, texture, hueSpread, darkInk } = FAMILIES[family];
  const random = seededRandom(`${GENERATOR_VERSION}:${card.catalogKey}`);
  const hue = (random() - 0.5) * hueSpread;
  const palette = colors.map((color) => shiftHue(color, hue));
  const [deep, mid, light, ink, accent] = palette;
  const sheenAngle = round(20 + random() * 22);
  const { primary, subtitle } = tierWords(card.name);
  const textFill = darkInk ? ink : "#f5f7fb";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ART_WIDTH}" height="${ART_HEIGHT}" viewBox="0 0 ${ART_WIDTH} ${ART_HEIGHT}">
  <defs>
    <clipPath id="card"><rect width="${ART_WIDTH}" height="${ART_HEIGHT}" rx="${CORNER}"/></clipPath>
    <linearGradient id="base" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0" stop-color="${deep}"/><stop offset="0.52" stop-color="${mid}"/><stop offset="1" stop-color="${light}"/>
    </linearGradient>
    <linearGradient id="sheen" gradientTransform="rotate(${sheenAngle} 0.5 0.5)">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset="0.46" stop-color="#ffffff" stop-opacity="0.18"/>
      <stop offset="0.52" stop-color="#ffffff" stop-opacity="0.04"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="vignette" cx="0.28" cy="0.24" r="0.95">
      <stop offset="0.5" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity="0.28"/>
    </radialGradient>
  </defs>
  <g clip-path="url(#card)">
    <rect width="${ART_WIDTH}" height="${ART_HEIGHT}" fill="url(#base)"/>
    ${textureMarkup(texture, random, palette)}
    <rect width="${ART_WIDTH}" height="${ART_HEIGHT}" fill="url(#sheen)"/>
    <rect width="${ART_WIDTH}" height="${ART_HEIGHT}" fill="url(#vignette)"/>
    ${chipMarkup(chip)}
    ${contactlessMarkup(textFill)}
    <g font-family="Helvetica Neue, Helvetica, Arial, sans-serif" fill="${textFill}">
      <text x="62" y="96" font-size="29" font-weight="600" letter-spacing="6.5" opacity="0.95">${primary.toUpperCase()}</text>
      ${subtitle ? `<text x="64" y="124" font-size="13" font-weight="600" letter-spacing="4.5" opacity="0.68">${subtitle}</text>` : ""}
    </g>
    <line x1="62" y1="354" x2="180" y2="354" stroke="${accent}" stroke-width="2" stroke-linecap="round" opacity="0.55"/>
    <g transform="translate(${ART_WIDTH - 86} ${ART_HEIGHT - 84})" fill="none" stroke="${textFill}" stroke-width="1.8" opacity="${darkInk ? 0.34 : 0.42}">
      <rect x="6" y="6" width="32" height="32" rx="7"/>
      <path d="M15 22h14M22 15v14" stroke-linecap="round"/>
    </g>
  </g>
  <rect x="1" y="1" width="${ART_WIDTH - 2}" height="${ART_HEIGHT - 2}" rx="${CORNER - 1}" fill="none" stroke="#ffffff" stroke-opacity="0.26" stroke-width="1.5"/>
</svg>`;
}

const OUTPUT_FORMAT = {
  ".png": (image) => image.png({ compressionLevel: 9, palette: true, quality: 92, effort: 8 }),
  ".webp": (image) => image.webp({ quality: 88, alphaQuality: 100, effort: 6 }),
  ".avif": (image) => image.avif({ quality: 68, effort: 6 }),
  ".jpg": (image) => image.flatten({ background: "#f3f4f6" }).jpeg({ quality: 88, mozjpeg: true }),
};

/** Target files per card: the catalog path, plus a legacy alias when a stored path cannot carry alpha. */
export function cardArtTargets(card) {
  const slug = card.catalogKey.slice("card:".length);
  if (!card.imageUrl) throw new Error(`${card.catalogKey} has no imageUrl; set /images/cards/${slug}.png in the catalog.`);
  const extension = path.extname(card.imageUrl).toLowerCase();
  if (!OUTPUT_FORMAT[extension] || extension === ".jpg") {
    throw new Error(`${card.catalogKey} imageUrl ${card.imageUrl} must be .png, .webp, or .avif so corners stay transparent.`);
  }
  return [{ file: path.basename(card.imageUrl), role: "primary" }];
}

async function renderFile(svg, file) {
  const image = sharp(Buffer.from(svg), { density: 72 }).resize(ART_WIDTH, ART_HEIGHT);
  return OUTPUT_FORMAT[path.extname(file).toLowerCase()](image).toBuffer();
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

async function main() {
  const check = process.argv.includes("--check");
  const legacy = JSON.parse(await fs.readFile(path.join(process.cwd(), "scripts", "card-art-legacy-aliases.json"), "utf8"));
  const images = [];
  const mismatches = [];

  for (const card of predefinedCardsData) {
    const svg = renderCardArtSvg(card);
    const targets = [
      ...cardArtTargets(card),
      ...(legacy[card.catalogKey] ?? []).map((file) => ({ file, role: "legacy-alias" })),
    ];
    for (const { file, role } of targets) {
      const buffer = await renderFile(svg, file);
      const filepath = path.join(OUTPUT_DIR, file);
      if (check) {
        const existing = await fs.readFile(filepath).catch(() => null);
        if (!existing || sha256(existing) !== sha256(buffer)) mismatches.push(file);
      } else {
        await fs.writeFile(filepath, buffer);
      }
      images.push({
        cardName: card.name,
        catalogKey: card.catalogKey,
        filename: file,
        path: `/images/cards/${file}`,
        role,
        source: "studio-generated",
        generator: GENERATOR_VERSION,
        family: FAMILY_BY_CARD[card.catalogKey],
        sourceUrl: null,
        width: ART_WIDTH,
        height: ART_HEIGHT,
        type: path.extname(file).slice(1).replace("jpg", "jpeg"),
        sizeBytes: buffer.length,
        sha256: sha256(buffer),
      });
    }
  }

  if (check) {
    if (mismatches.length > 0) {
      console.error(`Card art is stale or hand-edited: ${mismatches.join(", ")}. Run npm run card-art:generate.`);
      process.exitCode = 1;
    } else {
      console.log(`Card art matches a fresh ${GENERATOR_VERSION} render for ${images.length} files.`);
    }
    return;
  }

  images.sort((left, right) => left.filename.localeCompare(right.filename));
  await fs.writeFile(MANIFEST_PATH, `${JSON.stringify({ generator: GENERATOR_VERSION, aspectRatio: "ISO/IEC 7810 ID-1 (85.60 x 53.98 mm)", images }, null, 2)}\n`);
  console.log(`Rendered ${images.length} card-art files for ${predefinedCardsData.length} cards.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
