import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { lineIsHeld, onOneLine } from './overviewStagesFit.ts';
import { TOLD } from './overviewStagesSample.ts';

const HERE = import.meta.dirname;
const DAYS_AWAY = 540;

/** How wide a face draws words: the advances in the app's own font file, without kerning. */
function face(name: 'Bold' | 'Medium') {
  const file = readFileSync(
    join(
      HERE,
      '..',
      '..',
      '..',
      'assets',
      'fonts',
      'instrument-sans',
      `InstrumentSans-${name}.ttf`,
    ),
  );
  const tables = new Map<string, number>();
  for (let at = 12; at < 12 + file.readUInt16BE(4) * 16; at += 16)
    tables.set(file.toString('latin1', at, at + 4), file.readUInt32BE(at + 8));
  const table = (tag: string) => tables.get(tag) ?? 0;
  const [em, metrics] = [
    file.readUInt16BE(table('head') + 18),
    file.readUInt16BE(table('hhea') + 34),
  ];
  const maps = Array.from({ length: file.readUInt16BE(table('cmap') + 2) }, (_, index) => {
    return table('cmap') + file.readUInt32BE(table('cmap') + 8 + index * 8);
  });
  const map = maps.find((at) => file.readUInt16BE(at) === 4) ?? 0;
  const runs = file.readUInt16BE(map + 6) / 2;
  const glyphOf = (code: number): number => {
    const run = Array.from({ length: runs }, (_, index) => index * 2).find(
      (at) => code <= file.readUInt16BE(map + 14 + at),
    );
    const from = map + 16 + runs * 2 + (run ?? 0);
    if (run == null || code < file.readUInt16BE(from)) return 0;
    const offsetAt = from + runs * 4;
    const offset = file.readUInt16BE(offsetAt);
    const shift = file.readInt16BE(from + runs * 2);
    if (offset === 0) return (code + shift) & 0xffff;

    return file.readUInt16BE(offsetAt + offset + (code - file.readUInt16BE(from)) * 2);
  };

  return (words: string, size: number) =>
    [...words].reduce((width, letter) => {
      const glyph = Math.min(glyphOf(letter.codePointAt(0) ?? 0), metrics - 1);

      return width + (file.readUInt16BE(table('hmtx') + glyph * 4) * size) / em;
    }, 0);
}

const BOLD = face('Bold');
const MEDIUM = face('Medium');

function linesOf(words: string, size: number, room: number, wide: typeof BOLD): number {
  let [lines, taken] = [1, 0];
  for (const word of words.split(' ')) {
    const width = wide(word, size);
    if (taken > 0 && taken + width > room) [lines, taken] = [lines + 1, 0];
    lines += Math.max(0, Math.ceil(width / room) - 1);
    taken += (width % room) + wide(' ', size);
  }

  return lines;
}

/** How tall the line under the bar stands on a phone `width` wide, by the drawing: the name's lines, the status's under them, and what is around them. */
function lineTall(facts: readonly string[], scale: number, width: number): number {
  const room = width - 40 - 24 - 10;
  const [name, status] = [15 * scale, 13 * scale];
  const joined = facts.join(onOneLine(' · '));
  const whole = joined.split(' ').every((piece) => MEDIUM(piece, status) <= room);
  const under = (whole ? [joined] : facts).reduce(
    (lines, part) => lines + linesOf(part, status, room, MEDIUM),
    0,
  );

  return (
    linesOf(TOLD.setup.event.name, name, room, BOLD) * Math.ceil(name * 1.3) +
    under * Math.ceil(status * 1.3) +
    19
  );
}

function wordsOf(language: 'en' | 'es' | 'fr' | 'pt') {
  const { eventsScreen, todayScreen } = JSON.parse(
    readFileSync(join(HERE, '..', '..', 'i18n', 'locales', `${language}.json`), 'utf8'),
  ) as Record<'eventsScreen' | 'todayScreen', Record<string, string>>;
  const longest = (words: (string | undefined)[]) =>
    words.reduce<string>(
      (one, other = '') => (MEDIUM(other, 1) > MEDIUM(one, 1) ? other : one),
      '',
    );
  const days = todayScreen.inDaysCapital_other?.replace('{{count, number}}', String(DAYS_AWAY));

  return [
    longest([eventsScreen.draft, eventsScreen.live]),
    longest([days, todayScreen.tomorrowCapital, todayScreen.today]),
  ];
}

describe('the line under the bar with the longest status of each language (sc-190512)', () => {
  const held = (language: Parameters<typeof wordsOf>[0], phone: readonly number[]) => {
    const [width = 0, height = 0, status = 0, ...scales] = phone;

    return scales.filter((scale) =>
      lineIsHeld(status + 56 + lineTall(wordsOf(language), scale, width), height - 112),
    );
  };
  const ANDROID = [360, 640, 24, 1, 1.15, 1.3, 1.5, 1.8, 2];
  const IPHONE = [393, 852, 54, 1, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571];
  const IPHONE_SE = [375, 667, 20, 1, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571];

  it('is measured with the app’s own words', () => {
    expect((['es', 'fr', 'pt'] as const).map(wordsOf)).toEqual([
      ['Publicado', 'En 540 días'],
      ['Brouillon', 'Aujourd’hui'],
      ['Publicado', 'Em 540 dias'],
    ]);
    expect(
      [1.786, 2, 2.143, 3.571].map((at) => lineTall(['Draft', 'In 54 days'], at, 360)),
    ).toEqual([120, 131, 140, 351]);
  });

  it.each(['en', 'es', 'fr', 'pt'] as const)(
    'is held in %s at every size on 360 by 640 and 393 by 852',
    (language) => {
      expect(held(language, ANDROID)).toEqual(ANDROID.slice(3));
      expect(held(language, IPHONE)).toEqual(IPHONE.slice(3));
    },
  );

  it('gives way one size sooner on an iPhone SE where the status takes a second line', () => {
    expect(held('en', IPHONE_SE)).toEqual([1, 1.353, 1.786, 2.143, 2.643]);
    for (const language of ['es', 'fr', 'pt'] as const)
      expect(held(language, IPHONE_SE)).toEqual([1, 1.353, 1.786, 2.143]);
  });
});
