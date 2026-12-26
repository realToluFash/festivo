import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { capInDisc, titleSize } from '../layout/textSize.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const service = read('./ServiceTab.tsx');
const floor = read('./FloorScreen.tsx');
const title = read('./Title.tsx');
const requests = read('./FloorRequests.tsx');
const buttons = read('./Buttons.tsx');
const block = (name: string) =>
  new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n\\}\\n`, 'u').exec(floor)?.[0] ?? '';
const seat = block('Seat');
const guestWords = block('GuestWords');
const flagged = block('Flagged');
const grownFlag = block('GrownFlag');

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
    expect(seat).toMatch(/<GuestWords\s+guest=\{guest\}\s+room=\{room\}\s+dishSize=\{15\}/u);
    expect(guestWords).toMatch(
      /<GrownWords\s+size=\{16\}\s+weight="bold"\s+room=\{room\}[^>]*>\s*\{seatName\(t, guest\)\}/u,
    );
    expect(guestWords).toMatch(
      /<GrownWords size=\{14\} weight="medium" style=\{styles\.secondary\} room=\{room\}>/u,
    );
    expect(guestWords).toMatch(
      /<GrownWords size=\{dishSize\} weight="medium" room=\{room\}>\s*\{itemsOf\(guest\.order, t\)\}/u,
    );
    expect(seat).toMatch(
      /<GrownWords size=\{14\} weight="medium" room=\{Math\.max\(0, room - OWED_INSET\)\}>/u,
    );
    expect(seat.match(/<SeatStage/gu)).toHaveLength(1);
    expect(guestWords.match(/<SeatStage/gu)).toHaveLength(1);
  });

  it('draws a seat text as before under AX1, and from AX1 at its size × the text size, stepping down only for a word', () => {
    expect(title).toMatch(
      /if \(!atAccessibilitySizes\(fontScale\)\) \{\s*return \(\s*<Text size=\{size\} \{\.\.\.rest\}>/u,
    );
    expect(title).toMatch(/<CappedWholeWords size=\{size\} room=\{room\} breakAfterHyphens/u);
  });

  it("keeps the seat's number in its 36 pt disc, at most 18 pt", () => {
    expect(seat).toMatch(/maxFontSizeMultiplier=\{capInDisc\(SEAT_DISC, SEAT_NUMBER\)\}/u);
    expect(15 * capInDisc(36, 15)).toBe(18);
  });
});

describe("a table's flagged guests at the accessibility sizes (sc-136118)", () => {
  it("draws each flagged guest through the seat row's block, at main's dish size, in the box's own room", () => {
    expect(floor).toMatch(/<Flagged key=\{guest\.id\} guest=\{guest\} \/>/u);
    expect(flagged).toMatch(
      /onLayout=\{\(event\) => setRoom\(event\.nativeEvent\.layout\.width\)\}/u,
    );
    expect(flagged).toMatch(
      /<GuestWords guest=\{guest\} room=\{room\} dishSize=\{14\} waits=\{false\} \/>/u,
    );
  });
});

describe("a table's flag lines at the accessibility sizes (sc-142320, sc-146172)", () => {
  it('draws each flag line through its own grown words, measured against the line less the mark and its gap in whole pixels', () => {
    expect(guestWords).toMatch(
      /\{flagWords\(t, guest\.flags, 'meal'\)\.map\(\(word, index\) => \(\s*<GrownFlag/u,
    );
    expect(guestWords).not.toMatch(/<FlagWords/u);
    expect(grownFlag).toMatch(
      /<GrownWords\s+size=\{14\}\s+weight="semibold"[^>]*room=\{flagRoom\(room, Platform\.OS, PixelRatio\.get\(\)\)\}/u,
    );
  });
});

describe("a table's Requests at the accessibility sizes (sc-137720)", () => {
  it("fits the heading, the count and Add request whole in the head's own room, on a row that wraps", () => {
    expect(requests).toMatch(
      /onLayout=\{\(event\) => setHeadRoom\(event\.nativeEvent\.layout\.width\)\}/u,
    );
    expect(requests).toMatch(
      /<GrownWords size=\{20\} weight="bold" accessibilityRole="header" room=\{headRoom\}>\s*\{t\('service\.floor\.requests\.title'\)\}/u,
    );
    expect(requests).toMatch(/<OpenChip count=\{open\.length\} room=\{headRoom\} \/>/u);
    expect(requests).toMatch(
      /label=\{t\('service\.floor\.requests\.add'\)\}\s*tall=\{phone\}\s*room=\{headRoom\}/u,
    );
  });

  it('starts Add request at the left once it wraps alone, the push before it costing no gap', () => {
    expect(requests).toMatch(
      /<OpenChip [^\n]*\/>\s*<View style=\{styles\.push\} \/>\s*\{onAdd != null/u,
    );
    expect(requests).toMatch(/head: \{[^}]*gap: tokens\.spaceSm/u);
    expect(requests).toMatch(/push: \{ flex: 1, marginLeft: -tokens\.spaceSm \}/u);
  });

  it('lets the count chip grow with its words, with no one-line limit', () => {
    const chip = /\nfunction OpenChip\([\s\S]*?\n\}\n/u.exec(requests)?.[0] ?? '';
    expect(chip).not.toMatch(/numberOfLines/u);
    expect(chip).toMatch(/<GrownWords\s+size=\{13\}/u);
    expect(requests).toMatch(/chip: \{\s*minHeight: 26,/u);
  });

  it('wraps a secondary button given a room between words, keeping its press, state and focus', () => {
    expect(buttons).toMatch(/room != null && styles\.shrinks/u);
    expect(buttons).toMatch(/<GrownWords\s+size=\{tokens\.typeButton\.size\}/u);
  });
});
