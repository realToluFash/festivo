import { describe, expect, it } from 'vitest';

import {
  androidDp,
  androidSp,
  dayLineShares,
  bandPlace,
  capChipInDisc,
  capInDisc,
  capUnderTitle,
  dotKept,
  drawnLine,
  drawnSize,
  drawsBelowScale,
  drawsUnscaled,
  cutRoom,
  fitAsDrawn,
  fitWordsAt,
  lineFromLetters,
  scaledLineHeight,
  stacksOnTablet,
  textLineHeight,
  wholePixelRoom,
  besideGlyph,
  besideGlyphInPill,
  fitWidest,
  grownPad,
  labelStart,
  lineStart,
  LABEL_LINE,
  frameTitleSize,
  nameLines,
  paddingToCentre,
  pasteHeight,
  rowsFloor,
  sideListWidth,
  TITLE_LINE,
  piecesIn,
  titleSize,
  wordsIn,
  windowAt,
  wrapOf,
  wrappedLines,
  wordsRoomKey,
  wordsSlot,
  titleOnOneLine,
  wholeLineHeight,
  wholeWordsDrawing,
} from './textSize.ts';

const AX1 = 1.786;
const AX2 = 2.143;

describe('titleSize', () => {
  it.each([
    [28, 1, 28],
    [28, 1.353, 28 * 1.353],
    [28, AX1, 38],
    [28, AX2, 43],
    [26, AX2, 43],
    [20, AX1, 31],
    [20, AX2, 37],
    [28, 2, 43],
  ])('draws a %s title at scale %s at %s', (size, scale, drawn) => {
    expect(titleSize(size, scale)).toBeCloseTo(drawn);
  });

  it('never draws a title smaller than at the default size', () => {
    for (const size of [20, 26, 28, 30, 34]) {
      expect(titleSize(size, AX2)).toBeGreaterThan(size);
    }
  });
});

describe('capUnderTitle', () => {
  // A size drawn under a multiplier, as React Native draws it.
  const drawn = (size: number, scale: number, multiplier: number) =>
    size * Math.min(scale, multiplier);

  it('never lets the words under a title draw larger than it, at any scale (sc-28812)', () => {
    for (const scale of [1, 1.353, AX1, AX2, 3.1]) {
      // Sign in's title, at its own size and stepped down to its default by a long word.
      for (const title of [titleSize(26, scale), 26]) {
        for (const size of [13, 14, 15, 16, 17, 20]) {
          expect(drawn(size, scale, capUnderTitle(title, size))).toBeLessThanOrEqual(title);
        }
      }
    }
  });

  it('keeps a smaller multiplier the text already had', () => {
    expect(capUnderTitle(43, 15, 2)).toBe(2);
    expect(capUnderTitle(43, 15)).toBeCloseTo(43 / 15);
  });

  it('never asks for less than the default size', () => {
    expect(capUnderTitle(26, 28)).toBe(1);
  });
});

describe('capInDisc', () => {
  it('never lets initials draw past half the disc, at any scale (sc-37693)', () => {
    for (const [side, size] of [
      [40, 14],
      [34, 12],
      [34, 13],
      [56, 20],
    ] as const) {
      for (const scale of [1, AX1, AX2, 3.1]) {
        expect(size * Math.min(scale, capInDisc(side, size))).toBeLessThanOrEqual(side * 0.5);
      }
    }
  });

  it("lets a 40 disc's initials grow to 20", () => {
    expect(14 * capInDisc(40, 14)).toBeCloseTo(20);
  });

  it('never asks for less than the default size', () => {
    expect(capInDisc(20, 12)).toBe(1);
  });
});

describe('capChipInDisc', () => {
  it.each([1, 2, 3])(
    'keeps a chip of %i characters inside a 34 disc at every scale (sc-37693)',
    (characters) => {
      for (const scale of [1, AX1, AX2, 3.1]) {
        const drawn = 13 * Math.min(scale, capChipInDisc(34, 13, characters));

        expect(drawn * characters * 0.62).toBeLessThan(34 * 0.8 + 0.01);
        expect(drawn).toBeLessThanOrEqual(34 * 0.5);
      }
    },
  );

  it('lets +5 grow as far as its height allows', () => {
    expect(capChipInDisc(34, 13, 2)).toBe(capInDisc(34, 13));
  });

  it('holds 99+ under what its height alone would allow', () => {
    expect(capChipInDisc(34, 13, 3)).toBeLessThan(capInDisc(34, 13));
  });
});

describe('frameTitleSize', () => {
  it.each([
    [false, 402, 34],
    [false, 390, 34],
    [false, 375, 30],
    [true, 834, 30],
  ])('on a tablet %s, %s across, draws the title at %s', (tablet, side, size) => {
    expect(frameTitleSize(tablet, side)).toBe(size);
  });

  it('draws it at 43 on a phone at the largest text', () => {
    expect(titleSize(frameTitleSize(false, 402), AX2)).toBe(43);
  });
});

describe('wordsIn', () => {
  it('lists each word once, across the texts', () => {
    expect(wordsIn(['Revenir sans votre', 'sans  application '])).toEqual([
      'Revenir',
      'sans',
      'votre',
      'application',
    ]);
  });

  it('keeps the two sides of a no-break space one word', () => {
    expect(wordsIn([dotKept('Your role · Owner')])).toEqual(['Your', 'role\u00a0·', 'Owner']);
  });
});

describe('dotKept', () => {
  it('ties the dot to the word before it', () => {
    expect(dotKept('Your role · Owner')).toBe('Your role\u00a0· Owner');
    expect(dotKept('Votre rôle · Owner')).toBe('Votre rôle\u00a0· Owner');
  });
});

describe('piecesIn', () => {
  it('splits a word after the hyphen it already has on iOS, keeping the hyphen on the first part', () => {
    expect(piecesIn(['Password, two-factor, signed-in devices'], 'ios')).toEqual([
      'Password,',
      'two-',
      'factor,',
      'signed-',
      'in',
      'devices',
    ]);
  });

  it('keeps a word with no hyphen whole, and lists each piece once across the texts', () => {
    expect(piecesIn(['Notifications', 'e-mail Notifications'], 'ios')).toEqual([
      'Notifications',
      'e-',
      'mail',
    ]);
  });

  it('measures a hyphenated word whole on Android, which may decline the break after its hyphen (sc-126524)', () => {
    expect(piecesIn(['Palavra-passe, two-factor, signed-in devices'], 'android')).toEqual([
      'Palavra-passe,',
      'two-factor,',
      'signed-in',
      'devices',
    ]);
  });
});

describe('wrapOf on Android (sc-126524)', () => {
  it('wraps a hyphenated word as one piece, so a line that cannot hold it whole breaks only where it ends', () => {
    const widths = { 'Adeyemi-Okonkwo': 150, Celebrations: 110 };

    expect(wrapOf('Adeyemi-Okonkwo Celebrations', widths, 264, 'android')).toEqual({
      pieces: [[150], [110]],
      space: 4,
    });
    expect(
      wrappedLines(140, wrapOf('Adeyemi-Okonkwo Celebrations', widths, 264, 'android'), 1),
    ).toEqual([150, 110]);
  });
});

describe('labelStart', () => {
  it('grows a title to the cap and no further', () => {
    expect(labelStart(16, 3.571, 43)).toBe(43);
  });

  it('keeps main’s size below the cap', () => {
    expect(labelStart(16, 1, 34)).toBe(16);
    expect(labelStart(16, 2.143, 43)).toBeCloseTo(34.29, 2);
  });
});

describe('lineStart', () => {
  it('starts the line no larger than its title draws', () => {
    expect(lineStart(13.5, 3.571, 43, 35)).toBe(35);
  });

  it('starts the line at the cap when its title draws at the cap', () => {
    expect(lineStart(13.5, 3.571, 43, 43)).toBe(43);
  });

  it('keeps main’s line at the default size', () => {
    expect(lineStart(13.5, 1, 34, 16)).toBe(13.5);
  });
});

describe('fitWidest', () => {
  it('keeps the start when the widest word fits its slot', () => {
    expect(fitWidest(12, 25.7, 110, 118)).toBe(25.7);
  });

  it('steps down in proportion, to a whole point, so the widest word fits', () => {
    expect(fitWidest(12, 25.7, 150, 118)).toBe(20);
  });

  it('never steps below the default size', () => {
    expect(fitWidest(12, 25.7, 400, 118)).toBe(12);
  });
});

describe('fitAsDrawn, Settings’ rows on a 320 dp Android phone at 200% (sc-131074)', () => {
  // Android 14 draws a 17 sp title near 29 at 200%, though React Native is told it may draw 34.
  it('steps a title down from its width at the start, so the size asked for is under the one Android draws', () => {
    const size = fitAsDrawn(17, 34, 230, 270, 200);

    expect(size).toBe(25);
    expect(size).toBeLessThan(29);
  });

  it('keeps the start while the widest piece fits as Android draws it, as on main', () => {
    expect(fitAsDrawn(17, 34, 190, 223, 200)).toBe(34);
  });

  it('is fitWidest where the text draws at its start, as on iOS', () => {
    expect(fitAsDrawn(17, 34, 270, 270, 200)).toBe(fitWidest(17, 34, 270, 200));
  });

  it('never steps below the default size: a word too wide even there breaks at the line’s end', () => {
    expect(fitAsDrawn(17, 34, 600, 700, 200)).toBe(17);
  });
});

describe('wholePixelRoom, Notificações on a 320 dp Android phone at 200% (sc-131074)', () => {
  // 540 dpi is 3.375 pixels a point; a 200.2 room is 675.675 pixels, which Android lays out in 675, and one more is the rounding a word's width read back may hide.
  it('cuts the room to whole pixels less one, so a word measured a fraction under the room steps down', () => {
    expect(wholePixelRoom(200.2, 3.375)).toBeCloseTo(674 / 3.375, 6);
    expect(fitAsDrawn(17, 34, 200, 236, wholePixelRoom(200.2, 3.375))).toBeLessThan(34);
  });

  it('keeps the start for a word clear of the room by more than a pixel', () => {
    expect(fitAsDrawn(17, 34, 198, 233, wholePixelRoom(200.2, 3.375))).toBe(34);
  });

  it('leaves an unknown room unknown', () => {
    expect(wholePixelRoom(0, 3.375)).toBe(0);
  });
});

describe('cutRoom, Notificações drawn on two lines on Android at 200% (sc-131074)', () => {
  const cut = [
    { text: 'Notificaçõe', width: 176.3 },
    { text: 's', width: 14.1 },
  ];

  it('gives the widest line when a line ends inside a word', () => {
    expect(cutRoom(cut)).toBe(176.3);
  });

  it('steps a word the lines cut down to the size it fits whole in the lines it was drawn in', () => {
    expect(fitAsDrawn(16, 32, 190, 216, wholePixelRoom(200.2, 3.375))).toBe(32);
    expect(fitAsDrawn(16, 32, 190, 216, wholePixelRoom(176.3, 3.375))).toBe(26);
  });

  it('is null when every line ends between words', () => {
    expect(
      cutRoom([
        { text: 'Push e e-mail, para cada ', width: 190 },
        { text: 'tipo de notificação', width: 150 },
      ]),
    ).toBeNull();
    expect(cutRoom([{ text: 'Notificações', width: 190 }])).toBeNull();
  });

  it('keeps a word whole when its line ends after a hyphen it already has', () => {
    expect(
      cutRoom([
        { text: 'Palavra-', width: 120 },
        { text: 'passe', width: 80 },
      ]),
    ).toBeNull();
    expect(
      cutRoom([
        { text: 'Password, ways to sign in, two-', width: 196 },
        { text: 'factor, signed-', width: 120 },
        { text: 'in devices', width: 90 },
      ]),
    ).toBeNull();
  });

  it('counts only the cut word when a hyphen break follows it', () => {
    expect(
      cutRoom([
        { text: 'Notificaçõe', width: 176.3 },
        { text: 's Palavra-', width: 150 },
        { text: 'passe', width: 80 },
      ]),
    ).toBe(176.3);
  });
});

describe('drawsBelowScale (sc-131074)', () => {
  it('holds on Android above 100% only', () => {
    expect(drawsBelowScale('android', 2)).toBe(true);
    expect(drawsBelowScale('android', 1.8)).toBe(true);
    expect(drawsBelowScale('android', 1)).toBe(false);
    expect(drawsBelowScale('ios', 2)).toBe(false);
  });
});

describe('wholeWordsDrawing (sc-131078, sc-140670)', () => {
  it("draws a host's name stepped down to 16 at 200% on Android unscaled, its lines 20 apart", () => {
    expect(wholeWordsDrawing('android', 2, 16, 16, 32)).toEqual({
      size: 16,
      allowFontScaling: false,
      lineHeight: 20,
    });
  });

  // Settings' organisation line, 13, capped under its title's 17 at 200% on a 320 dp Android phone.
  it('draws a line capped under its title on Android unscaled, its lines spaced from the capped size', () => {
    expect(wholeWordsDrawing('android', 2, 13, 17, 26)).toEqual({
      size: 17,
      allowFontScaling: false,
      lineHeight: Math.ceil(17 * LABEL_LINE),
    });
  });

  // A 34 page title at 200% starts at iOS's step, 43, under its full 68.
  it('keeps a title drawn at its own step scaled on Android, its lines spaced from its letters, and draws one stepped down from it unscaled', () => {
    expect(wholeWordsDrawing('android', 2, 34, 43, 43)).toEqual({
      size: 34,
      maxFontSizeMultiplier: 43 / 34,
      lineHeight: scaledLineHeight('android', 2, 34, 43 / 34),
    });
    expect(wholeWordsDrawing('android', 2, 34, 40, 43)).toEqual({
      size: 40,
      allowFontScaling: false,
      lineHeight: wholeLineHeight(40, 40),
    });
  });

  // Settings' Security line, 14 at its full 28 at 200%, which Android draws at 26.
  it('keeps a text at its full scale scaled on Android, its lines spaced from the size its letters draw at, as a stepped-down line has them', () => {
    const full = wholeWordsDrawing('android', 2, 14, 28, 28);

    expect(full).toEqual({ size: 14, maxFontSizeMultiplier: 2, lineHeight: 19 });
    expect(androidDp(full.lineHeight, 2)).toBe(
      wholeWordsDrawing('android', 2, 14, 26, 28).lineHeight,
    );
  });

  it('keeps the scale, and its line height, for a text at the full scale, at 100%, and on iOS', () => {
    for (const [os, fontScale, drawn] of [
      ['android', 1, 16],
      ['ios', 2, 16],
      ['ios', 2, 24],
    ] as const) {
      expect(wholeWordsDrawing(os, fontScale, 16, drawn, 16 * fontScale)).toEqual({
        size: 16,
        maxFontSizeMultiplier: drawn / 16,
        lineHeight: wholeLineHeight(16, drawn),
      });
    }
  });
});

describe('drawsUnscaled (sc-140670)', () => {
  it('is true on Android above 100% for a text under the size it draws at scaled, stepped down or capped', () => {
    expect(drawsUnscaled('android', 2, 17, 26)).toBe(true);
    expect(drawsUnscaled('android', 1.8, 16, 16 * 1.8)).toBe(true);
    expect(drawsUnscaled('android', 2, 40, 43)).toBe(true);
  });

  it("is false at that size, a title's own step among them, at 100% and on iOS", () => {
    expect(drawsUnscaled('android', 2, 32, 32)).toBe(false);
    expect(drawsUnscaled('android', 2, 43, 43)).toBe(false);
    expect(drawsUnscaled('android', 1.3, 15 * 1.3, 15 * 1.3)).toBe(false);
    expect(drawsUnscaled('android', 1, 16, 16)).toBe(false);
    expect(drawsUnscaled('ios', 2, 17, 26)).toBe(false);
  });
});

describe('fitWordsAt, a 13 line capped under its 17 title at 200% on a 320 dp Android phone (sc-140670)', () => {
  // Scaled, Android draws the widest word 180 wide; unscaled at exactly 17, as the capped line draws, it is 210.
  const widest = { scaled: 180, atStart: 210 };

  it('fits a capped start by its width at that size, and steps down where only the scaled width fits', () => {
    const size = fitWordsAt('android', 2, 13, 17, 26, widest, 200);

    expect(size).toBe(fitWidest(13, 17, 210, 200));
    expect(size).toBeLessThan(17);
  });

  it("keeps a title's own start while its scaled width fits, as on main", () => {
    expect(fitWordsAt('android', 2, 13, 17, 17, widest, 200)).toBe(17);
  });

  it('fits by the scaled width on iOS, where the start draws scaled', () => {
    expect(fitWordsAt('ios', 2, 13, 17, 26, widest, 200)).toBe(17);
  });
});

describe("fitWidest with tracking, This week's strip on an iPhone 17 Pro (sc-94682)", () => {
  // A day's column, a seventh of the strip less 10 a side; TODAY at the seventh step, 11 × 1.353, its five letters tracked 0.66 each.
  const column = 48.9;
  const start = 11 * 1.353;
  const tracking = 5 * 0.66;

  it("keeps the step's size for a label that fits its column", () => {
    expect(fitWidest(11, start, 34, column, 3 * 0.66)).toBe(start);
  });

  it('steps TODAY down to the largest whole size at which it fits, its tracking kept', () => {
    expect(fitWidest(11, start, 54.2, column, tracking)).toBe(13);
  });

  it('never steps under the default size', () => {
    expect(fitWidest(11, start, 120, column, tracking)).toBe(11);
  });

  it('leaves a label at or under the default size as it is, even when it is too wide', () => {
    expect(fitWidest(11, 11, 60, column, tracking)).toBe(11);
  });
});

describe('besideGlyph, Sign out at the foot of Settings (sc-66900)', () => {
  // The iPhone 17 Pro's page, 402 less 20 a side, less the pill's 20 and 1.5 ring a side and the 8 beside the glyph.
  const inside = 362 - 2 * (20 + 1.5) - 8;
  const glyph = 18 / 16;

  it('keeps the label at 16 at the default size', () => {
    expect(besideGlyph(16, 16, 40, glyph, inside)).toBe(16);
  });

  it('keeps Sign at its full size, about 50, at the twelfth step', () => {
    expect(besideGlyph(16, 49.92, 100, glyph, inside)).toBeCloseTo(49.92, 2);
  });

  it('steps déconnecter down to 44, so it fits whole beside the glyph, at the twelfth step', () => {
    expect(besideGlyph(16, 49.92, 290, glyph, inside)).toBe(44);
  });

  it('never draws the label under the default size', () => {
    expect(besideGlyph(16, 49.92, 2000, glyph, inside)).toBe(16);
  });
});

describe('besideGlyphInPill, Sign out on one line in its pill (sc-84920)', () => {
  const inside = 362 - 2 * (20 + 1.5) - 8;
  const glyph = 18 / 16;
  const inPill = (start: number) =>
    besideGlyphInPill({
      size: 16,
      start,
      wrap: { pieces: [[2.1 * start], [1.6 * start]], space: 0.25 * start },
      glyph,
      beside: 8,
      width: 362,
      sides: 20 + 1.5,
      pad: grownPad(52, 16, 1.5) + 1.5,
      ring: 1.5,
    });

  it.each([16, 16 * 2.14])('sizes a one-line label at %d as besideGlyph does', (start) => {
    expect(inPill(start)).toBe(besideGlyph(16, start, 2.1 * start, glyph, inside));
  });
});

describe('grownPad, the room above and below Sign out’s words (sc-66900)', () => {
  it('keeps main’s 44 on a tablet on its side at the default size', () => {
    expect(2 * grownPad(44, 15, 1.5) + 2 * 1.5 + 15 * LABEL_LINE).toBeCloseTo(44, 5);
  });

  it('keeps 12 on a phone, where the words and 12 stay under 52', () => {
    expect(grownPad(52, 16, 1.5)).toBe(12);
  });
});

it('lets a name in the frame take two lines only at the accessibility sizes', () => {
  expect(nameLines(1.353)).toBe(1);
  expect(nameLines(AX1)).toBe(2);
});

describe('widths', () => {
  it('gives a side list 40 percent of the content, never under its own width', () => {
    expect(sideListWidth(320, 834, 1)).toBe(320);
    expect(sideListWidth(320, 834, AX1)).toBe(334);
    expect(sideListWidth(236, 980, AX2)).toBe(392);
    expect(sideListWidth(320, 700, AX2)).toBe(320);
  });
});

describe('drawnLine', () => {
  it('keeps the fraction on iOS', () => {
    expect(drawnLine(18.85, 1.2, null)).toBeCloseTo(22.62);
  });

  it.each([
    [18.85, 1, 2.625, 50],
    [19.5, 1, 2.625, 52],
    [18.85, 1, 3, 57],
    [19.5, 1.3, 3, 77],
  ])(
    'rounds a %s line at scale %s up to a whole pixel at density %s: %s px',
    (height, scale, density, pixels) => {
      expect(drawnLine(height, scale, density) * density).toBeCloseTo(pixels);
    },
  );
});

describe('paddingToCentre', () => {
  // The offline band's words on 15/600's line beside a 48 pt Try again, at iOS's default, eighth and ninth steps (sc-27142).
  it.each([
    [1, 14.25],
    [1.79, 6.59],
    [2.14, 3.14],
    [0.82, 16.01],
  ])('pads a title line at scale %s by %s', (scale, padding) => {
    expect(paddingToCentre(48, drawnLine(TITLE_LINE, scale, null))).toBeCloseTo(padding, 1);
  });

  it('puts the middle of the first line at the middle of the row', () => {
    const line = drawnLine(TITLE_LINE, 1.79, null);
    expect(paddingToCentre(48, line) + line / 2).toBeCloseTo(24);
  });

  it('pads nothing once the line is taller than the row', () => {
    expect(paddingToCentre(48, drawnLine(TITLE_LINE, 3.1, null))).toBe(0);
  });
});

describe('bandPlace', () => {
  const PRO = { band: 402, sidePadding: 16 };
  const tryAgainLeaving = (room: number) => 370 - 18 - 10 - 16 - 34 - room;

  // The widest word and the room beside Try again on the iPhone 17 Pro, from ux's sums (sc-27686).
  it.each([
    ['en at the ninth step', 100, 164, true],
    ['es at the eighth step', 145, 168, true],
    ['es at the ninth step', 174, 143, false],
    ['pt at the eighth step', 137, 77, false],
    ['pt at the ninth step', 164, 34, false],
    ['"Wednesday," at the ninth step', 186, 164, false],
    ['"dimanche" at the ninth step', 152, 148, false],
    ['"segunda-feira," at the seventh step', 139, 129, false],
  ])('places %s', (_, widestWord, room, beside) => {
    expect(bandPlace({ ...PRO, widestWord, tryAgain: tryAgainLeaving(room) }).beside).toBe(beside);
  });

  it('keeps a word exactly as wide as the room beside', () => {
    expect(bandPlace({ ...PRO, widestWord: 100, tryAgain: tryAgainLeaving(100) }).beside).toBe(
      true,
    );
  });

  it('takes the room from the band it is given, not the window', () => {
    const asked = { widestWord: 164, tryAgain: 258, sidePadding: 24 };

    expect(bandPlace({ ...asked, band: 402 }).beside).toBe(false);
    expect(bandPlace({ ...asked, band: 894 }).beside).toBe(true);
  });

  it('wraps the pill only once it is wider than the inner width', () => {
    expect(bandPlace({ ...PRO, widestWord: 164, tryAgain: 336 }).pillWraps).toBe(false);
    expect(bandPlace({ ...PRO, widestWord: 164, tryAgain: 337 }).pillWraps).toBe(true);
  });
});

describe('rowsFloor', () => {
  // Two rows of a date, a title and an owner pill with its padding, the gaps and padding of each row, and the divider between them.
  const twoRows = (small: number, title: number) =>
    (small * 2 + title + 10 * 2 + 4 * 2 + 4 * 2) * 2 + 1;

  it('is the height of two rows on iOS', () => {
    expect(rowsFloor(1, null)).toBeCloseTo(twoRows(18.85, 19.5));
    expect(rowsFloor(1.5, null)).toBeCloseTo(twoRows(18.85 * 1.5, 19.5 * 1.5));
  });

  it.each([2.625, 3])(
    'is the height of two rows as Android draws them at density %s',
    (density) => {
      expect(rowsFloor(1, density)).toBeCloseTo(
        twoRows(Math.ceil(18.85 * density) / density, Math.ceil(19.5 * density) / density),
      );
      expect(rowsFloor(1, density)).toBeGreaterThan(rowsFloor(1, null));
    },
  );
});

describe('the width labels have to fit (sc-37298)', () => {
  it('keeps a container’s reported width when only the text size changes', () => {
    const reported = 76;

    expect(wordsSlot({ wrapped: null, kept: null, reported }, 12, windowAt(360, 360))).toBe(76);
    expect(wordsSlot({ wrapped: null, kept: null, reported }, 20, windowAt(360, 360))).toBe(76);
  });

  it('keeps a width reported mid-turn, which no new layout would replace (sc-99214)', () => {
    // The tab reaches its final width when the window moves, before the frame does, so its onLayout does not fire again.
    const room = { wrapped: null, kept: null, reported: 76 };

    expect(wordsSlot(room, 12, windowAt(800, 360))).toBe(76);
    expect(wordsSlot(room, 12, windowAt(800, 800))).toBe(76);
  });

  it('keeps a wrapped text’s width only for the start it wrapped at', () => {
    const kept = { key: wordsRoomKey(20, windowAt(360, 360)), width: 120 };

    expect(wordsSlot({ wrapped: null, kept, reported: null }, 20, windowAt(360, 360))).toBe(120);
    expect(wordsSlot({ wrapped: null, kept, reported: null }, 24, windowAt(360, 360))).toBe(0);
  });

  it('forgets a wrapped text’s width once its container reports a new room (sc-69816)', () => {
    const kept = { key: wordsRoomKey(43, windowAt(402, 402)), width: 129 };
    const reported = 238;

    expect(wordsSlot({ wrapped: null, kept, reported }, 43, windowAt(402, 402), 238)).toBe(238);
    expect(
      fitWidest(
        16,
        43,
        171,
        wordsSlot({ wrapped: null, kept, reported }, 43, windowAt(402, 402), 238),
      ),
    ).toBe(43);
  });

  it('keeps a wrapped text’s width while its container’s room is the same (sc-69816)', () => {
    const kept = { key: wordsRoomKey(43, windowAt(402, 402), 238), width: 236 };
    const reported = 238;

    expect(wordsSlot({ wrapped: null, kept, reported }, 43, windowAt(402, 402), 238)).toBe(236);
  });

  it('takes the width a text wrapped at over anything kept', () => {
    const kept = { key: wordsRoomKey(20, windowAt(360, 360)), width: 120 };

    expect(wordsSlot({ wrapped: 90, kept, reported: 76 }, 20, windowAt(360, 360))).toBe(90);
  });

  it('keeps no wrap read while a turn upright had moved the window but not yet the frame (sc-90463)', () => {
    const upright = windowAt(834, 834);
    const turning = windowAt(834, 1194);
    const kept = { key: wordsRoomKey(43, turning), width: 512 };

    expect(wordsSlot({ wrapped: null, kept, reported: null }, 43, turning)).toBe(512);
    expect(wordsSlot({ wrapped: null, kept, reported: null }, 43, upright)).toBe(0);
  });

  it('steps the bar’s labels below the cap after a live change with no new layout', () => {
    const tab = 76;
    const reported = tab;
    const widestAt = (start: number) => (start / 12) * 60;

    expect(
      wordsSlot({ wrapped: null, kept: null, reported }, 20, windowAt(360, 360)),
    ).toBeGreaterThan(0);

    const before = fitWidest(
      12,
      12,
      widestAt(12),
      wordsSlot({ wrapped: null, kept: null, reported }, 12, windowAt(360, 360)),
    );
    const after = fitWidest(
      12,
      20,
      widestAt(20),
      wordsSlot({ wrapped: null, kept: null, reported }, 20, windowAt(360, 360)),
    );

    expect(before / 12).toBe(1);
    expect(after / 12).toBeLessThan(20 / 12);
  });
});

describe('pasteHeight', () => {
  it('keeps the field height up to xxxL', () => {
    expect(pasteHeight(45, 1)).toBe(45);
    expect(pasteHeight(45, 1.353)).toBe(45);
  });

  it('grows past the word Apple draws at the accessibility sizes', () => {
    expect(pasteHeight(45, AX1)).toBeGreaterThan(17 * AX1 * 1.2 + 14);
    expect(pasteHeight(45, 3.12)).toBeGreaterThan(17 * 3.12 * 1.2 + 14);
  });
});

describe('wholeLineHeight', () => {
  it('scales to whole points at the size a text is drawn at', () => {
    expect(wholeLineHeight(13, 40) * (40 / 13)).toBeCloseTo(49, 9);
    expect(wholeLineHeight(15.5, 43) * (43 / 15.5)).toBeCloseTo(53, 9);
    expect(wholeLineHeight(13, 13)).toBe(16);
  });

  it('keeps four lines of a stepped-down row line at four whole lines', () => {
    expect(4 * wholeLineHeight(13, 40) * (40 / 13)).toBeCloseTo(196, 9);
  });

  it("rounds a heading's own line spacing to whole points", () => {
    expect(wholeLineHeight(22, 50, 1.15) * (50 / 22)).toBeCloseTo(58, 9);
    expect(wholeLineHeight(38, 61, 1.08) * (61 / 38)).toBeCloseTo(66, 9);
  });
});

describe('drawnSize', () => {
  it('grows with the text size up to its multiplier', () => {
    expect(drawnSize(14, 2)).toBe(28);
    expect(drawnSize(14, 2, 1.5)).toBe(21);
    expect(drawnSize(14, 1.2, 1.5)).toBeCloseTo(16.8, 9);
  });

  it('ignores a multiplier under 1, as React Native does', () => {
    expect(drawnSize(14, 2, 0)).toBe(28);
  });
});

describe('dayLineShares, a This week day line (sc-92250)', () => {
  it('keeps the name and its dotted date on one line while both fit', () => {
    expect(dayLineShares(120, 110, 4, 234)).toBe(true);
  });

  it('sends the date to the line under once one pixel short', () => {
    expect(dayLineShares(120, 110, 4, 233)).toBe(false);
  });
});

describe('titleOnOneLine', () => {
  it('holds a title to one line when it is no wider than its room', () => {
    expect(titleOnOneLine(299.5, 300)).toBe(true);
    expect(titleOnOneLine(300, 300)).toBe(true);
    expect(titleOnOneLine(300.5, 300)).toBe(false);
    expect(titleOnOneLine(10, 0)).toBe(false);
  });
});

describe("Android's non-linear font scaling (sc-145604)", () => {
  it('draws a size on its table at 200% and 180%, and between its steps along a straight line', () => {
    expect(androidDp(14, 2)).toBe(26);
    expect(androidDp(16, 2)).toBe(28);
    expect(androidDp(18, 1.8)).toBeCloseTo(27.6);
    expect(androidDp(16, 1.65)).toBeCloseTo((22 + 24) / 2 / 2 + (24.4 + 27.6) / 2 / 2);
  });

  it('scales linearly at 100%, under 103%, and past its largest step', () => {
    expect(androidDp(16, 1)).toBe(16);
    expect(androidDp(16, 1.02)).toBeCloseTo(16.32);
    expect(androidDp(200, 2)).toBe(200);
    expect(androidDp(4, 2)).toBe(8);
  });

  it('turns round: the sp that draws at a dp draws at exactly it', () => {
    for (const fontScale of [1, 1.15, 1.3, 1.65, 1.8, 2])
      for (const sp of [9, 13, 14, 15, 17.5, 22, 31])
        expect(androidDp(androidSp(androidDp(sp, fontScale), fontScale), fontScale)).toBeCloseTo(
          androidDp(sp, fontScale),
        );
  });
});

describe('scaledLineHeight (sc-145604)', () => {
  it("on iOS and at 100% is main's whole line at the size drawn", () => {
    expect(scaledLineHeight('ios', 2, 16, 2)).toBe(wholeLineHeight(16, 32));
    expect(scaledLineHeight('ios', 2, 16, 1.5)).toBe(wholeLineHeight(16, 24));
    expect(scaledLineHeight('android', 1, 16)).toBe(wholeLineHeight(16, 16));
  });

  it('on Android above 100% draws the line at the share of its letters as Android draws them', () => {
    for (const [fontScale, size, multiplier, line] of [
      [2, 14, 2, LABEL_LINE],
      [2, 16, undefined, LABEL_LINE],
      [1.8, 15, 1.8, LABEL_LINE],
      [2, 13, 1.4, LABEL_LINE],
      [2, 34, 43 / 34, 1.1],
    ] as const) {
      const letters = Math.min(androidDp(size, fontScale), size * (multiplier ?? Infinity));
      const sp = scaledLineHeight('android', fontScale, size, multiplier, line);
      const drawn = Math.min(androidDp(sp, fontScale), sp * (multiplier ?? Infinity));

      expect(drawn).toBeCloseTo(Math.ceil(letters * line));
    }
  });
});

describe('lineFromLetters (sc-145604)', () => {
  it('keeps a line height as it is on iOS and at 100%', () => {
    expect(lineFromLetters('ios', 2, 15, 15 * 1.45)).toBe(15 * 1.45);
    expect(lineFromLetters('android', 1, 15, 15 * 1.45)).toBe(15 * 1.45);
  });

  it('on Android above 100% keeps its share of the size the letters draw at', () => {
    const sp = lineFromLetters('android', 2, 15, 15 * 1.45);

    expect(androidDp(sp, 2)).toBeCloseTo(androidDp(15, 2) * 1.45);
    expect(sp).toBeGreaterThan(15 * 1.45);
  });

  it('caps the letters and the line at the multiplier, as React Native does', () => {
    const sp = lineFromLetters('android', 2, 15, 15 * 1.45, 1.2);

    expect(Math.min(androidDp(sp, 2), sp * 1.2)).toBeCloseTo(15 * 1.2 * 1.45);
  });
});

describe('textLineHeight, the line a Text draws with (sc-145604)', () => {
  const label = { size: 15, wholeLines: false, scales: true, lineAsDrawn: false } as const;

  it("on Android at 200% spaces a style's line height from the size its letters draw at", () => {
    const given = { lineHeight: 15 * 1.45 };

    expect(textLineHeight('android', 2, { ...label, given })).toBe(
      lineFromLetters('android', 2, 15, 15 * 1.45),
    );
    expect(textLineHeight('android', 2, { ...label, given })).toBeGreaterThan(15 * 1.45);
    expect(
      textLineHeight('android', 2, { ...label, size: 16, given: { fontSize: 15, ...given } }),
    ).toBe(lineFromLetters('android', 2, 15, 15 * 1.45));
  });

  it('keeps a style line height as given where it says it is drawn already, or does not scale, or on iOS', () => {
    const given = { lineHeight: 15 * 1.45 };

    expect(textLineHeight('android', 2, { ...label, lineAsDrawn: true, given })).toBe(15 * 1.45);
    expect(textLineHeight('android', 2, { ...label, scales: false, given })).toBe(15 * 1.45);
    expect(textLineHeight('ios', 2, { ...label, given })).toBe(15 * 1.45);
  });

  it('on Android at 200% gives whole lines the line Android draws from its letters, over a style without one', () => {
    expect(textLineHeight('android', 2, { ...label, wholeLines: true, given: {} })).toBe(
      scaledLineHeight('android', 2, 15),
    );
    expect(textLineHeight('android', 2, { ...label, wholeLines: 1.4, multiplier: 1.5 })).toBe(
      scaledLineHeight('android', 2, 15, 1.5, 1.4),
    );
    expect(scaledLineHeight('android', 2, 15)).not.toBe(wholeLineHeight(15, 30));
  });

  it('draws whole lines unscaled at the size drawn, and no line where none is asked for', () => {
    expect(textLineHeight('android', 2, { ...label, wholeLines: true, scales: false })).toBe(
      wholeLineHeight(15, 30),
    );
    expect(textLineHeight('android', 2, label)).toBeUndefined();
  });
});

describe('the run view on a tablet at large text sizes (sc-210940)', () => {
  it('keeps the table to the largest ordinary size, and stacks from the first accessibility size', () => {
    expect(stacksOnTablet('ios', 1.353)).toBe(false);
    expect(stacksOnTablet('ios', 1.786)).toBe(true);
    expect(stacksOnTablet('ios', 3.571)).toBe(true);
  });

  it('keeps the table up to 130% on Android, and stacks above it', () => {
    expect(stacksOnTablet('android', Math.fround(1.3))).toBe(false);
    expect(stacksOnTablet('android', 1.5)).toBe(true);
    expect(stacksOnTablet('android', 2)).toBe(true);
  });
});
