import { formatEventClock, formatEventDate, resolvedInstant, serverClock } from '@soirely/domain';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { Dialog } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { useZoneCity } from '../../../zoneCities.ts';
import { wallIn, zoneWords } from './messagesLater.ts';

const AHEAD_MS = 5 * 60 * 1000;

/** When it goes (sc-3963): Now or Later, a date and time in the event's zone at least five minutes ahead and before it ends. */
export function LaterDialog({
  at,
  timeZone,
  endsAt,
  refused,
  busy,
  onSchedule,
  onNow,
  onCancel,
}: {
  at: string;
  timeZone: string;
  endsAt: string;
  refused: string | null;
  busy: boolean;
  onSchedule: (at: string) => void;
  onNow: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const zone = useZoneCity(timeZone);
  const later = useRef<HTMLButtonElement>(null);
  const timeField = useRef<HTMLInputElement>(null);
  const [when, setWhen] = useState(() => wallIn(at, timeZone));
  const [wrong, setWrong] = useState(false);
  const labelId = useId();
  const ruleId = useId();
  const locale = currentLocale();
  const shownWrong = wrong || refused != null;

  function schedule(): void {
    if (busy) return;
    const instant = resolvedInstant(when.day, when.time, timeZone);

    if (
      instant == null ||
      instant < serverClock.now().getTime() + AHEAD_MS ||
      instant >= Date.parse(endsAt)
    ) {
      setWrong(true);
      timeField.current?.focus();
      return;
    }
    onSchedule(new Date(instant).toISOString());
  }

  return (
    <Dialog
      title={t('eventMessages.whenItGoes')}
      verb={t('eventMessages.schedule')}
      dismiss={t('eventMessages.cancel')}
      first={later}
      on={!busy}
      onDismiss={onCancel}
      onConfirm={schedule}
    >
      <div className="mg-later">
        <div className="mg-seg" role="radiogroup" aria-label={t('eventMessages.whenItGoes')}>
          <button
            type="button"
            role="radio"
            aria-checked="false"
            className="mg-seg-option"
            onClick={onNow}
          >
            {t('eventMessages.segNow')}
          </button>
          <button
            ref={later}
            type="button"
            role="radio"
            aria-checked="true"
            className="mg-seg-option is-on"
          >
            <Glyph name="tick" size={15} weight={2.6} />
            {t('eventMessages.segLater')}
          </button>
        </div>
        <p id={labelId} className="mg-tell-label" lang={zone.lang}>
          {zone.t('eventMessages.dateAndTime')} ·{' '}
          {zone.t('eventMessages.zoneLine', { zone: zoneWords(zone, at) })}
        </p>
        <div className="mg-when-fields" role="group" aria-labelledby={labelId}>
          <input
            type="date"
            className={shownWrong ? 'mg-when-field is-wrong' : 'mg-when-field'}
            aria-label={t('eventMessages.dateLabel')}
            aria-invalid={shownWrong}
            aria-describedby={ruleId}
            value={when.day}
            onChange={(event) => {
              setWhen((now) => ({ ...now, day: event.target.value }));
              setWrong(false);
            }}
          />
          <input
            ref={timeField}
            type="time"
            className={shownWrong ? 'mg-when-field is-time is-wrong' : 'mg-when-field is-time'}
            aria-label={t('eventMessages.timeLabel')}
            aria-invalid={shownWrong}
            aria-describedby={ruleId}
            value={when.time}
            onChange={(event) => {
              setWhen((now) => ({ ...now, time: event.target.value }));
              setWrong(false);
            }}
          />
        </div>
        <p
          id={ruleId}
          className={shownWrong ? 'mg-tell-hint is-wrong' : 'mg-tell-hint'}
          role={shownWrong ? 'alert' : undefined}
        >
          {shownWrong && <Glyph name="alert" size={15} weight={2.2} />}
          {wrong || refused == null
            ? t('eventMessages.laterRule', {
                date: formatEventDate(endsAt, timeZone, locale, false),
                time: formatEventClock(endsAt, timeZone, locale),
              })
            : refused}
        </p>
        <p className="mg-tell-hint">{t('eventMessages.laterWorkedOut')}</p>
      </div>
    </Dialog>
  );
}
