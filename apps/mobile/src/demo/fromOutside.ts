import { linkedPath } from '../linkedPath.ts';
import { type Route, isOpener, overOf } from './openedFrom.ts';

type Keyed = Route & { key?: string };

const outside = new Set<string>();
let before: ReadonlySet<string | undefined> | null = null;

/** The route a link into the demo names, as the demo's stack does. */
function nameOf(link: string): string {
  const path = linkedPath(link).split(/[?#]/u)[0] ?? '';

  return path.replace(/^\/demo\//u, '').replace(/\/$/u, '');
}

/** Called with the pages open as a link from outside the app arrives. It opens a page of its own, or the one in front again where that has its name. */
export function linkArrived(link: string, routes: readonly Keyed[]): void {
  before = null;
  const front = routes.at(-1);
  if (front == null) return;
  if (front.name === nameOf(link)) {
    if (front.key != null && !isOpener(front.name)) outside.add(front.key);
  } else before = new Set(routes.map(({ key }) => key));
}

/** The pages open, each one a link from outside opened saying so, as its link cannot: a press in the app has the same address (sc-190507). */
export function withOutside<R extends Keyed>(routes: readonly R[]): readonly R[] {
  if (before != null) {
    const known = before;
    const first = routes.find(({ key }) => !known.has(key));
    if (first != null) {
      before = null;
      if (first.key != null && !isOpener(first.name)) outside.add(first.key);
    }
  }
  if (outside.size === 0) return routes;

  return routes.map((route) =>
    route.key != null && outside.has(route.key) && overOf(route) == null
      ? { ...route, params: { ...route.params, over: 'outside' } }
      : route,
  );
}
