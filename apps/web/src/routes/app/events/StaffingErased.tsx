import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Glyph } from '../../../components/Glyph.tsx';
import './hoursWorked.css';

export const STAFFING_ERASED = 'staffing-erased';

/** What stands where an event's people were once the retention run erased who worked it (sc-206777). */
export function StaffingErased({
  title,
  hidden = false,
  waiting = false,
  children,
}: {
  title?: string;
  /** The hours cannot be shown without showing who worked them. */
  hidden?: boolean;
  /** Behind a refusal still open: out of sight, but already known to a screen reader. Orca drops the focus of a heading added as it takes focus (sc-222947). */
  waiting?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <section className={waiting ? 'visually-hidden' : 'hw-empty'} aria-labelledby={STAFFING_ERASED}>
      <h2 id={STAFFING_ERASED} tabIndex={-1}>
        {title ?? t('staffErased.title')}
      </h2>
      <p>{t('staffErased.line')}</p>
      {hidden && <p>{t('staffErased.hidden')}</p>}
      {!waiting && children}
    </section>
  );
}

export function HoursLink({ eventId }: { eventId: string }) {
  const { t } = useTranslation();

  return (
    <Link className="desk-text" to={`/app/events/${encodeURIComponent(eventId)}/staff/hours`}>
      {t('hours.tab')}
      <Glyph name="chevron" size={16} weight={2.4} />
    </Link>
  );
}
