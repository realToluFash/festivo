import type { ReactNode } from 'react';

import { Glyph } from '../../../components/Glyph.tsx';

export function Amber({
  title,
  focusKey,
  children,
  role = 'alert',
  busy = false,
}: {
  title: string;
  focusKey: string;
  children: ReactNode;
  role?: 'alert' | 'status';
  busy?: boolean;
}) {
  return (
    <div className="gs-amber" role={role} aria-busy={busy || undefined}>
      <h3 className="gs-amber-head" tabIndex={-1} data-focus={focusKey}>
        <Glyph name="alert" size={17} weight={2.2} />
        {title}
      </h3>
      {children}
    </div>
  );
}
