import { type FloorItem, isRoundShape } from '@soirely/domain';

import { type Point, TARGET } from '../../kit/seatingRoom.ts';
import type { Box } from './seatingPadBeside.ts';
import { acrossAt, frameCorners, nameThatFits, turnAt, wideOf } from './seatingPadFrame.ts';
import { chairSpots } from './seatingRoomSight.ts';

type Table = Extract<FloorItem, { kind: 'table' }>;

export const NAME = 13;
export const COUNT = 12;
const COUNT_FOOT = 12;
const TWO_LINES = 26;
const ROOM_FOR_WORDS = 0.9;
const RING_EDGE = 1;
const COUNT_CLEAR = 4;

export interface Drawn {
  s: number;
  scale: number;
  /** How wide this item's count is at `COUNT`, or null until it has been measured. */
  count: number | null;
}

export interface TableWords {
  words: string;
  /** The count is written under the name. */
  both: boolean;
  grown: number;
  slants: boolean;
  across: number;
  tall: number;
  room: number;
}

/** What is written on a table: its name, and its count while that stands clear of the table's edge. */
export function tableWords(item: Table, name: string, { s, scale, count }: Drawn): TableWords {
  const { shape, widthCm, lengthCm, rotation } = item.one;
  const round = isRoundShape(shape);
  const slants = !round && rotation % 90 !== 0;
  const across = round ? widthCm * s : acrossAt(item.one, s, 0);
  const tall = round ? across : acrossAt({ ...item.one, rotation: rotation + 90 }, s, 0);
  const room = (slants ? Math.max(widthCm, lengthCm) * s : across) * ROOM_FOR_WORDS;
  const grown = Math.max(1, Math.min(scale, tall / (2 * TWO_LINES)));
  const fits = (wide: number) => {
    if (round)
      return across / 2 - RING_EDGE - Math.hypot(wide / 2, COUNT_FOOT * grown) >= COUNT_CLEAR;
    const spare = slants ? acrossAt(item.one, s, TWO_LINES * grown * 0.4) * ROOM_FOR_WORDS : room;

    return tall >= TWO_LINES * grown && wide <= spare;
  };

  return {
    words: tall < NAME ? '' : nameThatFits(name, room, NAME * grown),
    both: count != null && fits(count * grown),
    grown,
    slants,
    across,
    tall,
    room,
  };
}

export interface LooseWords extends Point {
  anchor: 'start' | 'middle' | 'end';
  size: number;
}

const LOOSE_FROM = 0.2;
const OFF_CHAIR = 14;

/** A row's name stands before its first chair and a single seat's after it: neither has a table to write on. */
export function looseWords(item: FloorItem, { s, scale }: Omit<Drawn, 'count'>): LooseWords | null {
  const { r, spots } = chairSpots(item, s);
  const [first] = spots;
  if (s < LOOSE_FROM || first == null) return null;
  const away = Math.max(1, Math.hypot(first.x, first.y));
  const way = item.kind === 'row' ? { x: first.x / away, y: first.y / away } : { x: 1, y: 0 };
  const level = Math.abs(way.x) > Math.abs(way.y);

  return {
    x: first.x + way.x * (r + OFF_CHAIR),
    y: first.y + way.y * (r + OFF_CHAIR),
    anchor: level ? (way.x < 0 ? 'end' : 'start') : 'middle',
    size: COUNT * Math.min(scale, 1.4),
  };
}

/** What is written for an item, in px about its middle. */
export function labelBox(item: FloorItem, name: string, drawn: Drawn): Box | null {
  if (item.kind !== 'table') {
    const at = looseWords(item, drawn);
    if (at == null) return null;
    const width = wideOf(name, at.size);
    const before = { start: 0, middle: width / 2, end: width }[at.anchor];

    return { left: at.x - before, top: at.y - at.size / 2, width, height: at.size };
  }
  const { words, both, grown } = tableWords(item, name, drawn);
  if (words === '') return null;
  const width = Math.max(
    wideOf(words, NAME * grown),
    both && drawn.count != null ? drawn.count * grown : 0,
  );
  const [top, foot] = both ? [-NAME, COUNT_FOOT] : [-NAME / 2, NAME / 2];

  return { left: -width / 2, top: top * grown, width, height: (foot - top) * grown };
}

/** A corner of the frame, clockwise from its top left, or the one that turns the item. */
export type Handle = number | 'turn';

export interface Grab {
  does: Handle;
  at: Point;
}

export function grabsOf(
  item: FloorItem,
  s: number,
  { corners, turns }: { corners: boolean; turns: boolean },
): Grab[] {
  return [
    ...(corners ? frameCorners(item, s).map((at, does): Grab => ({ does, at })) : []),
    ...(turns ? [{ does: 'turn', at: turnAt(item, s) } as const] : []),
  ];
}

export interface Label {
  item: FloorItem;
  box: Box | null;
}

/** The handles whose touch area covers none of what is written for the other items. */
export function clearGrabs(
  item: FloorItem,
  s: number,
  grabs: readonly Grab[],
  labels: readonly Label[],
): Grab[] {
  const covers = ({ x, y }: Point, { item: other, box }: Label) => {
    if (box == null || other.one.id === item.one.id) return false;
    const left = (other.one.xCm - item.one.xCm) * s + box.left;
    const top = (other.one.yCm - item.one.yCm) * s + box.top;
    const reach = TARGET / 2;

    return (
      x - reach < left + box.width &&
      left < x + reach &&
      y - reach < top + box.height &&
      top < y + reach
    );
  };

  return grabs.filter(({ at }) => !labels.some((label) => covers(at, label)));
}
