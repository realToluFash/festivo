import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { type SeatingAccessRequest, seatingAccessRequests } from '@soirely/domain';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import './seating-requests.css';

export function AccessRequests({
  id,
  plan,
  people,
  at = 'tray',
}: {
  id: string;
  plan: SeatingPlan;
  people: readonly SeatingGuest[];
  at?: 'tray' | 'chair' | 'panel';
}) {
  const { t } = useTranslation();
  return (
    <SeatingRequestLines
      id={id}
      requests={seatingAccessRequests(t, plan, people)}
      showNames={people.length > 1 || (at !== 'tray' && people[0]?.fullName == null)}
      label={t('seating.needsOf')}
      at={at}
    />
  );
}

export function SeatingRequestLines({
  id,
  requests,
  showNames,
  label,
  at = 'tray',
}: {
  id: string;
  requests: readonly SeatingAccessRequest[];
  showNames: boolean;
  label: string;
  at?: 'tray' | 'chair' | 'panel';
}) {
  const block = useRef<HTMLDivElement>(null);
  const shown = requests.length > 0;

  useEffect(() => {
    if (shown && at === 'tray') block.current?.scrollIntoView?.({ block: 'nearest' });
  }, [shown, at, id]);

  if (!shown) return null;

  return (
    <div ref={block} id={id} className={at === 'tray' ? 'st-asked' : `st-asked is-${at}`}>
      <span className="st-asked-label">{label}</span>
      {requests.map(({ id: guestId, name, request }) => (
        <p key={guestId} className="st-asked-one">
          {showNames && <span className="st-asked-who">{name}</span>}
          <span className="st-asked-text" dir="auto">
            {request}
          </span>
        </p>
      ))}
    </div>
  );
}
