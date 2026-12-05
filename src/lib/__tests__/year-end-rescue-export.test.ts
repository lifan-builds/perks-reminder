// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { benefitUsageWays, getPublicStaticCards } from '@/lib/static-catalog';
import {
  buildYearEndRescue,
  creditPostingBufferDays,
  creditSafeByDate,
  isSlowPostingCredit,
} from '@/lib/year-end-rescue';
import {
  buildRescueIcsCalendar,
  escapeIcsText,
  foldIcsLine,
  sanitizeIcsUidToken,
  sanitizeIcsUri,
  type ScopedRescueCredit,
} from '@/lib/year-end-rescue-ics';

const cards = getPublicStaticCards();

function unfoldIcs(ics: string): string[] {
  return ics.replace(/\r\n[ \t]/g, '').split('\r\n');
}

describe('year-end rescue ICS export helpers', () => {
  describe('safe-by post date classification', () => {
    const rescue = buildYearEndRescue(cards, 2026, benefitUsageWays);

    it('uses Dec 24 (7-day buffer) for slow-posting merchants and Dec 27 (4-day buffer) for standard merchants', () => {
      const saks = rescue.credits.find((c) => c.description.includes('Saks Fifth Avenue'))!;
      const dell = rescue.credits.find((c) => c.description.includes('Dell Technologies'))!;
      const fhr = rescue.credits.find((c) => c.description.includes('FHR/THC'))!;
      const airline = rescue.credits.find((c) => c.description.includes('Airline Fee Credit'))!;
      const resy = rescue.credits.find((c) => c.description.includes('Resy Dining Credit'))!;
      const uber = rescue.credits.find((c) => c.description.includes('Monthly Uber Cash'))!;

      for (const slow of [saks, dell, fhr, airline]) {
        expect(isSlowPostingCredit(slow)).toBe(true);
        expect(creditPostingBufferDays(slow, 4)).toBe(7);
        expect(creditSafeByDate(slow, 2026, 4)).toBe('2026-12-24');
        expect(creditSafeByDate(slow, 2026, 2)).toBe('2026-12-24');
      }

      for (const standard of [resy, uber]) {
        expect(isSlowPostingCredit(standard)).toBe(false);
        expect(creditPostingBufferDays(standard, 4)).toBe(4);
        expect(creditSafeByDate(standard, 2026, 4)).toBe('2026-12-27');
        expect(creditSafeByDate(standard, 2026, 2)).toBe('2026-12-29');
        expect(creditSafeByDate(standard, 2026, 7)).toBe('2026-12-24');
      }
    });

    it('attaches actionable trigger instructions from benefit usage guides', () => {
      const fhr = rescue.credits.find((c) => c.usageGuide?.slug === 'amex-fhr-thc-hotel-credit')!;
      expect(fhr.triggerInstructions).toBeTruthy();
      expect(fhr.triggerInstructions).toContain('Amex Travel');
    });
  });

  describe('RFC 5545 ICS escaping, folding, UID collision safety, and generation', () => {
    it('escapes backslashes, commas, semicolons, and newlines per RFC 5545 §3.3.11', () => {
      expect(escapeIcsText('Line 1\nLine 2; a, b\\c\r\nLine 3\rLine 4')).toBe(
        'Line 1\\nLine 2\\; a\\, b\\\\c\\nLine 3\\nLine 4'
      );
    });

    it('strips CR/LF from URL property values to prevent ICS header injection', () => {
      expect(
        sanitizeIcsUri('https://www.perks-reminder.com/benefits\r\nX-INJECTED:evil\n')
      ).toBe('https://www.perks-reminder.com/benefitsX-INJECTED:evil');

      const creditWithNoGuide: ScopedRescueCredit = {
        key: 'benefit:custom:test',
        instanceKey: 'benefit:custom:test',
        playerLabel: null,
        cardCatalogKey: 'card:csr',
        cardName: 'Chase Sapphire Reserve',
        issuer: 'Chase',
        imageUrl: null,
        description: 'Custom Credit',
        category: 'Travel',
        amount: 50,
        window: 'calendar-year',
        endsForGood: false,
        changeNote: null,
        usageGuide: null,
      };
      const ics = buildRescueIcsCalendar({
        credits: [creditWithNoGuide],
        year: 2026,
        shareUrl: 'https://www.perks-reminder.com/benefits\r\nATTENDEE:mailto:bad@example.com',
        now: new Date('2026-12-03T18:30:00.000Z'),
      });
      const unfolded = unfoldIcs(ics);
      expect(unfolded.some((line) => line.startsWith('ATTENDEE:'))).toBe(false);
    });

    it('appends deterministic short hash suffix when truncating >80-char ICS UIDs', () => {
      const citiH1 =
        'benefit:citi-aadvantage-executive:american-airlines-vacations-credit:calendar-half-h1';
      const citiH2 =
        'benefit:citi-aadvantage-executive:american-airlines-vacations-credit:calendar-half-h2';

      const tokenH1 = sanitizeIcsUidToken(citiH1);
      const tokenH2 = sanitizeIcsUidToken(citiH2);

      expect(tokenH1.length).toBeLessThanOrEqual(80);
      expect(tokenH2.length).toBeLessThanOrEqual(80);
      expect(tokenH1).not.toBe(tokenH2);
      expect(sanitizeIcsUidToken(citiH1)).toBe(tokenH1);

      const rescue = buildYearEndRescue(cards, 2026, benefitUsageWays);
      const allHouseholdCredits: ScopedRescueCredit[] = [
        ...rescue.credits.map((c) => ({ ...c, instanceKey: `P1:${c.key}`, playerLabel: 'P1' as const })),
        ...rescue.credits.map((c) => ({ ...c, instanceKey: `P2:${c.key}`, playerLabel: 'P2' as const })),
      ];
      const ics = buildRescueIcsCalendar({
        credits: allHouseholdCredits,
        year: 2026,
        now: new Date('2026-12-03T18:30:00.000Z'),
      });
      const uidLines = unfoldIcs(ics).filter((l) => l.startsWith('UID:'));
      expect(uidLines).toHaveLength(allHouseholdCredits.length);
      expect(new Set(uidLines).size).toBe(allHouseholdCredits.length);
    });

    it('folds lines strictly at <= 75 UTF-8 octets without splitting multi-byte characters', () => {
      const short = 'SUMMARY:Use $50 credit';
      expect(foldIcsLine(short)).toBe(short);

      const longWithUnicode = `DESCRIPTION:${'A'.repeat(60)} — ${'🎉'.repeat(20)} — end`;
      const folded = foldIcsLine(longWithUnicode);
      const physicalLines = folded.split('\r\n');
      expect(physicalLines.length).toBeGreaterThan(2);

      for (const line of physicalLines) {
        expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
        expect(line).not.toContain('\uFFFD');
      }
      expect(folded.replace(/\r\n /g, '')).toBe(longWithUnicode);
    });

    it('generates a valid RFC 5545 VCALENDAR with safe-by dates, 9 AM VALARMs (-P1DT15H & PT9H), amounts, and trigger instructions', () => {
      const sampleCredits: ScopedRescueCredit[] = [
        {
          key: 'benefit:amex-plat:saks',
          instanceKey: 'benefit:amex-plat:saks',
          playerLabel: null,
          cardCatalogKey: 'card:american-express-platinum-card',
          cardName: 'American Express Platinum Card',
          issuer: 'American Express',
          imageUrl: null,
          description: '$50 Saks Fifth Avenue Credit (Jul-Dec; enroll first, no gift cards)',
          category: 'Shopping',
          amount: 50,
          window: 'h2',
          endsForGood: false,
          changeNote: null,
          usageGuide: { slug: 'saks-credit', title: 'How to Use Saks Credit' },
          triggerInstructions: 'Enroll in Amex Offers first. Order online early so shipment posts before Dec 31.',
        },
        {
          key: 'benefit:amex-plat:resy',
          instanceKey: 'P2:benefit:amex-plat:resy',
          playerLabel: 'P2',
          cardCatalogKey: 'card:american-express-platinum-card',
          cardName: 'American Express Platinum Card',
          issuer: 'American Express',
          imageUrl: null,
          description: '$100 Quarterly Resy Dining Credit (Q4: Oct-Dec)',
          category: 'Dining',
          amount: 100,
          window: 'q4',
          endsForGood: true,
          changeNote: 'Switches to semi-annual next year',
          usageGuide: { slug: 'resy-toast-gift-cards', title: 'How to Use Resy Credit' },
          triggerInstructions: 'Dine at a participating U.S. Resy restaurant or buy a qualifying Toast gift card.',
        },
      ];

      const ics = buildRescueIcsCalendar({
        credits: sampleCredits,
        year: 2026,
        baseBufferDays: 4,
        shareUrl: 'https://www.perks-reminder.com/benefits',
        now: new Date('2026-12-03T18:30:00.000Z'),
      });

      expect(ics.endsWith('\r\n')).toBe(true);
      expect(ics.replace(/\r\n/g, '')).not.toContain('\n');

      for (const physicalLine of ics.split('\r\n')) {
        expect(Buffer.byteLength(physicalLine, 'utf8')).toBeLessThanOrEqual(75);
      }

      const unfolded = unfoldIcs(ics);
      expect(unfolded[0]).toBe('BEGIN:VCALENDAR');
      expect(unfolded).toContain('VERSION:2.0');
      expect(unfolded).toContain('PRODID:-//Perks Reminder//Year-End Rescue//EN');
      expect(unfolded).toContain('CALSCALE:GREGORIAN');
      expect(unfolded).toContain('METHOD:PUBLISH');
      expect(unfolded[unfolded.length - 2]).toBe('END:VCALENDAR');

      const eventBlocks = ics.split('BEGIN:VEVENT\r\n').slice(1);
      expect(eventBlocks).toHaveLength(2);

      // Event 1: Saks (slow-posting -> Dec 24..Dec 25)
      const saksLines = unfoldIcs(eventBlocks[0]);
      expect(saksLines).toContain('DTSTAMP:20261203T183000Z');
      expect(saksLines).toContain('DTSTART;VALUE=DATE:20261224');
      expect(saksLines).toContain('DTEND;VALUE=DATE:20261225');
      expect(saksLines.find((l) => l.startsWith('SUMMARY:'))).toContain(
        'Use $50 — Amex Platinum Card: $50 Saks Fifth Avenue Credit (Jul-Dec\\; enroll first\\, no gift cards)'
      );
      const saksDesc = saksLines.find((l) => l.startsWith('DESCRIPTION:'))!;
      expect(saksDesc).toContain('7-day slow-posting buffer');
      expect(saksDesc).toContain('How to trigger: Enroll in Amex Offers first.');
      expect(saksLines.filter((l) => l === 'BEGIN:VALARM')).toHaveLength(2);
      expect(saksLines).toContain('TRIGGER:-P1DT15H');
      expect(saksLines).not.toContain('TRIGGER:-P2D');
      expect(saksLines).toContain('TRIGGER:PT9H');

      // Event 2: Resy (standard -> Dec 27..Dec 28, P2 tag, endsForGood + changeNote)
      const resyLines = unfoldIcs(eventBlocks[1]);
      expect(resyLines).toContain('DTSTART;VALUE=DATE:20261227');
      expect(resyLines).toContain('DTEND;VALUE=DATE:20261228');
      expect(resyLines.find((l) => l.startsWith('SUMMARY:'))).toContain('[P2] Use $100');
      const resyDesc = resyLines.find((l) => l.startsWith('DESCRIPTION:'))!;
      expect(resyDesc).toContain('4-day posting buffer');
      expect(resyDesc).toContain('not renewed in 2027');
      expect(resyDesc).toContain('Switches to semi-annual next year');
    });
  });
});
