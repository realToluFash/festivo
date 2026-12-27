import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import './remindersTick.css';

/** Also send Reminders to answer by SMS (sc-163997), or by WhatsApp under it (sc-181859), the last things under an invitation's credit lines: never ticked in advance, and never holding the send back. */
export function RemindersTick({
  offer,
  ticked,
  onTick,
  disabled = false,
  channel = 'sms',
}: {
  offer: { credits: number; noEmail: number };
  ticked: boolean;
  onTick: (ticked: boolean) => void;
  disabled?: boolean;
  channel?: 'sms' | 'whatsapp';
}) {
  const { t } = useTranslation();
  const id = useId();
  const missed = offer.noEmail > 0;
  const words =
    channel === 'sms' ? 'eventMessages.remindersTexts' : 'eventMessages.remindersWhatsApp';

  return (
    <div
      className="rt-box"
      data-testid={channel === 'sms' ? 'reminders-tick' : 'reminders-whatsapp-tick'}
    >
      <label className="rt-check">
        <input
          type="checkbox"
          checked={ticked}
          disabled={disabled}
          aria-describedby={`${id}-cost${missed ? ` ${id}-missed` : ''}`}
          onChange={(event) => onTick(event.target.checked)}
        />
        {t(`${words}.label`)}
      </label>
      <p id={`${id}-cost`} className="rt-line">
        {t(`${words}.credits`, { count: offer.credits })}
      </p>
      {missed && (
        <p id={`${id}-missed`} className="rt-line">
          {t(`${words}.noEmail`, { count: offer.noEmail })}
        </p>
      )}
    </div>
  );
}
