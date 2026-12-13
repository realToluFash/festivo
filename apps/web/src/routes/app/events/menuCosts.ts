import type { DishPrice, EventMenu, MenuCostSent, Violation } from '@soirely/api-client';
import { type MoneyLanguage, readAmount, typedAmount } from '@soirely/domain';

/** Costs (sc-164045): every plain dish and every variant on an event's menu with its Cost, saved together. */

export interface CostRow {
  key: string;
  dishId: string;
  variantId: string | null;
  dish: string;
  variant: string | null;
  children: boolean;
  saved: DishPrice | null;
}

export interface CostCourse {
  id: string;
  name: string;
  rows: CostRow[];
}

/** What a member typed, by row key; a row not here shows what is saved, so another member's Cost fills it. */
export type Typed = Readonly<Record<string, string>>;

const rowKey = (dishId: string, variantId: string | null): string =>
  variantId == null ? dishId : `${dishId}/${variantId}`;

export function costCourses(menu: EventMenu): CostCourse[] {
  return menu.courses
    .filter((course) => course.dishes.length > 0)
    .map((course) => ({
      id: course.id,
      name: course.name,
      rows: course.dishes.flatMap((dish): CostRow[] =>
        dish.variants.length === 0
          ? [
              {
                key: rowKey(dish.id, null),
                dishId: dish.id,
                variantId: null,
                dish: dish.name,
                variant: null,
                children: false,
                saved: dish.cost ?? null,
              },
            ]
          : dish.variants.map((one) => ({
              key: rowKey(dish.id, one.id),
              dishId: dish.id,
              variantId: one.id,
              dish: dish.name,
              variant: one.name,
              children: one.for === 'children',
              saved: one.cost ?? null,
            })),
      ),
    }));
}

export const allRows = (courses: readonly CostCourse[]): CostRow[] =>
  courses.flatMap((one) => one.rows);

export const fieldId = (key: string): string => `mcost-${key.replace('/', '-')}`;

export const nameOf = (row: CostRow): string =>
  row.variant == null ? row.dish : `${row.dish}, ${row.variant}`;

export const savedText = (row: CostRow, language: MoneyLanguage): string =>
  row.saved == null ? '' : typedAmount(row.saved.amount, language, row.saved.currency);

export const unpricedCount = (rows: readonly CostRow[]): number =>
  rows.filter((one) => one.saved == null).length;

/** The amount as typed, null when blank, or 'wrong' when it is not a number the currency takes. */
export function readCost(
  typed: string,
  language: MoneyLanguage,
  currency: string,
): string | null | 'wrong' {
  if (typed.trim() === '') return null;

  return readAmount(typed, language, currency) ?? 'wrong';
}

function differs(row: CostRow, read: string | null | 'wrong', currency: string): boolean {
  if (read === 'wrong') return true;
  if (read == null || row.saved == null) return read != null || row.saved != null;

  return row.saved.currency !== currency || Number(row.saved.amount) !== Number(read);
}

/** The rows whose field holds something other than what is saved, in list order. */
export function changedKeys(
  rows: readonly CostRow[],
  typed: Typed,
  language: MoneyLanguage,
  currency: string,
): string[] {
  return rows
    .filter((row) => {
      const value = typed[row.key];

      return value != null && differs(row, readCost(value, language, currency), currency);
    })
    .map((row) => row.key);
}

export type Plan =
  | { kind: 'none' }
  | { kind: 'wrong'; keys: string[] }
  | { kind: 'send'; keys: string[]; costs: MenuCostSent[] };

/** What Save costs does: nothing when nothing changed, refuses what is not a number before sending, or sends every changed row. */
export function planSave(
  rows: readonly CostRow[],
  typed: Typed,
  language: MoneyLanguage,
  currency: string,
): Plan {
  const keys = changedKeys(rows, typed, language, currency);
  if (keys.length === 0) return { kind: 'none' };
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const read = keys.map((key) => [key, readCost(typed[key] ?? '', language, currency)] as const);
  const wrong = read.filter(([, value]) => value === 'wrong').map(([key]) => key);
  if (wrong.length > 0) return { kind: 'wrong', keys: wrong };

  return {
    kind: 'send',
    keys,
    costs: read.flatMap(([key, amount]) => {
      const row = byKey.get(key);
      if (row == null || amount === 'wrong') return [];

      return [
        {
          dish: row.dishId,
          variant: row.variantId,
          cost: amount == null ? null : { amount, currency },
        },
      ];
    }),
  };
}

export type Refusal = 'number' | 'other';

/** The API's refusals by row key: a number refused gets the client's own line, anything else the not-saved line. */
export function refusedRows(
  keys: readonly string[],
  violations: readonly Violation[],
): Record<string, Refusal> {
  const refused: Record<string, Refusal> = {};

  for (const one of violations) {
    const at = /^costs\.(\d+)\./u.exec(one.propertyPath);
    const key = at == null ? undefined : keys[Number(at[1])];
    if (key != null && refused[key] == null)
      refused[key] = one.code === 'validation_failed' ? 'number' : 'other';
  }

  return refused;
}

/** With Show unpriced only on, a row held in view (shown since the switch went on or the last save, refused, or changed) stays until the next save. */
export const showsRow = (row: CostRow, unpricedOnly: boolean, held: ReadonlySet<string>): boolean =>
  !unpricedOnly || row.saved == null || held.has(row.key);

/** After a save, what was typed for a row it sent is dropped only when the field still holds what was sent. */
export function typedAfterSave(now: Typed, sent: Typed, keys: readonly string[]): Typed {
  const done = new Set(keys);

  return Object.fromEntries(
    Object.entries(now).filter(([key, value]) => !done.has(key) || value !== sent[key]),
  );
}

export type Left =
  | { kind: 'removed'; name: string }
  | { kind: 'removedMany'; count: number }
  | { kind: 'reshaped'; dish: string };

/** The menu changed elsewhere: what was typed for rows that left is dropped, and only those are named. */
export function afterChange(
  before: readonly CostRow[],
  after: readonly CostRow[],
  typed: Typed,
  language: MoneyLanguage,
  currency: string,
): { typed: Typed; left: Left[] } {
  const staying = new Set(after.map((one) => one.key));
  const changed = new Set(changedKeys(before, typed, language, currency));
  const gone = before.filter((one) => !staying.has(one.key) && changed.has(one.key));
  const kept = Object.fromEntries(Object.entries(typed).filter(([key]) => staying.has(key)));
  const hasVariants = (rows: readonly CostRow[], dishId: string): boolean | null => {
    const found = rows.find((one) => one.dishId === dishId);

    return found == null ? null : found.variantId != null;
  };
  const reshaped = gone.filter((one) => {
    const now = hasVariants(after, one.dishId);

    return now != null && now !== hasVariants(before, one.dishId);
  });
  const removed = gone.filter((one) => !reshaped.includes(one));
  const left: Left[] = [...new Set(reshaped.map((one) => one.dish))].map((dish) => ({
    kind: 'reshaped',
    dish,
  }));
  const [only] = removed;
  if (removed.length === 1 && only != null) left.push({ kind: 'removed', name: nameOf(only) });
  else if (removed.length > 1) left.push({ kind: 'removedMany', count: removed.length });

  return { typed: kept, left };
}
