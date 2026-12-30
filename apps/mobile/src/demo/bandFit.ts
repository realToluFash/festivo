export const BAND_WORDS = { size: 14, line: 1.3, mark: 16, gap: 8, pill: 32 } as const;

const DOT = ' · ';
const HANGING = / (at|à) (?=\d)/gu;

export interface BandPieces {
  whole: string;
  status: string;
  update: string;
}

/** The words of the band as it may break them: before the dot, and never between "at" or "à" and the hour. */
export function bandPieces(words: string): BandPieces {
  const whole = words.replace(HANGING, ' $1\u00a0');
  const [status = '', ...rest] = whole.split(DOT);

  return { whole, status, update: rest.length === 0 ? '' : `·\u00a0${rest.join(DOT)}` };
}

export type BandPlace = 'line' | 'two' | 'under';

export interface BandFit {
  place: BandPlace;
  /** Under the words, whether they still go on one line, and whether the status goes whole beside the mark. */
  whole: boolean;
  status: boolean;
  pillWraps: boolean;
}

/** Try again stays beside the words while they take two lines at most, and goes under them past that. */
export function bandFit({
  band,
  start,
  end,
  mark,
  retry,
  pillPadding,
  widths,
}: {
  band: number;
  start: number;
  end: number;
  mark: number;
  retry: number;
  pillPadding: number;
  widths: Record<keyof BandPieces, number>;
}): BandFit {
  const { gap } = BAND_WORDS;
  const pill = Math.ceil(retry) + pillPadding * 2;
  const beside = band - start - end - mark - gap * 2 - pill;
  const under = band - start * 2;
  const fits = (width: number, room: number) => Math.ceil(width) <= room;
  const place = fits(widths.whole, beside)
    ? 'line'
    : fits(widths.status, beside) && fits(widths.update, beside)
      ? 'two'
      : 'under';

  return {
    place,
    whole: fits(widths.whole, under - mark - gap),
    status: fits(widths.status, under - mark - gap),
    pillWraps: pill > under,
  };
}
