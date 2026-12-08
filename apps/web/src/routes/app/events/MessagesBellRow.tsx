import type { ReactNode } from 'react';

import { useDeskTop } from '../../../deskTop.ts';
import { ONE_PANE, useMatches } from '../../../phoneWidth.ts';

/** In one pane only the pane's own top row has the bell, so a heading or a To row does not repeat it. */
function useBell(top: boolean): ReactNode {
  const { bell } = useDeskTop();
  const onePane = useMatches(ONE_PANE);

  return onePane && !top ? null : bell;
}

/** The right pane's top row with the bell at its end, whatever the pane shows (sc-125908). At a phone's width the band has the bell, so the row is only what it holds. */
export function BellRow({ children }: { children?: ReactNode }) {
  const bell = useBell(false);
  const onePane = useMatches(ONE_PANE);

  if (onePane && children == null) return null;
  if (bell == null && !onePane) return children;

  return (
    <div className="mg-bell-row">
      {children}
      {bell}
    </div>
  );
}

/** The bell alone, for a row the pane already has, as the To row's end; `top` for the row the one pane starts with. */
export function PaneBell({ top = false }: { top?: boolean }) {
  return useBell(top);
}
