import { linkedPath } from './linkedPath.ts';

let awaited: string | null = null;

function routeOf(link: string): string {
  return linkedPath(link).replace(/[?#].*$/u, '');
}

/** The App Link a Custom Tab attempt is waiting on, which the attempt reads itself; returns the release. */
export function awaitReturn(appLink: string): () => void {
  const route = routeOf(appLink);
  awaited = route;

  return () => {
    if (awaited === route) awaited = null;
  };
}

/** A return the attempt in flight reads, which the router must not also open as a screen over the one waiting (sc-135116). */
export function isAwaitedReturn(link: string): boolean {
  return awaited != null && routeOf(link) === awaited;
}
