import { type Href, router } from 'expo-router';

import { checkSession } from '../src/api.ts';
import { holdScreen, holdUntilChecked, linkKind } from '../src/heldScreen.ts';
import { linkedPath } from '../src/linkedPath.ts';
import { openFromOutside } from '../src/openSheets.ts';
import { isAwaitedReturn } from '../src/providerReturn.ts';
import { holdsSession, tokens } from '../src/tokens.ts';

/** Signed out, a link to a screen that needs an account is held until sign-in and Welcome opens instead; a screen already open stays (sc-149971). On a stored session it opens, and is held if the API then refuses that session (sc-150336). */
export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null | Promise<string | null> {
  if (!initial && isAwaitedReturn(path)) return null;

  const kind = linkKind(path);
  if (kind === 'open') return opened(path, initial);

  return holdsSession().then(
    (signedIn) => {
      if (signedIn) {
        if (kind === 'account') {
          holdUntilChecked(path);
          // Launching asks the API itself; an app already open may ask nothing until long after the session ended.
          if (tokens.access() != null) checkSession();
        }
        return opened(path, initial);
      }
      if (kind === 'account') holdScreen(path);

      return initial ? '/' : null;
    },
    () => (initial ? '/' : null),
  );
}

/** A link that opens a screen while a form holds a change asks that form's discard ask first (sc-82245). */
function opened(path: string, initial: boolean): string | null | Promise<string | null> {
  if (initial) return path;

  let now: string | null | undefined;
  const later = new Promise<string | null>((resolve) => {
    openFromOutside(
      linkedPath(path),
      (discarding) => {
        if (!discarding) {
          now = path;
          resolve(path);
          return;
        }
        router.dismissTo(linkedPath(path) as Href);
        resolve(null);
      },
      () => resolve(null),
    );
  });

  return now ?? later;
}
