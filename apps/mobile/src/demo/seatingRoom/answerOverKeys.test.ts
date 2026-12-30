import { expect, it } from 'vitest';

import { restOver } from './answerOverKeys.ts';

/** An 11-inch iPad on its side: 56 of switch, two headings of 41, then the line and its button. */
const NOBODY = { head: 56, top: 138, ends: 293, blank: 20, starts: null };

it.each([
  ['stays at its top where the answer is whole over the keys', 700, 60, NOBODY, 0, false],
  ['rests past the headings, the switch staying', 620, 415, NOBODY, 82, true],
  ['gives up the blank over the line before the switch', 620, 440, NOBODY, 101, true],
  ['lets the switch go where the two do not fit', 620, 455, NOBODY, 138, false],
  ['shows the whole button where the line does not fit either', 620, 520, NOBODY, 181, false],
])('%s', (_, tall, keys, answer, offset, holds) => {
  const rest = restOver(tall, keys, answer);
  const [covered, seen] = [holds ? answer.head : 0, rest.offset + tall - keys];

  expect(rest).toMatchObject({ offset, holds });
  expect(answer.ends - answer.blank).toBeLessThanOrEqual(seen);
  if (offset < 181) expect(answer.top + answer.blank).toBeGreaterThanOrEqual(rest.offset + covered);
  expect(answer.ends + rest.foot).toBeGreaterThanOrEqual(rest.offset + tall);
});

/** The switch, 44 down the line that says how many more it includes, two headings, then a party. */
const FOUND = { head: 86, top: 168, ends: 229, blank: 7, starts: [44, 86, 127] };

it.each([
  ['at its top where they show', 700, 60, FOUND, 0],
  ['from the line under the switch', 620, 415, FOUND, 44],
  ['from the headings', 620, 440, FOUND, 86],
  ['from the heading that counts them', 620, 480, FOUND, 127],
  ['from their own row where it does not fit under the heading', 620, 520, FOUND, 168],
  ['past the blank over their words where that does not fit either', 620, 570, FOUND, 175],
])('shows somebody found %s, cutting no line', (_, tall, keys, found, offset) => {
  const rest = restOver(tall, keys, found);

  expect(rest).toMatchObject({ offset, holds: false });
  expect(found.ends + rest.foot).toBeGreaterThanOrEqual(rest.offset + tall);
});
