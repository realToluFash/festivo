import type { RunOutGuest, RunOutPanelRead } from '@soirely/domain';

export type ChangedGuest = RunOutPanelRead['changed'][number];

export type Refusal = RunOutGuest['refused'][string];

/** An item run out, and the course its choice panel reads. */
export interface RunOutTarget {
  course: string;
  item: string;
  name: string | null;
  waiting: number;
}

export interface BulkRow {
  kind: 'serve' | 'without' | 'ask';
  with: string | null;
  name: string | null;
  covers: number;
  stands: boolean;
}

export interface ChooseOption {
  kind: 'serve' | 'without';
  with: string | null;
  name: string | null;
  refused: Refusal | null;
}

export const bulkKey = (row: Pick<BulkRow, 'kind' | 'with'>): string =>
  row.kind === 'ask' ? 'ask' : (row.with ?? '');

/** Each course item as Serve…, then Serve without, then Ask each guest (sc-59426); the one standing reads as a line, never a button. */
export function bulkRows(panel: RunOutPanelRead): BulkRow[] {
  const standing = panel.standing;
  const stands = (key: string | null) => standing != null && !standing.ask && standing.with === key;

  return [
    ...panel.choices.map((one): BulkRow => ({
      kind: 'serve',
      with: one.key,
      name: one.name,
      covers: one.covers,
      stands: stands(one.key),
    })),
    {
      kind: 'without',
      with: null,
      name: null,
      covers: panel.without.covers,
      stands: stands(null),
    },
    {
      kind: 'ask',
      with: null,
      name: null,
      covers: panel.ask.covers,
      stands: standing?.ask === true,
    },
  ];
}

/** While anyone waiting is asked at their table, a Serve confirmation says they stay asked (sc-59426). */
export function staysAsked(panel: RunOutPanelRead, row: Pick<BulkRow, 'kind'>): boolean {
  return row.kind !== 'ask' && panel.waiting.some((one) => one.askedAt != null);
}

function isChanged(guest: RunOutGuest | ChangedGuest): guest is ChangedGuest {
  return 'with' in guest;
}

/** Choose for…: the course's items not already on their plate, then Serve without unless it would empty their order or is what they have now. */
export function chooseOptions(
  panel: RunOutPanelRead,
  guest: RunOutGuest | ChangedGuest,
): ChooseOption[] {
  const now = isChanged(guest) ? guest.with : undefined;
  const items = panel.choices
    .filter((one) => !guest.has.includes(one.key) && one.key !== now)
    .map((one): ChooseOption => ({
      kind: 'serve',
      with: one.key,
      name: one.name,
      refused: guest.refused[one.key] ?? null,
    }));
  const without = guest.emptied !== true && now !== null;

  return without ? [...items, { kind: 'without', with: null, name: null, refused: null }] : items;
}

/** The value a Choose or a kitchen line carries, so focus can go back to it once the panel closes. */
export function runOutOpener(target: Pick<RunOutTarget, 'course' | 'item'>): string {
  return `${target.course}:${target.item}`.replace(/["\\]/gu, '-');
}
