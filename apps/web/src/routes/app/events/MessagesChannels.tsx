import type { GuestMessageChannel, GuestMessageCheck } from '@soirely/api-client';
import { listFormat } from '@soirely/domain';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { currentLocale } from '../../../i18n/index.ts';

const ORDER: readonly GuestMessageChannel[] = ['email', 'sms'];

/** Let them know by: Email and SMS, each a tick chip, at the head of New message (with its label) and again in the check (sc-3946). */
export function LetThemKnowBy({
  channels,
  onChange,
  disabled = false,
  labelled = false,
}: {
  channels: readonly GuestMessageChannel[];
  onChange: (next: GuestMessageChannel[]) => void;
  disabled?: boolean;
  labelled?: boolean;
}) {
  const { t } = useTranslation();
  const label = useId();
  const chips = (
    <div
      className="mg-ticks"
      role={labelled ? undefined : 'group'}
      aria-label={labelled ? undefined : t('eventMessages.letThemKnowBy')}
    >
      {ORDER.map((channel) => {
        const on = channels.includes(channel);

        return (
          <button
            key={channel}
            type="button"
            role="checkbox"
            aria-checked={on}
            className={on ? 'mg-tick is-on' : 'mg-tick'}
            disabled={disabled}
            onClick={() =>
              onChange(ORDER.filter((one) => (one === channel ? !on : channels.includes(one))))
            }
          >
            {on && <Glyph name="tick" size={15} weight={2.8} />}
            {channel === 'email' ? t('eventMessages.email') : t('eventMessages.sms')}
          </button>
        );
      })}
    </div>
  );

  if (!labelled) return chips;

  return (
    <div className="mg-by-row" role="group" aria-labelledby={label}>
      <span id={label} className="mg-to-label">
        {t('eventMessages.letThemKnowBy')}
      </span>
      {chips}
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
      <Glyph name="sms" size={15} weight={2} />
      <span>
        {parts.length === 0
          ? head
          : `${head} · ${listFormat(currentLocale(), { type: 'conjunction' }).format(parts)}`}
      </span>
    </p>
  );
}

/** What the send takes in credits: texts only, email taking none; a text the credits do not cover waits, so the balance after is not promised then (sc-3946). */
export function SendCredits({
  check,
  sms,
}: {
  check: Pick<GuestMessageCheck, 'credits' | 'textsHeld'>;
  sms: boolean;
}) {
  const { t } = useTranslation();

  if (check.credits == null) return null;

  if (!sms) return <p className="mg-credits">{t('eventMessages.emailNoCredits')}</p>;

  return (
    <>
      <p className="mg-credits">
        {t('eventMessages.textsUse', { count: check.credits.used })}
        {check.textsHeld === 0 &&
          ` ${t('eventMessages.creditsAfter', { count: check.credits.after })}`}
      </p>
      {check.textsHeld > 0 && (
        <p className="mg-sms-wait">
          <Glyph name="clock" size={15} weight={2.2} />
          {t('eventMessages.smsHeld', { count: check.textsHeld })}
        </p>
      )}
    </>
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

  return (
    <p className="mg-sms-wait">
      <Glyph name="clock" size={15} weight={2.2} />
      {t('eventMessages.smsWaits', { count, time })}
    </p>
  );
}
