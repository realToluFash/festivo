import type { ReactNode } from 'react';

import { useDeskTop } from '../../../deskTop.ts';
import { PHONE_WIDTH, WIDE_WIDTH, useMatches } from '../../../phoneWidth.ts';

/** 641 to 1023 px (sc-131250): the event's sidebar and one Messages pane, the list or what is open in its place. */
export const ONE_PANE = `(not ${PHONE_WIDTH}) and (not ${WIDE_WIDTH})`;

/** In one pane only the pane's own top row has the bell, so a heading or a To row does not repeat it. */
function useBell(top: boolean): ReactNode {
  const { bell } = useDeskTop();
  const onePane = useMatches(ONE_PANE);

  return onePane && !top ? null : bell;
}

/** The right pane's top row with the bell at its end, whatever the pane shows (sc-125908). At a phone's width the band has the bell, so the row is only what it holds. */
export function BellRow({ children }: { children?: ReactNode }) {
  const bell = useBell(false);

  if (bell == null) return children;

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
