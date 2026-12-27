import type { ChairState, WaitingParty } from '@soirely/domain';
import { listFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

import type { ListRow, ListTab } from './seatingList.ts';
import type { SeatingView } from './seatingViewKept.ts';

/** Where a screen reader goes when the last row leaves its tab: the tab's empty line. */
export const LIST_EMPTY = 'empty';

/** A tap on a row opens it, a tap on the open row closes it, and opening one closes any other (sc-138425). */
export function toggledRow(open: string | null, id: string): string | null {
  return open === id ? null : id;
}

/** While a party is picked, the "Now pick a table for…" bar shows unless a sheet or a short row's sheet is over the room; a short or swap choice in place, under a List row or in a tablet's Floor plan or Tables, keeps it, and its Cancel closes that choice too (sc-138425, #145113, sc-187723). */
export function pickBar(open: { kind: string; inPlace?: boolean } | null): {
  shown: boolean;
  cancelCloses: boolean;
} {
  const short = open?.kind === 'short';
  const inView = (short || open?.kind === 'swap') && open?.inPlace === true;

  return { shown: open == null || inView, cancelCloses: short || inView };
}

/** A switch of View closes the open row and its chosen chair, as the demo does (sc-138425). */
export function openAfterView(
  open: string | null,
  was: SeatingView,
  now: SeatingView,
): string | null {
  return was === now ? open : null;
}

/** What one of an open row's chairs offers: a pill beside it while a guest is picked, which stays offline for the caller to draw off (sc-5034), or, with nobody picked, the Seats sheet's actions once it is chosen (sc-4027). */
export interface ChairOffer {
  pill: 'seat' | 'swap' | 'beingMoved' | null;
  choosable: boolean;
  acts: readonly ('unseat' | 'move' | 'mark')[];
}

export function chairOffer({
  state,
  guestId,
  party,
  editable,
  chosen,
}: {
  state: ChairState;
  guestId: string | null;
  party: WaitingParty | null;
  editable: boolean;
  chosen: boolean;
}): ChairOffer {
  if (party != null) {
    const pill =
      state === 'taken' && guestId === party.lead.id
        ? 'beingMoved'
        : state === 'empty'
          ? 'seat'
          : state === 'taken'
            ? 'swap'
            : null;

    return { pill, choosable: false, acts: [] };
  }
  if (!editable) return { pill: null, choosable: false, acts: [] };

  return {
    pill: null,
    choosable: true,
    acts: !chosen ? [] : state === 'taken' ? ['unseat', 'move', 'mark'] : ['mark'],
  };
}

/** The next row on the tab, or the one before when the row was last, or the tab's empty line (WCAG 2.2 §2.4.3). */
export function focusAfter(
  before: readonly string[],
  now: readonly string[],
  gone: string,
): string {
  const still = new Set(now);
  const at = before.indexOf(gone);
  const after = before.slice(at + 1).find((id) => still.has(id));
  const earlier = before
    .slice(0, Math.max(at, 0))
    .reverse()
    .find((id) => still.has(id));

  return after ?? earlier ?? LIST_EMPTY;
}

/** An open row stays open while it is on its tab; one that leaves it closes, and none opens in its place. Only a row that left the tab it is still on moves a screen reader on. */
export function stillOpen({
  open,
  before,
  now,
}: {
  open: string | null;
  before: { tab: ListTab; ids: readonly string[] };
  now: { tab: ListTab; ids: readonly string[] };
}): { open: string | null; focus: string | null } {
  if (open == null || now.ids.includes(open)) return { open, focus: null };
  if (before.tab !== now.tab || !before.ids.includes(open)) return { open: null, focus: null };

  return { open: null, focus: focusAfter(before.ids, now.ids, open) };
}

/** The List's Name column on a tablet: the shape in the desk's words (sc-4016). */
export function listShapeWords(t: TFunction, row: ListRow): string {
  const { item } = row;

  if (item.kind === 'row') return t('seating.rowOf', { count: item.one.seats });
  if (item.kind === 'seat') return t('seating.singleSeat');

  return t(
    {
      round: 'seating.shapeRound',
      rectangular: 'seating.shapeRectangular',
      head: 'seating.shapeHead',
      cocktail: 'seating.shapeCocktail',
    }[item.one.shape],
  );
}

/** The List's Seated column, as the desk has it: two names, then how many more, or Nobody yet (sc-4016). */
export function listSeatedWords(t: TFunction, locale: string, row: ListRow): string {
  const names = row.seated.map((name) => (name === '' ? t('seating.held') : name));

  if (names.length === 0) return t('seating.listNobodyYet');
  if (names.length <= 2) return listFormat(locale, { type: 'conjunction' }).format(names);

  return t('seating.listAndMore', { names: names.slice(0, 2).join(', '), count: names.length - 2 });
}

/** How far the List scrolls to show what a tap opened under a row whole: the least that does, never so far that the top of the line tapped goes under the pane's `top`, and 0 when it shows already (sc-138425). */
export function revealBy({
  pane,
  top,
  opened,
  gap,
  tapped,
}: {
  pane: { y: number; height: number };
  top: number;
  opened: { y: number; height: number };
  gap: number;
  /** The window y of the top of the line tapped. */
  tapped: number;
}): number {
  const below = opened.y + opened.height + gap - (pane.y + pane.height);
  const room = tapped - (pane.y + top);

  return Math.max(0, Math.min(below, room));
}

/** How far a panel scrolls, up or down, to show a refused field and its error whole: 0 when they show already, and the error's end first where the two are taller than the room (sc-214522). */
export function refusalBy({
  sight,
  field,
  gap,
}: {
  sight: { y: number; height: number };
  field: { y: number; height: number };
  gap: number;
}): number {
  const above = field.y - sight.y;
  const below = field.y + field.height - (sight.y + sight.height);
  const spare = sight.height - field.height;
  if (spare < 0) return below;
  const clear = Math.min(gap, spare / 2);
  if (above < 0) return above - clear;

  return below > 0 ? below + clear : 0;
}

/** `revealBy` for a List inside a column that scrolls too (sc-203931). The column goes first, by no more than brings the List's foot into it: a List at its own end cannot show what is below the screen. */
export function revealInColumn({
  column,
  pane,
  top,
  opened,
  gap,
  tapped,
}: Parameters<typeof revealBy>[0] & { column: { y: number; height: number } }): {
  column: number;
  pane: number;
} {
  const columnEnd = column.y + column.height;
  const paneEnd = pane.y + pane.height;
  const by = Math.min(
    Math.max(0, paneEnd - columnEnd),
    revealBy({ pane: column, top: 0, opened, gap, tapped }),
  );
  const from = Math.max(column.y, pane.y + top - by);
  const to = Math.min(columnEnd, paneEnd - by);

  return {
    column: by,
    pane: revealBy({
      pane: { y: from, height: to - from },
      top: 0,
      opened: { y: opened.y - by, height: opened.height },
      gap,
      tapped: tapped - by,
    }),
  };
}
