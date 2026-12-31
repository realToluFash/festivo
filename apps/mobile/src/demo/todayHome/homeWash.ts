import { contrast, mixed, rgbOf } from '../../kit/scrim.ts';
import { tokens } from '../../theme/tokens.ts';

const WHITE = rgbOf(tokens.colorInkOnDark);
const SHADE = rgbOf(tokens.colorInk);
/** The white of a pill over the panel. */
export const PILL = 0.22;
const DRAWN = { top: 0.18, foot: 0.34 } as const;
const READS_AT = 4.5;
const STEP = 0.01;
const ALONG = 20;

export interface Wash {
  top: number;
  foot: number;
}

type Colours = readonly [string, string];

export const across = ([from, to]: Colours) => ({
  backgroundColor: from,
  backgroundImage: `linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
});

/** White's least contrast on the panel, over every point of its colours under either end of the wash, on a pill or beside one. */
export function leastContrast([from, to]: Colours, { top, foot }: Wash): number {
  const [first, last] = [rgbOf(from), rgbOf(to)];
  const points = Array.from({ length: ALONG + 1 }, (_, at) => mixed(first, last, at / ALONG));

  return Math.min(
    ...points.flatMap((point) =>
      [top, foot].flatMap((wash) => {
        const under = mixed(point, SHADE, wash);

        return [contrast(WHITE, under), contrast(WHITE, mixed(under, WHITE, PILL))];
      }),
    ),
  );
}

/** The drawn wash, deepened as far as an event's own colours need for white to be read on them. */
export function washFor(colours: Colours): Wash {
  let more = 0;
  const now = () => ({ top: DRAWN.top + more, foot: Math.min(1, DRAWN.foot + more) });
  while (leastContrast(colours, now()) < READS_AT) more += STEP;

  return now();
}

const shade = (alpha: number) => `rgba(${SHADE.join(', ')}, ${alpha.toFixed(2)})`;

export function panelFill(colours: Colours) {
  const { top, foot } = washFor(colours);
  const [from, to] = colours;

  return {
    backgroundColor: from,
    backgroundImage: `linear-gradient(180deg, ${shade(top)} 0%, ${shade(foot)} 100%), linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
  };
}
