import { contrast, mixed, rgbOf } from '../../kit/scrim.ts';
import { tokens } from '../../theme/tokens.ts';
import { PILL } from '../todayHome/homeWash.ts';

type Colours = readonly [string, string];

const WHITE = rgbOf(tokens.colorInkOnDark);
const SHADE = rgbOf(tokens.colorInk);
/** As drawn: at the card's head, its middle and its foot. */
const DRAWN = [0.3, 0.44, 0.66] as const;
const READS_AT = 4.5;
const STEP = 0.01;
const ALONG = 20;
/** How far over the card's colours its pills run, from its head's own corner. */
const PILLS_END = 0.6;

/** White's least contrast on a pill, over the card's colours as far as `end` under one depth of shade. */
export function leastOnPill([from, to]: Colours, shade: number, end: number): number {
  const [first, last] = [rgbOf(from), rgbOf(to)];

  return Math.min(
    ...Array.from({ length: ALONG + 1 }, (_, at) => {
      const under = mixed(mixed(first, last, (end * at) / ALONG), SHADE, shade);

      return contrast(WHITE, mixed(under, WHITE, PILL));
    }),
  );
}

function deepEnough(colours: Colours, drawn: number, end: number): number {
  let shade = drawn;
  while (leastOnPill(colours, shade, end) < READS_AT) shade += STEP;

  return shade;
}

/** The drawn shade, deepened at the head and the middle only as far as an event's own colours need for white to be read on them. */
export function cardShade(colours: Colours): readonly [number, number, number] {
  const head = deepEnough(colours, DRAWN[0], PILLS_END);
  const middle = Math.max(head, deepEnough(colours, DRAWN[1], 1));

  return [head, middle, Math.max(DRAWN[2], middle)];
}

export function cardShadeFill(colours: Colours): string {
  const [head, middle, foot] = cardShade(colours).map(
    (alpha) => `rgba(${SHADE.join(', ')}, ${alpha.toFixed(2)})`,
  );

  return `linear-gradient(180deg, ${head} 0%, ${middle} 45%, ${foot} 100%)`;
}
