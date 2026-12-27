import { whatsAppSend } from '@soirely/domain';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { offButton } from '../../../offButton.ts';

/** Off on an event that can't send, with no href at all: a middle-click or Open in new tab skips onClick. */
export function TellLink({
  guestId,
  name,
  told,
  whyOff,
  onPress,
}: {
  guestId: string;
  name: string;
  told: { mobile: string; text: string } | undefined;
  whyOff: string | undefined;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const href = told == null ? null : whatsAppSend(told.mobile, told.text);
  const label = t('eventMessages.who.tellOnWhatsAppTo', { name });

  if (whyOff != null || href == null)
    return (
      <span
        role="link"
        tabIndex={0}
        className="desk-text"
        aria-label={label}
        aria-describedby={whyOff}
        aria-disabled
        data-off
        data-focus={`wa:${guestId}`}
      >
        {t('eventMessages.who.tellOnWhatsApp')}
      </span>
    );

  return (
    <a
      href={href}
      className="desk-text"
      aria-label={label}
      data-focus={`wa:${guestId}`}
      onClick={onPress}
    >
      {t('eventMessages.who.tellOnWhatsApp')}
    </a>
  );
}

/** Asked on the row in place of its actions once WhatsApp has been opened; only Mark as told records anything. */
export function TellQuestion({
  guestId,
  name,
  busy,
  onAnswer,
}: {
  guestId: string;
  name: string;
  busy: boolean;
  onAnswer: (told: boolean) => void;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <div
      className="mg-told-ask"
      role="group"
      aria-labelledby={`${id}-question`}
      aria-describedby={`${id}-line`}
      tabIndex={-1}
      data-focus={`told:${guestId}`}
    >
      <p id={`${id}-question`} className="mg-told-ask-question">
        {t('eventMessages.who.toldOnWhatsApp', { name })}
      </p>
      <div className="mg-acts">
        <button type="button" className="desk-text" onClick={() => onAnswer(false)}>
          {t('eventMessages.who.notSentAnswer')}
        </button>
        <button
          type="button"
          className="button button-primary mg-again is-inline"
          aria-busy={busy || undefined}
          {...offButton(busy, { dim: false })}
          onClick={() => onAnswer(true)}
        >
          {t('eventMessages.who.markAsTold')}
        </button>
      </div>
      <p id={`${id}-line`} className="desk-help">
        {t('eventMessages.who.ifWhatsAppDidnt')}
      </p>
    </div>
  );
}
