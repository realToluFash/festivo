import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import './remindersTick.css';

/** Also send Reminders to answer by SMS (sc-163997), the last thing under an invitation's credit lines: never ticked in advance, and never holding the send back. */
export function RemindersTick({
  offer,
  ticked,
  onTick,
  disabled = false,
}: {
  offer: { credits: number; noEmail: number };
  ticked: boolean;
  onTick: (ticked: boolean) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const missed = offer.noEmail > 0;

  return (
    <div className="rt-box" data-testid="reminders-tick">
      <label className="rt-check">
        <input
          type="checkbox"
          checked={ticked}
          disabled={disabled}
          aria-describedby={`${id}-cost${missed ? ` ${id}-missed` : ''}`}
          onChange={(event) => onTick(event.target.checked)}
        />
        {t('eventMessages.remindersTexts.label')}
      </label>
      <p id={`${id}-cost`} className="rt-line">
        {t('eventMessages.remindersTexts.credits', { count: offer.credits })}
      </p>
      {missed && (
        <p id={`${id}-missed`} className="rt-line">
          {t('eventMessages.remindersTexts.noEmail', { count: offer.noEmail })}
        </p>
      )}
    </div>
  );
}
