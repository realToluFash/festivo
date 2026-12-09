import type { PlatformOSType } from 'react-native';
import { tokens } from '../theme/tokens.ts';

// iOS's eighth step of Larger Text draws text 1.79 times, its ninth 2.14, and Android's largest 2.
const ACCESSIBILITY_SCALE = 1.7;
const NINTH_STEP_SCALE = 2;

/** 16 is the smallest size iOS Safari will not zoom into on focus. */
export const CONTROL_TEXT_SIZE = 16;

export function atAccessibilitySizes(fontScale: number): boolean {
  return fontScale >= ACCESSIBILITY_SCALE;
}

export function fromNinthStep(fontScale: number): boolean {
  return fontScale >= NINTH_STEP_SCALE;
}

// iOS's Title 1 and Title 3 at the eighth and the ninth steps (Apple HIG, Typography, Dynamic Type sizes).
const TITLE_STEPS: Readonly<Record<number, readonly [number, number]>> = {
  20: [31, 37],
  26: [38, 43],
  28: [38, 43],
  30: [38, 43],
  34: [38, 43],
};

/** The size a title is drawn at: the full scale below the accessibility sizes, iOS's own steps from them on. */
export function titleSize(size: number, fontScale: number): number {
  const steps = TITLE_STEPS[size];
  if (steps == null || !atAccessibilitySizes(fontScale)) return size * fontScale;

  return fromNinthStep(fontScale) ? steps[1] : steps[0];
}

/** A page's title as it reported the size it drew at, for the page and text size `key` it drew on. */
export interface DrawnTitle {
  key: string;
  size: number;
}

/** The page and the text size a title's report holds for: a report on another page or at another size caps nothing. */
export function titleCapKey(at: string, fontScale: number): string {
  return `${at}|${fontScale}`;
}

/** A title's report of `size` on `key`, keeping `now` where it says the same, so an unchanged report draws nothing again. */
export function reportTitle(now: DrawnTitle | null, key: string, size: number): DrawnTitle {
  return now?.key === key && now.size === size ? now : { key, size };
}

/** The cap under a page's title of `size` on `key`: the size it reported there, or until it does, the size it will draw at unless a word steps it down. */
export function titleCapOn(
  drawn: DrawnTitle | null,
  key: string,
  size: number,
  fontScale: number,
): { cap: number; drawn: boolean } {
  const reported = drawn?.key === key;

  return { cap: reported ? drawn.size : titleSize(size, fontScale), drawn: reported };
}

/** The most a text of `size` may grow so it never draws larger than a title drawn at `title`; React Native ignores a multiplier under 1. */
export function capUnderTitle(title: number, size: number, own?: number): number {
  return Math.max(1, Math.min(own ?? Infinity, title / size));
}

/** Where a label starts before its words are fitted: `size × scale`, no larger than `cap`, never under `size`. */
export function labelStart(size: number, scale: number, cap: number): number {
  return size * capUnderTitle(cap, size, scale);
}

/** The line under a title starts no larger than the title draws, so a stepped-down title never has a larger line under it. */
export function lineStart(line: number, scale: number, cap: number, title: number): number {
  return labelStart(line, scale, Math.min(cap, title));
}

/** The most a disc's initials of `size` may grow: to half the disc's side, which keeps its size at every text size (sc-37693). */
export function capInDisc(side: number, size: number): number {
  return Math.max(1, (side * 0.5) / size);
}

// A bold digit, a plus and a space in the faces' chip are each at most this share of their size wide.
const CHIP_CHARACTER = 0.62;
const CHIP_ROOM = 0.8;

/** The most a chip of `characters` in a disc may grow: as `capInDisc`, and no wider than the disc's middle, so 99+ is never cut (sc-37693). */
export function capChipInDisc(side: number, size: number, characters: number): number {
  const across = (side * CHIP_ROOM) / (size * characters * CHIP_CHARACTER);

  return Math.max(1, Math.min(capInDisc(side, size), across));
}

// An iPhone SE or mini is 375 across; an iPhone 17 Pro, 402.
const COMPACT_PHONE_SIDE = 390;

/** The header band's title, the same on every screen: 34 on a phone, 30 on an SE and on a tablet (page 29, sc-26270). */
export function frameTitleSize(tablet: boolean, shortSide: number): number {
  return tablet || shortSide < COMPACT_PHONE_SIDE
    ? tokens.typeTitleFrameCompact.size
    : tokens.typeTitleFrame.size;
}

/** Every distinct word in these texts, a no-break space keeping its two sides one word, as the line wraps them. */
export function wordsIn(texts: readonly string[]): string[] {
  return [
    ...new Set(
      texts
        .flatMap((text) => text.split(/[^\S\u00a0\u2007\u202f]+/u))
        .filter((word) => word !== ''),
    ),
  ];
}

/** The role line with a no-break space before its dot, so no line starts with · (sc-92250). */
export function dotKept(line: string): string {
  return line.replaceAll(' ·', '\u00a0·');
}

/** Whether a label on `os` is sized by the parts after a hyphen a word already has: not on Android, whose line may break after the hyphen or decline it and cut the word elsewhere, so only a room the whole word fits keeps it uncut there (sc-125245, sc-126524). */
export function measuresAfterHyphens(os: PlatformOSType): boolean {
  return os !== 'android';
}

/** Every distinct piece a label on `os` is sized by: each word, split after a hyphen it already has where `os` is measured there, the hyphen kept on the first part (sc-69816, sc-126524). */
export function piecesIn(texts: readonly string[], os: PlatformOSType): string[] {
  return [...new Set(wordsIn(texts).flatMap((word) => piecesOf(word, os)))];
}

/** A word's pieces in order on `os`, repeats kept. */
export function piecesOf(word: string, os: PlatformOSType): string[] {
  if (!measuresAfterHyphens(os)) return [word];

  return word
    .replace(/([-\u2010])/gu, '$1\n')
    .split('\n')
    .filter((piece) => piece !== '');
}

/** The one size for labels whose widest word, drawn at `start`, measures `widest` in a slot `slot` wide: `start` when it fits, never below `size`. Tracking that stays the same at every size, `tracking` across the word, is taken out before the word is scaled (sc-94682). */
export function fitWidest(
  size: number,
  start: number,
  widest: number,
  slot: number,
  tracking = 0,
): number {
  if (widest <= slot) return start;

  return Math.max(size, Math.floor((start * (slot - tracking)) / (widest - tracking)));
}

/** The room Android's text layout gives a word: the slot cut to whole pixels, less the pixel a width read back from layout may have been rounded down by; a word wider than that breaks though its measured width fits (sc-131074). */
export function wholePixelRoom(slot: number, pixelRatio: number): number {
  return slot > 0 ? Math.max(0, Math.floor(slot * pixelRatio) - 1) / pixelRatio : slot;
}

/** The room a text's drawn `lines` prove it had when one of them cut a word, the widest line, or null when every word was kept whole. A line ending after a hyphen the text has keeps its word whole, as the AC allows that break on every platform (sc-131074). */
export function cutRoom(lines: readonly { text: string; width: number }[]): number | null {
  const cut = lines.some(
    (line, at) =>
      at < lines.length - 1 &&
      /[\p{L}\p{N}\p{M}]$/u.test(line.text) &&
      /^[\p{L}\p{N}\p{M}]/u.test(lines[at + 1]?.text ?? ''),
  );

  return cut ? Math.max(...lines.map((line) => line.width)) : null;
}

/** Whether Android draws a text of `size × scale` smaller than that: from Android 14 its font sizes above 100% grow large text less than small (its non-linear font scaling), and React Native draws the smaller of the two (sc-131074). */
export function drawsBelowScale(os: PlatformOSType, fontScale: number): boolean {
  return os === 'android' && fontScale > 1;
}

/** Whether a text drawn at `drawn` is drawn unscaled at that size: on Android, wherever it draws under `scaledAt`, the size it draws at scaled, as Android grows a scaled line height to that size past the cap its letters keep. A label's `scaledAt` is its full `size × fontScale`, so one capped under a title draws unscaled; a title's is its own step, which draws scaled as on main (sc-131078, sc-140670). */
export function drawsUnscaled(
  os: PlatformOSType,
  fontScale: number,
  drawn: number,
  scaledAt: number,
): boolean {
  return drawsBelowScale(os, fontScale) && drawn < scaledAt - 0.01;
}

/** How a text of `size` drawn at `drawn` is drawn: unscaled where `drawsUnscaled` says, its lines spaced from the size its letters draw at (sc-131078, sc-140670). */
export function wholeWordsDrawing(
  os: PlatformOSType,
  fontScale: number,
  size: number,
  drawn: number,
  scaledAt: number,
  line = LABEL_LINE,
):
  | { size: number; allowFontScaling: false; lineHeight: number }
  | { size: number; maxFontSizeMultiplier: number; lineHeight: number } {
  if (drawsUnscaled(os, fontScale, drawn, scaledAt))
    return {
      size: drawn,
      allowFontScaling: false,
      lineHeight: wholeLineHeight(drawn, drawn, line),
    };

  return {
    size,
    maxFontSizeMultiplier: drawn / size,
    lineHeight: wholeLineHeight(size, drawn, line),
  };
}

/** As `fitWidest`, for a text drawn smaller than its start: it keeps `start` while its widest piece fits as `drawn`; otherwise it steps down from that piece's width at exactly `start`, so the size it asks for is one the platform draws (sc-131074). */
export function fitAsDrawn(
  size: number,
  start: number,
  drawn: number,
  atStart: number,
  slot: number,
): number {
  if (drawn <= slot) return start;

  return fitWidest(size, start, Math.max(drawn, atStart), slot);
}

/** The size words starting at `start` fit `slot` at: `fitAsDrawn` with their widest piece as drawn there, scaled, or at exactly `start` where the start draws unscaled (sc-140670). */
export function fitWordsAt(
  os: PlatformOSType,
  fontScale: number,
  size: number,
  start: number,
  scaledAt: number,
  widest: { scaled: number; atStart: number },
  slot: number,
): number {
  const drawn = drawsUnscaled(os, fontScale, start, scaledAt) ? widest.atStart : widest.scaled;

  return fitAsDrawn(size, start, drawn, widest.atStart, slot);
}

/** A row's title draws on one line, and so may take no more, when its width laid out unbounded is no wider than its room (sc-94683). */
export function titleOnOneLine(width: number, room: number): boolean {
  return room > 0 && width <= room;
}

/** A day's name and its dotted date share a line only when both fit it whole; otherwise the date takes the line under, without its dot (sc-92250). */
export function dayLineShares(
  name: number,
  dottedDate: number,
  gap: number,
  room: number,
): boolean {
  return name + gap + dottedDate <= room;
}

/** A label beside a glyph that grows with it, `glyph` per unit of the label's size: `start` while the widest word and the glyph fit `inside`, never below `size` (sc-13496). */
export function besideGlyph(
  size: number,
  start: number,
  widest: number,
  glyph: number,
  inside: number,
): number {
  return fitWidest(size, start, widest + glyph * start, inside);
}

export const LABEL_LINE = 1.22;

export interface Wrap {
  pieces: readonly (readonly number[])[];
  space: number;
}

/** A text's words in order as their measured pieces, and the space between two words: what the whole measures beyond its words, spread over the gaps. */
export function wrapOf(
  text: string,
  widths: Readonly<Record<string, number>>,
  whole: number,
  os: PlatformOSType,
): Wrap {
  const words = text.split(/\s+/u).filter((word) => word !== '');
  const width = (piece: string) => widths[piece] ?? 0;
  const gaps = Math.max(1, words.length - 1);

  return {
    pieces: words.map((word) => piecesOf(word, os).map(width)),
    space: Math.max(0, whole - words.reduce((sum, word) => sum + width(word), 0)) / gaps,
  };
}

/** Each line's width when words `wrap`, drawn `shrink` times their start size, break between their pieces in `inside`. */
export function wrappedLines(inside: number, { pieces, space }: Wrap, shrink: number): number[] {
  const lines: number[] = [];
  let line = Infinity;
  pieces.forEach((word) =>
    word.forEach((piece, at) => {
      const gap = at === 0 ? space : 0;
      if (line + (gap + piece) * shrink < inside - 0.5) line += (gap + piece) * shrink;
      else {
        if (line !== Infinity) lines.push(line);
        line = piece * shrink;
      }
    }),
  );

  return line === Infinity ? lines : [...lines, line];
}

/** How far a round-ended pill's outline cuts into its side at the top and foot of words `block` deep, `pad` inside its outline edge above and below them. */
function pillCut(block: number, pad: number, ring: number): number {
  const radius = block / 2 + pad;

  return radius - Math.sqrt(Math.max(0, (radius - ring) ** 2 - (block / 2) ** 2));
}

/** As `besideGlyph`, in a pill whose round ends narrow the room at its words' top and foot lines: reckoned at the pill's own height, the lowest it can be, so a word fits inside its outline wherever it wraps to (sc-84920). */
export function besideGlyphInPill({
  size,
  start,
  wrap,
  glyph,
  beside,
  width,
  sides,
  pad,
  ring,
}: {
  size: number;
  start: number;
  wrap: Wrap;
  glyph: number;
  beside: number;
  /** The pill's width, outline to outline. */
  width: number;
  /** The pill's side padding and ring. */
  sides: number;
  /** Its padding and ring above and below the words. */
  pad: number;
  ring: number;
}): number {
  const fits = (at: number): boolean => {
    const straight = width - beside - glyph * at;
    const lines = wrappedLines(straight - 2 * sides, wrap, at / start);
    const cut = pillCut(lines.length * Math.ceil(at * LABEL_LINE), pad, ring);

    return Math.max(...lines) <= straight - 2 * Math.max(sides, cut);
  };

  if (fits(start)) return start;
  for (let at = Math.floor(start); at > size; at -= 1) if (fits(at)) return at;

  return size;
}

/** The line height to give a text of `size` drawn at `drawn`, so that once scaled each line is whole points and a box of n lines rounds to n lines (sc-69816). `drawn` must be the size iOS draws at: under a `TitleCap` that lowers it, pass the capped size, or the line is a fraction again. */
export function wholeLineHeight(size: number, drawn: number, line = LABEL_LINE): number {
  return (Math.ceil(drawn * line) * size) / drawn;
}

/** The size iOS and Android draw a text of `size` at: grown by the text size, no further than its multiplier (none under 1). */
export function drawnSize(size: number, fontScale: number, multiplier?: number): number {
  return (
    size * (multiplier == null || multiplier < 1 ? fontScale : Math.min(fontScale, multiplier))
  );
}

/** 12 above and below a growing pill's words, or what main's height leaves around them at the default size, so a tablet on its side keeps 44 (sc-66900). */
export function grownPad(height: number, size: number, ring: number): number {
  return Math.min(tokens.spaceLg, (height - 2 * ring - size * LABEL_LINE) / 2);
}

export interface WordsRoom {
  /** The width a text drawn at the start wrapped at, when it wrapped. */
  wrapped: number | null;
  /** That width, kept under its `wordsRoomKey`: the start, window and reported room it was read at. */
  kept: { key: string; width: number } | null;
  /** A container's width, as its caller last reported it. */
  reported: number | null;
}

/** The window a width is read in: its width, and the frame's width the layout's kind is read from, which a turn changes at another moment, so a wrap read in the layout of one side is never kept for the other (sc-90463). */
export function windowAt(windowWidth: number, frameWidth: number): string {
  return `${windowWidth}|${frameWidth}`;
}

/** What a wrapped text's width holds for: its start, the window, and the room its container reported, so a new room is never fitted to a width read in an old one (sc-69816). */
export function wordsRoomKey(start: number, window: string, given?: number): string {
  return given == null ? `${start}|${window}` : `${start}|${window}|${given}`;
}

/** The width the texts have to fit, 0 while it is not known. */
export function wordsSlot(
  { wrapped, kept, reported }: WordsRoom,
  start: number,
  window: string,
  given?: number,
): number {
  if (wrapped != null) return wrapped;
  if (kept?.key === wordsRoomKey(start, window, given)) return kept.width;
  // A container's onLayout fires only when its width changes, not with the text size (sc-37298) nor when a turn moves the frame after it (sc-99214), so its last report stands.
  return reported ?? 0;
}

/** A name in the frame takes one line, and two at the accessibility sizes, before it is cut. */
export function nameLines(fontScale: number): 1 | 2 {
  return atAccessibilitySizes(fontScale) ? 2 : 1;
}

/** iPad landscape's sidebar, at every text size: past its height it scrolls. */
export const SIDEBAR_WIDTH = 252;

/** A list beside a page on a tablet: its own width, or 40 percent of the content at the accessibility sizes. */
export function sideListWidth(width: number, contentWidth: number, fontScale: number): number {
  return atAccessibilitySizes(fontScale) ? Math.max(width, Math.round(contentWidth * 0.4)) : width;
}

export const SMALL_LINE = tokens.typeSmall.size * tokens.typeSmall.lineHeight;
export const TITLE_LINE = tokens.typeRowTitle.size * tokens.typeRowTitle.lineHeight;

/** A line as the text view draws it: Android rounds each line up to a whole pixel (`CustomLineHeightSpan`), iOS keeps the fraction. */
export function drawnLine(
  lineHeight: number,
  fontScale: number,
  pixelRatio: number | null,
): number {
  const scaled = lineHeight * fontScale;

  return pixelRatio == null ? scaled : Math.ceil(scaled * pixelRatio) / pixelRatio;
}

/** The padding above and below a line that sets its middle at the middle of a row `row` tall; none once the line is taller. */
export function paddingToCentre(row: number, line: number): number {
  return Math.max(0, (row - line) / 2);
}

export const BAND_MARK = 18;
export const BAND_MARK_GAP = tokens.spaceMd;
export const BAND_GAP = tokens.spaceXl;
export const BAND_PILL_PADDING = tokens.spaceXl;
export const BAND_PILL_EDGE = 1;

/** Where the offline band's Try again goes: beside while its widest word fits whole in the room Try again leaves, otherwise under, where a pill wider than the band's inner width takes that width and wraps. */
export function bandPlace({
  widestWord,
  tryAgain,
  band,
  sidePadding,
}: {
  widestWord: number;
  tryAgain: number;
  band: number;
  sidePadding: number;
}): { beside: boolean; pillWraps: boolean } {
  const inner = band - sidePadding * 2;
  const pill = tryAgain + (BAND_PILL_PADDING + BAND_PILL_EDGE) * 2;
  const room = inner - BAND_MARK - BAND_MARK_GAP - BAND_GAP - pill;

  return { beside: widestWord <= room, pillWraps: pill > inner };
}

/** The height of two upcoming rows, held while loading, failed or Finished so the panels below do not move; worked from the lines the rows are set in, not measured on one screen. */
export function rowsFloor(fontScale: number, pixelRatio: number | null): number {
  const line = (height: number) => drawnLine(height, fontScale, pixelRatio);
  const lines = line(SMALL_LINE) * 2 + line(TITLE_LINE);
  const row = lines + tokens.spaceMd * 2 + tokens.spaceXxs * 2 + tokens.spaceXxs * 2;

  return row * 2 + 1;
}

// Apple's Paste sets its word in Body, 17 at the default size; 10 above and below leaves room over a medium button's 7.
const PASTE_WORD = 17;
const PASTE_WORD_LINE = 1.25;
const PASTE_INSET = 10;

/** Apple's Paste draws nothing and takes no press once its word no longer fits: the field's height below the accessibility sizes, the word's from them on. */
export function pasteHeight(field: number, fontScale: number): number {
  if (!atAccessibilitySizes(fontScale)) return field;

  return Math.max(field, Math.ceil(PASTE_WORD * PASTE_WORD_LINE * fontScale + PASTE_INSET * 2));
}
