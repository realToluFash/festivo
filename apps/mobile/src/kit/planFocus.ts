import type { RequestAction, RoomSortKey } from '@soirely/domain';

import type { RoomView } from './serviceUpright.ts';

export function roomViews(manage: boolean): readonly RoomView[] {
  return manage ? ['going', 'plan', 'list'] : ['plan', 'list'];
}

export function viewStop(view: RoomView): string {
  return `view.${view}`;
}

export const PAGE_TOP = 'page.top';
export const PANEL_CLOSE = 'panel.close';
/** A stop in the docked panel that names its Close as next, so Shift-Tab from Close finds it inside the panel's ScrollView, which would otherwise trade the last table for the panel's heading (qa, #160561). */
export const PANEL_BACK = 'panel.back';
/** The service tab bar's first tab, under the page: the plan's way out. With no panel docked nothing names Back, so Shift-Tab from Back reaches the tab bar (qa6, #156518). */
export const TAB_BAR = 'tab.bar';

/** The tab bar's tabs shown, `TAB_BAR` first. */
export function tabStops(count: number): string[] {
  return Array.from({ length: count }, (_, at) => (at === 0 ? TAB_BAR : `tab.${at}`));
}

export type RequestPart = RequestAction | 'reason' | 'keep' | 'declineSend';

export function requestStop(id: string, part: RequestPart): string {
  return `request.${id}.${part}`;
}

/** The docked panel's buttons after its Close, in the order its cards draw them: each request's actions, or the reason, Keep and Send of the one being declined. Named, as the plan's tables are, because Android sorted them round Close and Tab from Close looped (qa7, #169074). */
export function requestStops(
  cards: readonly { id: string; actions: readonly RequestAction[] }[],
  declining: string | null,
): string[] {
  return cards.flatMap(({ id, actions }) =>
    (id === declining ? (['reason', 'keep', 'declineSend'] as const) : actions).map((part) =>
      requestStop(id, part),
    ),
  );
}

/** A stop at the end of the docked panel's ScrollView, as `PLAN_END` is at the page's: the panel's last button names it, since a Tab bound for the tab bar would be traded for Close (lead, PR #6810). */
export const PANEL_END = 'panel.end';

/** The docked panel's run: the stop before Close, Close, its buttons, out through `PANEL_END`, then each tab shown and Back. Named to the end, because Android sorted the tabs after the first round the panel and Tab from Service went back into it (qa7, #169074; Decided, 14 Dec). */
export function panelStops(buttons: readonly string[], tabs: number): string[] {
  return [PANEL_BACK, PANEL_CLOSE, ...buttons, PANEL_END, ...tabStops(tabs), PAGE_TOP];
}

/** Back, then the bar's buttons, in the page's order. Android sorts a stop no chain names out of place among chained ones, so on Plan these name their next too. */
export function topStops(count: number): string[] {
  return Array.from({ length: count }, (_, at) => (at === 0 ? PAGE_TOP : `page.${at}`));
}

export type ListColumn =
  | { key: RoomSortKey; flex: number; sorts: true }
  | { key: 'covers' | 'state' | 'onIt'; flex: number; sorts: false };

/** List's columns as they stand, so its headings and its Tab chain read one order (sc-157423). */
export const LIST_COLUMNS: readonly ListColumn[] = [
  { key: 'table', flex: 1, sorts: true },
  { key: 'section', flex: 1.1, sorts: true },
  { key: 'covers', flex: 0.7, sorts: false },
  { key: 'state', flex: 2, sorts: false },
  { key: 'wait', flex: 1.1, sorts: true },
  { key: 'onIt', flex: 1.6, sorts: false },
];

export const LIST_SORTS: readonly RoomSortKey[] = LIST_COLUMNS.flatMap((column) =>
  column.sorts ? [column.key] : [],
);

export function sortStop(key: RoomSortKey): string {
  return `sort.${key}`;
}

/** List's run in Plan's place: the headings that sort, then each row in the sort shown (sc-157423). */
export function listOrder(rows: readonly string[]): string[] {
  return [...LIST_SORTS.map(sortStop), ...rows];
}

/** The stops above the plan, ending on the plan's first so the bar's last button names a next of its own. */
export function intoPlan(top: readonly string[], stops: readonly string[]): string[] {
  return top.length > 0 && stops.length > 0 ? [...top, stops[0]!] : [];
}

/** A stop at the end of the page's ScrollView, between the plan and its way out. React Native's ScrollView trades a Tab bound outside it for whatever view inside it lies further on, so the plan's last stop names this one, which hands focus on itself. */
export const PLAN_END = 'plan.end';

/** The plan's run, ending on the way out through `PLAN_END`. */
export function planStops(
  views: readonly RoomView[],
  order: readonly string[],
  after: readonly string[],
  exit: string,
): string[] {
  return [...views.map(viewStop), ...order, ...after, PLAN_END, exit];
}

/** The iPad's round of Tab and Shift-Tab, Back to Back: the bar above the plan, the plan's run, the docked panel's Close and buttons in Alerts' place, then the tab bar. iPadOS sorts Tab by where views sit, so the app walks this itself (sc-164484). */
export function keyRound(
  top: readonly string[],
  stops: readonly string[],
  buttons: readonly string[] | null,
  tabs: readonly string[],
): string[] {
  if (stops.length === 0) return [];
  const page = stops.slice(0, stops.indexOf(PLAN_END));

  return [...top, ...page, ...(buttons == null ? [] : [PANEL_CLOSE, ...buttons]), ...tabs];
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

/** The plan's last drawn stop, the one before `PLAN_END`, or the one before another run's `end`. */
export function lastPlanStop(drawn: readonly string[], end = PLAN_END): string | null {
  const at = drawn.indexOf(end);

  return at >= 1 ? drawn[at - 1]! : null;
}

/** Whether `PLAN_END` takes focus while `focused` holds it: only beside the plan's last stop, so an arrow key from any other stop, or from the tab bar, passes it by (lead, PR #6339). */
export function planEndOpen(
  drawn: readonly string[],
  focused: string | null,
  end = PLAN_END,
): boolean {
  return focused != null && lastPlanStop(drawn, end) === focused;
}

/** Where `PLAN_END` hands focus on: out, when it came from the stop before it, and otherwise back to that stop, as Shift-Tab from the way out arrives there. */
export function pastPlanEnd(
  drawn: readonly string[],
  from: string | null,
  end = PLAN_END,
): string | null {
  const before = lastPlanStop(drawn, end);
  if (before == null) return null;

  return from === before ? (drawn[drawn.indexOf(end) + 1] ?? null) : before;
}
