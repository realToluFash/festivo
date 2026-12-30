import { expect, it } from 'vitest';

import { restOver } from './answerOverKeys.ts';

/** An 11-inch iPad on its side: 56 of switch, two headings of 41, then the line and its button. */
const NOBODY = { head: 56, top: 138, ends: 293, blank: 20 };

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

it.each([
  ['no further than it has to', 620, 440, 27],
  ['past the switch at most', 620, 500, 56],
  ['not at all where they show', 700, 60, 0],
])('goes to somebody found %s, under the heading that counts them', (_, tall, keys, offset) => {
  const found = { head: 56, top: 138, ends: 199, blank: null };

  expect(restOver(tall, keys, found)).toMatchObject({ offset, holds: false });
});
