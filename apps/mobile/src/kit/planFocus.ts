import type { RoomView } from './serviceUpright.ts';

export function roomViews(manage: boolean): readonly RoomView[] {
  return manage ? ['going', 'plan', 'list'] : ['plan', 'list'];
}

export function viewStop(view: RoomView): string {
  return `view.${view}`;
}

export const PAGE_TOP = 'page.top';
export const PANEL_CLOSE = 'panel.close';

/**
 * The views row, every table in the plan's order, the stops after the plan, then where Tab leaves to.
 * React Native's ScrollView answers a Tab bound for a view outside it with the nearest view inside it,
 * so the run ends on a stop it names rather than on Android's own search (sc-146603).
 */
export function planStops(
  views: readonly RoomView[],
  order: readonly string[],
  after: readonly string[],
  exit: string,
): string[] {
  return [...views.map(viewStop), ...order, ...after, exit];
}

/** Each drawn stop's next drawn one, by its native tag; a stop not drawn is passed over. */
export function focusChain(
  stops: readonly string[],
  tags: ReadonlyMap<string, number>,
): Map<string, number> {
  const drawn = stops.filter((stop) => tags.has(stop));
  const next = new Map<string, number>();
  drawn.forEach((stop, at) => {
    const after = drawn[at + 1];
    if (after != null) next.set(stop, tags.get(after)!);
  });

  return next;
}

/** Focus that came straight from the stop before the exit to any stop but the one before it was sent back into the plan by the ScrollView. */
export function strayed(stops: readonly string[], from: string | null, to: string): boolean {
  const exit = stops.length - 1;

  return exit >= 1 && from === stops[exit - 1] && to !== stops[exit - 2] && to !== stops[exit];
}
