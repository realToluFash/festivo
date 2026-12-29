import { describe, expect, it } from 'vitest';

import { type Block, type PartyItem, holds, inColumns } from './seatingPadColumns.ts';
import type { Item } from './seatingRoomItems.ts';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

function parties(count: number): PartyItem[] {
  return [...LETTERS.slice(0, count)].map((key) => ({
    kind: 'party',
    key,
    party: { lead: { id: key }, others: [] } as unknown as PartyItem['party'],
    last: false,
  }));
}

function read(items: readonly (Item | Block)[]): string[] {
  return items.map((item) =>
    item.kind === 'block'
      ? item.columns.map((column) => column.map(({ key }) => key).join('')).join('|')
      : item.kind,
  );
}

describe('the guests held upright', () => {
  it('reads down the first column and then down the second, a page at a time', () => {
    expect(read(inColumns(parties(19), null))).toEqual(['abcd|efgh', 'ijkl|mnop', 'qrs|']);
  });

  it('keeps what is said over the guests above both columns', () => {
    const everyone: Item = { kind: 'everyone', key: 'everyone', last: false };

    expect(read(inColumns([everyone, ...parties(5)], null))).toEqual(['everyone', 'abcd|e']);
  });

  it('closes up behind a carried guest, who stays where the finger took them', () => {
    expect(read(inColumns(parties(10), 'c'))).toEqual(['abcde|fghi', 'j|']);
    expect(read(inColumns(parties(10), 'g'))).toEqual(['abcd|efghi', 'j|']);
  });

  it('keeps the block of a guest carried from it alone', () => {
    expect(read(inColumns(parties(9), 'i'))).toEqual(['abcd|efgh', 'i|']);
    expect(read(inColumns(parties(1), 'a'))).toEqual(['a|']);
  });

  it('finds the block a guest is in', () => {
    const blocks = inColumns(parties(10), null);

    expect(blocks.findIndex((block) => holds(block, 'j'))).toBe(1);
    expect(blocks.findIndex((block) => holds(block, 'z'))).toBe(-1);
  });
});
