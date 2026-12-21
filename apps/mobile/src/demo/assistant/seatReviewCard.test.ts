import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'demo', 'assistant', file), 'utf8');
const parts = read('AssistantParts.tsx');
const seat = read('SeatProposal.tsx');
const bar = seat.slice(
  seat.indexOf('export function SeatBar('),
  seat.indexOf('export function useSeatBarRoom('),
);
const toSeatCard = parts.slice(
  parts.indexOf('const toSeatCard = useEffectEvent('),
  parts.indexOf('const toComposer = () => {'),
);

describe("Review lands on the seat card's foot, not the conversation's end (sc-147449)", () => {
  it('asks for the card before opening the sheet', () => {
    expect(bar).toMatch(/onReview=\{\(\) => \{\s*seat\.review\(\);\s*assistant\.setOpen\(true\);/u);
  });

  it("scrolls the card's bottom to the sheet's foot, then clears the request", () => {
    expect(parts).toContain('<SeatTalk seat={seat} cardAt={seatCard} />');
    expect(seat).toMatch(/<View\s+ref=\{at\}\s+collapsable=\{false\}\s+style=\{styles\.card\}/u);
    expect(toSeatCard).toContain('card.measureLayout(content, (_x, y, _width, height) => {');
    expect(toSeatCard).toContain('y: bottomScrollOffset(y + height, inSight.current),');
    expect(toSeatCard).toContain('seat.atCard();');
    expect(parts).toMatch(
      /if \(seat\?\.toCard !== true\) return undefined;\s*const later = setTimeout\(\(\) => toSeatCard\(\), FOCUS_AFTER_MS\);/u,
    );
  });

  it('keeps the scroll to the end from running while Review is pending', () => {
    expect(parts).toMatch(
      /const toEnd = useEffectEvent\(\(\) => \{\s*(?:if \(opening\.current\) \{\s*opening\.current = false;\s*if \(large\) return;\s*\}\s*)?if \(seat\?\.toCard === true\) return;/u,
    );
  });
});
