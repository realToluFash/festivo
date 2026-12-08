import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { capInDisc, titleSize } from '../layout/textSize.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const service = read('./ServiceTab.tsx');
const floor = read('./FloorScreen.tsx');
const seat = /\nfunction Seat\([\s\S]*?\n\}\n/u.exec(floor)?.[0] ?? '';

const AX1 = 1.79;
const AX5 = 3.12;

describe('the Service title at the accessibility sizes (sc-135108)', () => {
  it("is the house title, so it draws at the house title's size and never breaks a word", () => {
    expect(service).toMatch(
      /<BodyTitle ref=\{titleRef\} size=\{wide \? 28 : 30\} accessibilityRole="header">\s*\{t\('service\.run\.title'\)\}/u,
    );
    expect(titleSize(30, AX1)).toBe(38);
    expect(titleSize(30, AX5)).toBe(43);
    expect(titleSize(30, 2)).toBe(43);
  });
});

describe("a table's seats at the accessibility sizes (sc-135108)", () => {
  it('fits the name, the seat, the dish, the owed line and each stage word whole, in the seat text’s room', () => {
    expect(seat).toMatch(/onLayout=\{\(event\) => setRoom\(event\.nativeEvent\.layout\.width\)\}/u);
    expect(seat).toMatch(/<SeatWords size=\{16\} weight="bold" room=\{room\}>\s*\{name\}/u);
    expect(seat).toMatch(
      /<SeatWords size=\{14\} weight="medium" style=\{styles\.secondary\} room=\{room\}>/u,
    );
    expect(seat).toMatch(
      /<SeatWords size=\{15\} weight="medium" room=\{room\}>\s*\{itemsOf\(order, t\)\}/u,
    );
    expect(seat).toMatch(
      /<SeatWords size=\{14\} weight="medium" room=\{Math\.max\(0, room - OWED_INSET\)\}>/u,
    );
    expect(seat.match(/<SeatStage/gu)).toHaveLength(2);
  });

  it('draws a seat text as before under AX1, and from AX1 at its size × the text size, stepping down only for a word', () => {
    expect(floor).toMatch(
      /if \(!atAccessibilitySizes\(fontScale\)\) \{\s*return \(\s*<Text size=\{size\}/u,
    );
    expect(floor).toMatch(/<ScaledWords size=\{size\} scale=\{fontScale\}/u);
  });

  it("keeps the seat's number in its 36 pt disc, at most 18 pt", () => {
    expect(seat).toMatch(/maxFontSizeMultiplier=\{capInDisc\(SEAT_DISC, SEAT_NUMBER\)\}/u);
    expect(15 * capInDisc(36, 15)).toBe(18);
  });
});
