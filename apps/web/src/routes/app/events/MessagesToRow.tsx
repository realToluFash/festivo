import { type ReactNode, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { PaneBell } from './MessagesBellRow.tsx';
import { useToRowTight } from './toRowRoom.ts';

/** New message's To row: **To**, the pill, then Assistant and the bell at its end. Short of room, Assistant shows its sparkle alone first, then the pill's words wrap inside the pill; the bell keeps the row's end (sc-162660). */
export function ToRow({ pill, children }: { pill: string; children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const row = useRef<HTMLDivElement>(null);
  const tight = useToRowTight(row, `${pill} ${i18n.language}`);

  return (
    <div ref={row} className={tight ? 'mg-to-row is-tight' : 'mg-to-row'}>
      <span className="mg-to-label">{t('eventMessages.to')}</span>
      <div className="mg-to-at">{children}</div>
      <PaneBell />
    </div>
  );
}
