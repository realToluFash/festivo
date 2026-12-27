import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8');
const budget = read('budget.css');
const plan = read('plan.css');
const pieces = read('../../../components/SettingsParts.css');

const INNER_PADDING = 24;
const SECOND_LINE_TOP = 43;

function piece(number: number) {
  const rule =
    new RegExp(`\\n\\.desk-piece\\.p${number} \\{([^}]*)\\}`, 'u').exec(pieces)?.[1] ?? '';
  const px = (name: string) => {
    const value = new RegExp(`\\s${name}: (\\d+)px;`, 'u').exec(rule)?.[1];
    return value == null ? null : Number(value);
  };
  const [top, right, width] = [px('top'), px('right'), px('width')];
  const turn = /rotate\((-?\d+)deg\)/u.exec(rule)?.[1];
  if (top == null || right == null || width == null || turn == null) {
    throw new Error(`.desk-piece.p${number} is not drawn as this test reads it`);
  }

  const height = px('height') ?? 8;
  const angle = (Number(turn) * Math.PI) / 180;
  const [sin, cos] = [Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle))];

  return {
    reach: right + width / 2 + (width * cos + height * sin) / 2 - INNER_PADDING,
    bottom: top + height / 2 + (width * sin + height * cos) / 2,
  };
}

function wide(selector: string): number {
  const block = budget.split('@container bt-card (width >= 560px) {')[1]?.split('\n}\n')[0] ?? '';
  const rule = block.split(`${selector} {`)[1]?.split('}')[0] ?? '';

  return Number(/max-width: calc\(100% - (\d+)px\);/u.exec(rule)?.[1]);
}

describe("the confetti on Budget's cards (sc-210937)", () => {
  it('follows the card’s own width, and goes below 560 px', () => {
    expect(budget).toMatch(/\n\.bt-card \{[^}]*container: bt-card \/ inline-size;/u);
    expect(budget).toMatch(
      /@container bt-card \(width < 560px\) \{\s*\.bt-card > \.desk-piece \{\s*display: none;/u,
    );
  });

  it('never draws the piece nearest the words', () => {
    expect(budget).toMatch(/\n\.bt-card > \.p6 \{\s*display: none;/u);
  });

  it.each([1, 2, 3, 4, 5])('keeps the words clear of piece %i from 560 px', (number) => {
    const { reach, bottom } = piece(number);

    expect(reach).toBeLessThan(wide('.bt-card-inner > :first-child'));
    if (bottom > SECOND_LINE_TOP) {
      expect(reach).toBeLessThan(wide('.bt-card-inner > *'));
    }
  });

  it('fits every piece but the lowest in Against plan’s card at its least height (sc-212773)', () => {
    const least = Number(/\.plan-card \.bt-card \{\s*min-height: (\d+)px;/u.exec(plan)?.[1]);

    expect(least).toBe(150);
    expect([1, 2, 3, 4, 5].filter((number) => piece(number).bottom > least)).toEqual([5]);
  });
});
