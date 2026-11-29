import type { GuestMessageChannel, GuestMessageCheck } from '@soirely/api-client';
import { listFormat } from '@soirely/domain';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { currentLocale } from '../../../i18n/index.ts';

const ORDER: readonly GuestMessageChannel[] = ['email', 'sms'];

/** Let them know by: Email and SMS, each a toggle, at the head of New message and again in the check (sc-3946). */
export function LetThemKnowBy({
  channels,
  onChange,
  disabled = false,
}: {
  channels: readonly GuestMessageChannel[];
  onChange: (next: GuestMessageChannel[]) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const label = useId();

  return (
    <div className="mg-channels" role="group" aria-labelledby={label}>
      <span id={label} className="mg-to-label">
        {t('eventMessages.letThemKnowBy')}
      </span>
      {ORDER.map((channel) => {
        const on = channels.includes(channel);

        return (
          <button
            key={channel}
            type="button"
            className={on ? 'mg-channel is-on' : 'mg-channel'}
            aria-pressed={on}
            disabled={disabled}
            onClick={() =>
              onChange(ORDER.filter((one) => (one === channel ? !on : channels.includes(one))))
            }
          >
            <Glyph name={channel === 'email' ? 'mail' : 'sms'} size={15} weight={2.2} />
            {channel === 'email' ? t('eventMessages.email') : t('eventMessages.sms')}
          </button>
        );
      })}
    </div>
  );
}

/** "SMS reaches 39 of 142 · 102 have no mobile number and 1 stopped texts": each guest counted once, a part at 0 left out. */
export function SmsReach({ check }: { check: GuestMessageCheck }) {
  const { t } = useTranslation();
  const noMobile = check.cantBeToldByTexts.filter((one) => one.reason === 'no_address').length;
  const stopped = check.cantBeToldByTexts.filter((one) => one.reason === 'opted_out').length;
  const parts = [
    noMobile > 0 ? t('eventMessages.noMobile', { count: noMobile }) : null,
    stopped > 0 ? t('eventMessages.stoppedTexts', { count: stopped }) : null,
  ].filter((part) => part != null);
  const head = t('eventMessages.smsReaches', { count: check.toldByTexts, total: check.people });

  return (
    <p className="mg-sms-reach" data-testid="sms-reach">
      {parts.length === 0
        ? head
        : `${head} · ${listFormat(currentLocale(), { type: 'conjunction' }).format(parts)}`}
    </p>
  );
}

/** Shown only when a text waits: no line at all, and no "goes now", when none does. */
export function SmsWait({ count }: { count: number }) {
  const { t } = useTranslation();

  if (count === 0) return null;

  const time = new Intl.DateTimeFormat(currentLocale(), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(Date.UTC(2000, 0, 1, 9, 0));

  return <p className="mg-sms-wait">{t('eventMessages.smsWaits', { count, time })}</p>;
}
