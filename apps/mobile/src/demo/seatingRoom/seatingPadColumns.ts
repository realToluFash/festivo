import type { Item } from './seatingRoomItems.ts';

export type PartyItem = Extract<Item, { kind: 'party' }>;

/** Guests in two columns, read down the first and then down the second. */
export interface Block {
  kind: 'block';
  key: string;
  columns: readonly [readonly PartyItem[], readonly PartyItem[]];
}

/** As many rows as the board shows of the guests held upright, so that each block is read as one page. */
export const DOWN = 4;

function blockOf(parties: readonly PartyItem[], index: number): Block {
  return {
    kind: 'block',
    key: `${index}`,
    columns: [parties.slice(0, DOWN), parties.slice(DOWN)],
  };
}

/** The guest on their way over the room stays in the column they left, where the finger took them, and the others close up. */
function withCarried(blocks: readonly Block[], carried: PartyItem, at: number): Block[] {
  const index = Math.floor(at / (2 * DOWN));
  const within = at % (2 * DOWN);
  const side = within < DOWN ? 0 : 1;
  const spot = within % DOWN;
  const from = blocks[index] ?? blockOf([], index);
  const column = from.columns[side];
  const joined = [...column.slice(0, spot), carried, ...column.slice(spot)];
  const block: Block = {
    ...from,
    columns: side === 0 ? [joined, from.columns[1]] : [from.columns[0], joined],
  };

  return [...blocks.slice(0, index), block, ...blocks.slice(index + 1)];
}

export function inColumns(items: readonly Item[], carriedId: string | null): (Item | Block)[] {
  const parties = items.filter((item) => item.kind === 'party');
  const others = items.filter((item) => item.kind !== 'party');
  const at = parties.findIndex(({ key }) => key === carriedId);
  const carried = parties[at];
  const rest = carried == null ? parties : parties.filter((party) => party !== carried);
  const blocks = Array.from({ length: Math.ceil(rest.length / (2 * DOWN)) }, (_, index) =>
    blockOf(rest.slice(index * 2 * DOWN, (index + 1) * 2 * DOWN), index),
  );

  return [...others, ...(carried == null ? blocks : withCarried(blocks, carried, at))];
}

export function holds(item: Item | Block, key: string): boolean {
  return item.kind === 'block'
    ? item.columns.some((column) => column.some((party) => party.key === key))
    : item.key === key;
}
