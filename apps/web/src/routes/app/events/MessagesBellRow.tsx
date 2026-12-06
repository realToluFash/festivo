import type { ReactNode } from 'react';

import { useDeskTop } from '../../../deskTop.ts';

/** The right pane's top row with the bell at its end, whatever the pane shows (sc-125908). At a phone's width the band has the bell, so the row is only what it holds. */
export function BellRow({ children }: { children?: ReactNode }) {
  const { bell } = useDeskTop();

  if (bell == null) return children;

  return (
    <div className="mg-bell-row">
      {children}
      {bell}
    </div>
  );
}

/** The bell alone, for a row the pane already has, as the To row's end. */
export function PaneBell() {
  return useDeskTop().bell;
}
