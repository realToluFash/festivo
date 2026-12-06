export type TapOutcome = 'choose' | 'seat' | 'swap' | 'sheet';

/** Building the room is Arrange on the Floor plan with nobody picked, and only for someone who may change it. */
export function building({
  editable,
  arrangeTab,
  floorPlan,
  picking,
}: {
  editable: boolean;
  arrangeTab: boolean;
  floorPlan: boolean;
  picking: boolean;
}): boolean {
  return editable && arrangeTab && floorPlan && !picking;
}

/** What a tap on a table or a chair does: with a guest picked it seats them or offers the swap, else it opens the place's sheet. */
export function tapOutcome({
  builds,
  picking,
  editable,
  taken,
}: {
  builds: boolean;
  picking: boolean;
  editable: boolean;
  taken: boolean;
}): TapOutcome {
  if (builds) return 'choose';
  if (!picking || !editable) return 'sheet';

  return taken ? 'swap' : 'seat';
}
