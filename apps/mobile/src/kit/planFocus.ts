import type { RoomView } from './serviceUpright.ts';

export function roomViews(manage: boolean): readonly RoomView[] {
  return manage ? ['going', 'plan', 'list'] : ['plan', 'list'];
}

export function viewStop(view: RoomView): string {
  return `view.${view}`;
}

export const PAGE_TOP = 'page.top';
export const PANEL_CLOSE = 'panel.close';
/** The service tab bar's first tab, under the page: the plan's way out, so nothing names Back and Shift-Tab from Back reaches the tab bar (qa6, #156518). */
export const TAB_BAR = 'tab.bar';

/** Back, then the bar's buttons, in the page's order. Android sorts a stop no chain names out of place among chained ones, so on Plan these name their next too. */
export function topStops(count: number): string[] {
  return Array.from({ length: count }, (_, at) => (at === 0 ? PAGE_TOP : `page.${at}`));
}

/** The stops above the plan, ending on the plan's first so the bar's last button names a next of its own. */
export function intoPlan(top: readonly string[], stops: readonly string[]): string[] {
  return top.length > 0 && stops.length > 0 ? [...top, stops[0]!] : [];
}

/** Ends on a stop it names: React Native's ScrollView trades a Tab bound outside it for a view inside it. */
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

export interface Span {
  top: number;
  bottom: number;
}

/** Where Android's FocusFinder looks when Tab leaves a ScrollView: lower down the page. */
export function lower(from: Span, to: Span): boolean {
  return to.top > from.top && to.bottom > from.bottom;
}

/** Focus that came straight from the stop before the exit to any other stop but the exit was sent back into the plan by the ScrollView. Shift-Tab reaches the stop one back, so landing there counts only when it lies lower down, where the ScrollView looks: neither key can be told from the other there, and Tab has to leave. */
export function strayed(
  stops: readonly string[],
  from: string | null,
  to: string,
  down = false,
): boolean {
  const exit = stops.length - 1;

  return (
    exit >= 1 &&
    from === stops[exit - 1] &&
    to !== from &&
    (to !== stops[exit - 2] || down) &&
    to !== stops[exit]
  );
}
