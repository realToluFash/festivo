import type { GuestMessageChannel, GuestMessageCheck } from '@soirely/api-client';
import { askNotSentLine, askPress, type OwnerAsk, sendWithoutOf } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { offButton } from '../../../offButton.ts';
import { can, useSessionState } from '../../../session.ts';

/** The ways past too few credits, under the wait lines (sc-114844): the one Send without, then Add credits for whoever holds billing.manage, or Ask an owner. Without onWithout there is no Send without: the resend's own ticks leave a channel out (sc-3966). */
export function WaysPast({
  check,
  channels,
  event,
  sending,
  onWithout,
}: {
  check: Pick<GuestMessageCheck, 'textsHeld' | 'whatsAppHeld'>;
  channels: readonly GuestMessageChannel[];
  event: { id: string; organisationId: string };
  sending: boolean;
  onWithout?: (without: GuestMessageChannel[]) => void;
}) {
  const { t } = useTranslation();
  const state = useSessionState();
  const session = state.status === 'signedIn' ? state.session : null;
  const held =
    (channels.includes('whatsapp') ? check.whatsAppHeld : 0) +
    (channels.includes('sms') ? check.textsHeld : 0);

  if (held === 0) return null;

  const way = onWithout == null ? null : sendWithoutOf(check, channels);
  const manages =
    session != null &&
    session.organisation?.id === event.organisationId &&
    can(session, 'billing.manage');

  return (
    <div className="mg-waits-past">
      {way != null && (
        <button
          type="button"
          className="button mg-waits-without"
          {...offButton(sending)}
          onClick={() => onWithout?.(way.without)}
        >
          {t(`eventMessages.${way.key}`)}
        </button>
      )}
      {manages ? (
        <Link className="desk-text" to="/app/settings/plan-and-billing">
          {t('eventMessages.addCredits')}
        </Link>
      ) : (
        <AskOwner event={event} />
      )}
    </div>
  );
}

/** Ask an owner: the owners emailed the link to Plan and billing, or not sent and pressed again. Both regions are in the page before they fill, so the change is announced. */
export function AskOwner({
  event,
  pill = false,
  assistant = false,
}: {
  event: { id: string; organisationId: string };
  /** The reminder card draws it as a secondary pill (sc-96965). */
  pill?: boolean;
  /** The assistant's Questions only draws it as the panel's own pill (sc-3982). */
  assistant?: boolean;
}) {
  const { t } = useTranslation();
  const [ask, setAsk] = useState<OwnerAsk>({ now: 'ready' });
  const [press] = useState(() => askPress(setAsk));
  const said = useRef<HTMLParagraphElement>(null);
  const asking = ask.now === 'sending';

  useEffect(() => {
    if (ask.now === 'sent') said.current?.focus();
  }, [ask.now]);

  return (
    <div className={assistant ? undefined : pill ? 'sv-ask' : 'mg-waits-ask'}>
      {ask.now !== 'sent' && (
        <button
          type="button"
          className={
            assistant
              ? 'ap-pill is-secondary'
              : pill
                ? 'gs-pill is-secondary sv-short-act'
                : asking
                  ? 'desk-text is-busy'
                  : 'desk-text'
          }
          aria-busy={asking}
          {...offButton(asking, { dim: false })}
          onClick={() => press(() => api.askOwnersForCredits(event.organisationId, event.id))}
        >
          {t('eventMessages.askOwner')}
        </button>
      )}
      <div role="status">
        {ask.now === 'sent' && (
          <p
            ref={said}
            tabIndex={-1}
            className={assistant ? 'ap-sent' : pill ? 'sv-asked' : 'mg-waits-asked'}
          >
            <Glyph name="tick" size={15} weight={2.8} />
            {t('eventMessages.ownersSent', { count: ask.owners })}
          </p>
        )}
      </div>
      <div role="alert">
        {ask.now === 'notSent' && (
          <p className={pill ? 'rs-missed' : 'desk-error'}>
            <Glyph name="alert" size={15} weight={pill ? 2.2 : 2.3} />
            {askNotSentLine(ask, t, 'eventMessages', dateLocale())}
          </p>
        )}
      </div>
    </div>
  );
}
