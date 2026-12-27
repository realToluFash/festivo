import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { HW, hoursAt } from './hours.ts';
import { STAFF_ERASED as EW } from './staffingErased.ts';
import '../routes/app/events/hoursWorked.css';

export function StaffingErased({
  title = EW.title,
  line = EW.line,
  hidden = false,
  children,
}: {
  title?: string;
  line?: string;
  /** The hours cannot be shown without showing who worked them. */
  hidden?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="hw-empty" aria-labelledby="staffing-erased">
      <h2 id="staffing-erased" tabIndex={-1}>
        {title}
      </h2>
      <p>{line}</p>
      {hidden && <p>{EW.hidden}</p>}
      {children}
    </section>
  );
}

export function HoursLink({ words = HW.tab }: { words?: string }) {
  return (
    <Link className="desk-text" to={hoursAt('staff_erased')}>
      {words}
      <Glyph name="chevron" size={16} weight={2.4} />
    </Link>
  );
}
