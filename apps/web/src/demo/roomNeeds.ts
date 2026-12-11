import { FW, type NeedBroken, type Needs, brokenNeeds } from './roomFeatures.ts';
import type { Plan, Units } from './seating.ts';
import { type SeatNote, brokenByTable, many, tagWords } from './seatingNotes.ts';

export const NEEDS_MOVE = { name: 'Sofia Rossi', to: 't10' } as const;

/** sc-1364's tag on the plan, with the broken needs counted in: "Needs" alone, or the count of every broken note at the table. */
export function tagsWithNeeds(
  plan: Plan,
  notes: readonly SeatNote[],
  needs: Needs,
  units: Units,
): Map<string, { tag: string; words: string }> {
  const byTable = brokenByTable(plan, notes);
  const broken = brokenNeeds(plan, needs, units);
  const ids = new Set([...byTable.keys(), ...broken.map((one) => one.table.id)]);

  return new Map(
    [...ids].map((id) => {
      const kept = byTable.get(id) ?? [];
      const mine = broken.filter((one) => one.table.id === id);
      const tag =
        mine.length === 0
          ? tagWords(kept)
          : kept.length === 0 && mine.length === 1
            ? FW.needs
            : many('tagMany', kept.length + mine.length);

      return [
        id,
        {
          tag,
          words: [...kept.map((one) => one.words), ...mine.map((one) => one.words)].join(' '),
        },
      ];
    }),
  );
}

export function needsFor(broken: readonly NeedBroken[], guest: string): NeedBroken[] {
  return broken.filter((one) => one.guest === guest);
}
