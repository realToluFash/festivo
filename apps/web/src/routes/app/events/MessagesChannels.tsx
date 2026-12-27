import type { GuestMessageChannel, GuestMessageCheck } from '@soirely/api-client';
import {
  creditsUseKey,
  listFormat,
  numberFormat,
  smsDestinationGuests,
  smsDestinationLine,
  smsReachCounts,
} from '@soirely/domain';
import { type ReactNode, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { currentLocale } from '../../../i18n/index.ts';

const ORDER: readonly GuestMessageChannel[] = ['email', 'sms', 'whatsapp'];

const CHIP_KEY = { email: 'email', sms: 'sms', whatsapp: 'whatsApp' } as const;

const GLYPH = { email: 'mail', sms: 'sms', whatsapp: 'whatsApp' } as const;

/** Let them know by: Email, SMS and WhatsApp, each a tick chip, at the head of New message (with its label) and again in the check (sc-3946). */
export function LetThemKnowBy({
  channels,
  onChange,
  disabled = false,
  labelled = false,
  labelledBy,
}: {
  channels: readonly GuestMessageChannel[];
  onChange: (next: GuestMessageChannel[]) => void;
  disabled?: boolean;
  labelled?: boolean;
  /** The line above the ticks that names them, in place of Let them know by. */
  labelledBy?: string;
}) {
  const { t } = useTranslation();
  const label = useId();
  const chips = (
    <div
      className="mg-ticks"
      role={labelled ? undefined : 'group'}
      aria-label={labelled || labelledBy != null ? undefined : t('eventMessages.letThemKnowBy')}
      aria-labelledby={labelled ? undefined : labelledBy}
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
            {t(`eventMessages.${CHIP_KEY[channel]}`)}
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

/** "SMS reaches 39 of 142 · 102 have no mobile number and 1 stopped texts": as with SMS ticked alone, whoever WhatsApp tells instead still counted (sc-3954); each guest counted once, a part at 0 left out. */
export function SmsReach({
  check,
  names = 'all',
  onlyWithClosed = false,
}: {
  check: Pick<
    GuestMessageCheck,
    'people' | 'toldByTexts' | 'insteadOfTexts' | 'cantBeTold' | 'cantBeToldByTexts'
  > | null;
  names?: 'all' | 'outsideCant' | 'none';
  onlyWithClosed?: boolean;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const counts = check == null ? null : smsReachCounts(check);
  const show = check != null && counts != null && (!onlyWithClosed || counts.closed > 0);
  const parts = !show
    ? []
    : [
        counts.noMobile > 0 ? t('eventMessages.noMobile', { count: counts.noMobile }) : null,
        counts.stopped > 0 ? t('eventMessages.stoppedTexts', { count: counts.stopped }) : null,
        counts.closed > 0 ? t('eventMessages.smsClosedCountries', { count: counts.closed }) : null,
      ].filter((part) => part != null);
  const head = !show
    ? null
    : t('eventMessages.smsReaches', {
        count: check.toldByTexts + check.insteadOfTexts,
        total: check.people,
      });
  const guests =
    !show || names === 'none'
      ? []
      : smsDestinationGuests(check, names === 'outsideCant').map((guest) => {
          const { key, ...values } = smsDestinationLine(guest.country, null, locale);

          return {
            id: guest.guestId,
            words: [guest.name, t(`eventMessages.${key}`, values)].join(' · '),
          };
        });

  return (
    <SmsReachDetails
      line={
        head == null ? null : (
          <p className="mg-sms-reach" data-testid="sms-reach">
            <Glyph name="sms" size={15} weight={2} />
            <span>
              {parts.length === 0
                ? head
                : `${head} · ${listFormat(locale, { type: 'conjunction' }).format(parts)}`}
            </span>
          </p>
        )
      }
      guests={guests}
      seeAll={(count) => t('eventMessages.seeAll', { count })}
    />
  );
}

export function SmsReachDetails({
  line,
  guests,
  seeAll,
}: {
  line: ReactNode;
  guests: readonly { id: string; words: string }[];
  seeAll: (count: number) => string;
}) {
  const [all, setAll] = useState(false);
  const status = useRef<HTMLDivElement>(null);
  const statusId = useId();
  const hasMore = guests.length > 2;
  const open = all && hasMore;

  return (
    <div className={line == null ? 'mg-sms-named is-empty' : 'mg-sms-named'}>
      <div ref={status} id={statusId} role="status" tabIndex={-1}>
        {line}
        {line != null && guests.length > 0 && (
          <div className="mg-cant">
            {(open ? guests : guests.slice(0, 2)).map((guest) => (
              <p key={guest.id}>{guest.words}</p>
            ))}
          </div>
        )}
      </div>
      {line != null && hasMore && !open && (
        <button
          type="button"
          className="desk-text"
          aria-controls={statusId}
          onClick={() => {
            setAll(true);
            status.current?.focus();
          }}
        >
          {seeAll(guests.length)}
        </button>
      )}
    </div>
  );
}

/** "WhatsApp reaches 12 of 142 · 98 have no mobile number, 2 stopped WhatsApp, 30 haven't agreed to WhatsApp and 3 have US numbers": each guest counted once (sc-110578, sc-45251). */
export function WhatsAppReach({ check }: { check: GuestMessageCheck }) {
  const { t } = useTranslation();
  const counted = (reason: string) =>
    check.cantBeToldByWhatsApp.filter((one) => one.reason === reason).length;
  const noMobile = counted('no_address');
  const stopped = counted('opted_out');
  const notAgreed = counted('no_whatsapp_consent');
  const usNumbers = counted('us_number');
  const parts = [
    noMobile > 0 ? t('eventMessages.noMobile', { count: noMobile }) : null,
    stopped > 0 ? t('eventMessages.stoppedWhatsAppCount', { count: stopped }) : null,
    notAgreed > 0 ? t('eventMessages.notAgreedWhatsApp', { count: notAgreed }) : null,
    usNumbers > 0 ? t('eventMessages.usNumbers', { count: usNumbers }) : null,
  ].filter((part) => part != null);
  const head = t('eventMessages.whatsAppReaches', {
    count: check.toldByWhatsApp,
    total: check.people,
  });

  return (
    <p className="mg-sms-reach" data-testid="whatsapp-reach">
      <Glyph name="whatsApp" size={15} weight={2} />
      <span>
        {parts.length === 0
          ? head
          : `${head} · ${listFormat(currentLocale(), { type: 'conjunction' }).format(parts)}`}
      </span>
    </p>
  );
}

/** Email · 87, SMS · 39 and WhatsApp · 12 in the check: each ticked channel that tells anybody. */
export function SendPills({
  check,
  channels,
}: {
  check: Pick<GuestMessageCheck, 'toldByEmail' | 'toldByTexts' | 'toldByWhatsApp'>;
  channels: readonly GuestMessageChannel[];
}) {
  const { t } = useTranslation();
  const told = { email: check.toldByEmail, sms: check.toldByTexts, whatsapp: check.toldByWhatsApp };
  const shown = ORDER.filter((channel) => channels.includes(channel) && told[channel] > 0);

  if (shown.length === 0) return null;

  return (
    <ul className="mg-pills">
      {shown.map((channel) => (
        <li key={channel}>
          <Glyph name={GLYPH[channel]} size={15} weight={2} />
          {t(`eventMessages.${CHIP_KEY[channel]}`)} ·{' '}
          {numberFormat(currentLocale()).format(told[channel])}
        </li>
      ))}
    </ul>
  );
}

/** "3 by WhatsApp instead of SMS", under the reach lines, only when both are ticked and WhatsApp takes somebody's text (sc-3954). */
export function InsteadOfSms({ check }: { check: Pick<GuestMessageCheck, 'insteadOfTexts'> }) {
  const { t } = useTranslation();

  if (check.insteadOfTexts === 0) return null;

  return (
    <p className="mg-instead" data-testid="instead-of-sms">
      {t('eventMessages.insteadOfSms', { count: check.insteadOfTexts })}
    </p>
  );
}

/** What the send takes in credits: texts and WhatsApp messages, email taking none; one the credits do not cover waits, WhatsApp's line first, so the balance after is not promised then, and nothing is said of credits when what goes now uses none (sc-3946, sc-110578, sc-3963). */
export function SendCredits({
  check,
  email,
  sms,
  whatsApp,
  wait,
  heldLine,
  notice = false,
}: {
  check: Pick<
    GuestMessageCheck,
    'credits' | 'textsHeld' | 'whatsAppHeld' | 'toldByTexts' | 'toldByWhatsApp'
  >;
  email: boolean;
  sms: boolean;
  whatsApp: boolean;
  /** Who waits for the morning, which reads under the credits and above who waits for credits. */
  wait?: ReactNode;
  heldLine?: ReactNode;
  notice?: boolean;
}) {
  const { t } = useTranslation();

  if (check.credits == null) return wait;

  if (!sms && !whatsApp)
    return notice ? null : <p className="mg-credits">{t('eventMessages.emailNoCredits')}</p>;

  const textsHeld = sms ? check.textsHeld : 0;
  const whatsAppHeld = whatsApp ? check.whatsAppHeld : 0;
  const uses = creditsUseKey(check, [
    ...(sms ? (['sms'] as const) : []),
    ...(whatsApp ? (['whatsapp'] as const) : []),
  ]);

  return (
    <>
      {check.credits.used > 0 && (
        <p className={notice ? 'mg-tell-credits' : 'mg-credits'}>
          {t(`eventMessages.${uses}`, { count: check.credits.used })}
          {textsHeld + whatsAppHeld === 0 &&
            (notice ? (
              <>
                <br />
                {t('tellGuests.balanceAfter', { count: check.credits.after })}
              </>
            ) : (
              ` ${t('eventMessages.creditsAfter', { count: check.credits.after })}`
            ))}
        </p>
      )}
      {wait}
      {heldLine ?? (
        <>
          {email && textsHeld + whatsAppHeld > 0 && (
            <p className="mg-sms-wait mg-either-way">
              <Glyph name="mail" size={15} weight={2} />
              {t('eventMessages.emailEitherWay')}
            </p>
          )}
          {whatsAppHeld > 0 && (
            <p className="mg-sms-wait mg-waits-line">
              <Glyph name="clock" size={15} weight={2.2} />
              {t('eventMessages.whatsAppHeld', { count: whatsAppHeld })}
            </p>
          )}
          {textsHeld > 0 && (
            <p className="mg-sms-wait mg-waits-line">
              <Glyph name="clock" size={15} weight={2.2} />
              {t('eventMessages.smsHeld', { count: textsHeld })}
            </p>
          )}
        </>
      )}
    </>
  );
}

/** Shown only when a text or a WhatsApp message waits for 09:00: one line, counting each person once when both are ticked, and none when nothing waits (sc-110578). */
export function SmsWait({
  check,
  sms,
  whatsApp,
  notice = false,
}: {
  check: Pick<GuestMessageCheck, 'textsWaiting' | 'whatsAppWaiting' | 'peopleWaiting'>;
  sms: boolean;
  whatsApp: boolean;
  notice?: boolean;
}) {
  const { t } = useTranslation();

  const [key, count] =
    sms && whatsApp
      ? ['bothWaits', check.peopleWaiting]
      : sms
        ? ['smsWaits', check.textsWaiting]
        : ['whatsAppWaits', whatsApp ? check.whatsAppWaiting : 0];

  if (count === 0) return null;

  const time = morningTime();

  return (
    <p className={notice ? 'mg-sms-wait mg-tell-wait' : 'mg-sms-wait'}>
      <Glyph name="clock" size={15} weight={2.2} />
      {t(`eventMessages.${key}`, { count, time })}
    </p>
  );
}

/** 09:00, when a text waiting out the guest's night goes, in the reader's own clock style. */
export function morningTime(): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(Date.UTC(2000, 0, 1, 9, 0));
}
