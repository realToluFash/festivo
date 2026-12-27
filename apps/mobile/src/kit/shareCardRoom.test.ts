import { expect, it } from 'vitest';

import { tokens } from '../theme/tokens.ts';
import { heldWidth } from './heldWidth.ts';
import { unsureBeside } from './shareCardRoom.ts';

const wide = { title: 200, act: 150, check: 180 };
const needs = 201 + tokens.spaceLg + 150 + tokens.spaceSm + 180;

it('puts the actions beside a title that keeps one line, and below once it is a point short', () => {
  expect(unsureBeside({ ...wide, room: needs })).toBe(true);
  expect(unsureBeside({ ...wide, room: needs - 1 })).toBe(false);
});

it('waits for every width before it moves the actions', () => {
  for (const missing of ['room', 'title', 'act', 'check'] as const)
    expect(unsureBeside({ ...wide, room: 10, [missing]: 0 })).toBe(true);
});

it('holds the wider face, counting the turning mark and its gap', () => {
  const faces = [
    { words: 'Check status', mark: 0 },
    { words: 'Checking…', mark: 16 },
  ];
  const at = (rest: number, busy: number) =>
    heldWidth(faces, (words) => (words === 'Check status' ? rest : busy));

  expect(at(90, 80)).toBe(81 + 16 + tokens.spaceSm);
  expect(at(120.4, 80)).toBe(122);
});

it('holds no width until both faces are measured', () => {
  const widths: Record<string, number> = { a: 40 };

  expect(
    heldWidth(
      [
        { words: 'a', mark: 0 },
        { words: 'b', mark: 16 },
      ],
      (words) => widths[words],
    ),
  ).toBeNull();
});
