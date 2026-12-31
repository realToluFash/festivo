import { describe, expect, it } from 'vitest';

import { bandFit, bandHeights, bandPieces, bandRows, withStatus } from './bandFit.ts';

function fitted(
  band: number,
  mark: number,
  retry: number,
  [whole, status, update]: readonly [number, number, number],
) {
  return bandFit({
    band,
    start: 14,
    end: 6,
    mark,
    retry,
    pillPadding: 14,
    widths: { whole, status, update },
  });
}

describe('the offline band, as OfflineBandFit draws it', () => {
  it('breaks before the dot, and carries at and à down with the hour', () => {
    expect(bandPieces('Offline · as of 09:36')).toEqual({
      whole: 'Offline · as of 09:36',
      status: 'Offline',
      update: '·\u00a0as of 09:36',
    });
    expect(bandPieces('Offline · as of Friday 23 Oct at 23:58').update).toBe(
      '·\u00a0as of Friday 23 Oct at\u00a023:58',
    );
    expect(bandPieces('Hors ligne · mis à jour à 09:36').update).toBe(
      '·\u00a0mis à jour à\u00a009:36',
    );
    expect(bandPieces('Sin conexión · actualizado: 09:36').update).toBe(
      '·\u00a0actualizado: 09:36',
    );
    expect(bandPieces('Offline')).toEqual({ whole: 'Offline', status: 'Offline', update: '' });
  });

  it('keeps Try again beside one line, then two, and puts it under the words past two', () => {
    expect(fitted(353, 16, 62, [142, 48, 92]).place).toBe('line');
    expect(fitted(353, 16, 69, [230, 86, 128]).place).toBe('two');
    expect(fitted(353, 29, 107, [254, 80, 138]).place).toBe('two');
    expect(fitted(353, 29, 120, [360, 118, 214]).place).toBe('under');
    expect(fitted(353, 57, 248, [820, 300, 460]).place).toBe('under');
  });

  it('gives the words the whole band once the button is under them, and wraps a button wider than it', () => {
    expect(fitted(353, 29, 200, [280, 118, 160])).toEqual({
      place: 'under',
      whole: true,
      status: true,
      pillWraps: false,
    });
    expect(fitted(353, 57, 248, [820, 300, 460])).toEqual({
      place: 'under',
      whole: false,
      status: false,
      pillWraps: false,
    });
    expect(fitted(335, 57, 440, [800, 290, 440]).pillWraps).toBe(true);
  });

  it('counts a part of a point as a whole one, so no word is left to wrap by itself', () => {
    const beside = 353 - 14 - 6 - 16 - 8 * 2 - (62 + 28);

    expect(fitted(353, 16, 62, [beside, 0, 0]).place).toBe('line');
    expect(fitted(353, 16, 62, [beside + 0.2, 48, 92]).place).toBe('two');
  });
});

describe('how much room the band takes over a page', () => {
  it('is told by its rows, with Try again on one of its own under the words', () => {
    const rows = [
      [142, 48, 92],
      [230, 86, 128],
      [280, 118, 160],
      [400, 118, 214],
      [820, 300, 460],
    ] as const;

    expect(rows.map((widths) => bandRows(fitted(353, 29, 62, widths)))).toEqual([1, 2, 2, 3, 4]);
  });

  it('has its line and its Try again on one middle', () => {
    expect(bandHeights(1, 44)).toEqual({ drawn: 18.2, pill: 32, middle: 22 });
    const { pill, middle } = bandHeights(2, 44);

    expect([Math.round(pill), Math.round(middle * 2)]).toEqual([51, 59]);
  });
});

it('takes another status before its dot, and keeps its time', () => {
  const words = 'Sem ligação · atualizado: 09:36';

  expect(withStatus(words, 'Continua sem ligação')).toBe(
    'Continua sem ligação · atualizado: 09:36',
  );
  expect(withStatus(words, undefined)).toBe(words);
});
