import type { ServiceView } from '@soirely/domain';

import type { LayoutKind } from '../layout/classify.ts';

/** How Service lays out its room: the phone's own Service, the room in one column on a tablet upright, or beside its docked panel on its side (sc-114849). */
export type RoomShape = 'phone' | 'column' | 'side';

export function roomShape(kind: LayoutKind): RoomShape {
  if (kind === 'phone') return 'phone';

  return kind === 'tabletPortrait' ? 'column' : 'side';
}

/** The app draws Team as a tab of its own (sc-36034), never as one of the room's views. */
export type RoomView = Exclude<ServiceView, 'team'>;

export type RoomBlock = 'offline' | 'views' | 'going' | 'sections' | 'plan' | 'list' | 'alerts';

/** The room under Service's header, top to bottom, on a tablet upright: Alerts stay in the page while a table's card is open. */
export function columnOrder(
  view: RoomView,
  room: { offline: boolean; hasPlan: boolean; manage: boolean },
): readonly RoomBlock[] {
  const top: RoomBlock[] = [...(room.offline ? (['offline'] as const) : []), 'views'];
  if (view === 'going') return [...top, 'going'];

  return [
    ...top,
    ...(room.hasPlan ? (['sections'] as const) : []),
    view,
    ...(room.manage ? (['alerts'] as const) : []),
  ];
}

export function alertsWidth(shape: Exclude<RoomShape, 'phone'>): number | undefined {
  return shape === 'side' ? 320 : undefined;
}

export interface ViewsA11y {
  row: 'tablist' | undefined;
  role: 'tab' | 'togglebutton';
  state: { selected: boolean } | { checked: boolean };
}

/** Pressed buttons on a tablet upright, as both boards draw them; the phone and the tablet on its side keep the tab row. */
export function viewsA11y(shape: RoomShape, on: boolean): ViewsA11y {
  return shape === 'column'
    ? { row: undefined, role: 'togglebutton', state: { checked: on } }
    : { row: 'tablist', role: 'tab', state: { selected: on } };
}

/** Where the offline line for a refused request action shows, and which copy a screen reader is given: the card's, while it is open. */
export function offlineLines(
  shape: RoomShape,
  refused: boolean,
  cardOpen: boolean,
): { page: 'said' | 'quiet' | null; card: boolean } {
  if (!refused) return { page: null, card: false };
  const inCard = shape === 'column' && cardOpen;

  return { page: inCard ? 'quiet' : 'said', card: inCard };
}

/** The narrowest a List column may be: its widest word as drawn, rounded up a whole point, so a word wraps between words and is never cut inside one, as the demo's table keeps it (sc-114849). */
export function columnFloor(
  words: readonly string[],
  widths: Readonly<Record<string, number>>,
): number {
  return Math.ceil(Math.max(0, ...words.map((word) => widths[word] ?? 0))) + 1;
}
