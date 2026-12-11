import type { RoomView } from './serviceUpright.ts';

export function roomViews(manage: boolean): readonly RoomView[] {
  return manage ? ['going', 'plan', 'list'] : ['plan', 'list'];
}

export function viewStop(view: RoomView): string {
  return `view.${view}`;
}

/** The views row, then every table in the plan's order: the stops Tab takes one after another on Plan. */
export function planStops(views: readonly RoomView[], order: readonly string[]): string[] {
  return [...views.map(viewStop), ...order];
}

/** Each stop's next one, by its native tag; the last stop has none, so Tab leaves the plan from it. */
export function focusChain(
  stops: readonly string[],
  tags: ReadonlyMap<string, number>,
): Map<string, number> {
  const next = new Map<string, number>();
  stops.forEach((stop, at) => {
    const after = stops[at + 1];
    const tag = after == null ? undefined : tags.get(after);
    if (tag != null) next.set(stop, tag);
  });

  return next;
}
