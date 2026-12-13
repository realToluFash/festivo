import type { CreditsWarning } from '@soirely/api-client';
import { type OwnerAsk, askPress, formatEventClock, formatEventWeekday } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { offButton } from '../../../offButton.ts';
import './creditsBanners.css';

export function sendsOn(warning: CreditsWarning, t: TFunction): string {
  const locale = dateLocale();

  return t('eventMessages.creditsWarning.when', {
    day: formatEventWeekday(warning.sendsAt, warning.timeZone, locale),
    time: formatEventClock(warning.sendsAt, warning.timeZone, locale),
  });
}

/** One ask covers every banner on the page, for as long as the page stays open (pm, #164568). */
interface Ask {
  now: OwnerAsk;
  pressed: string | null;
}

/** The banners at the top of Messages, above both panes, one per warned send in send order (sc-163882). */
export function CreditsBanners({
  warnings,
  loaded,
  event,
  billing,
}: {
  warnings: readonly CreditsWarning[];
  /** The card has loaded once: a banner after that arrived while the page was open. */
  loaded: boolean;
  event: { id: string; organisationId: string };
  billing: boolean;
}) {
  const [ask, setAsk] = useState<Ask>({ now: { now: 'ready' }, pressed: null });
  const [press] = useState(() => askPress((now) => setAsk((was) => ({ ...was, now }))));
  const [first, setFirst] = useState<ReadonlySet<string> | null>(null);
  if (first == null && loaded) setFirst(new Set(warnings.map((one) => one.id)));

  if (warnings.length === 0) return null;

  const onAsk = (id: string) => {
    if (ask.now.now === 'sending' || ask.now.now === 'sent') return;
    setAsk((was) => ({ ...was, pressed: id }));
    press(() => api.askOwnersForCredits(event.organisationId, event.id));
  };

  return (
    <div className="cw-top">
      {warnings.map((warning) => (
        <Banner
          key={warning.id}
          warning={warning}
          arriving={first != null && !first.has(warning.id)}
          way={billing ? <AddCredits /> : <AskPart warning={warning} ask={ask} onAsk={onAsk} />}
        />
      ))}
    </div>
  );
}

function Banner({
  warning,
  arriving,
  way,
}: {
  warning: CreditsWarning;
  arriving: boolean;
  way: React.ReactNode;
}) {
  const { t } = useTranslation();
  const id = `cw-title-${warning.id}`;

  return (
    <section
      className={arriving ? 'cw-banner is-arriving' : 'cw-banner'}
      aria-labelledby={id}
      data-cw={warning.message}
    >
      <Glyph name="warn" size={20} weight={2.2} />
      <div className="cw-words">
        <h2 id={id} className="cw-title">
          {t('eventMessages.creditsWarning.title', {
            message: t(`eventMessages.creditsWarning.message.${warning.message}`),
          })}
        </h2>
        <p className="cw-text">
          {t('eventMessages.creditsWarning.text', {
            date: sendsOn(warning, t),
            count: warning.credits,
          })}
        </p>
        {way}
      </div>
    </section>
  );
}

function AddCredits() {
  const { t } = useTranslation();

  return (
    <Link className="desk-text cw-add" to="/app/settings/plan-and-billing">
      {t('eventMessages.addCredits')}
    </Link>
  );
}

/** sc-114844's Ask an owner: only the pressed banner's confirmation is announced and focused, and Not sent shows under it alone. */
function AskPart({
  warning,
  ask,
  onAsk,
}: {
  warning: CreditsWarning;
  ask: Ask;
  onAsk: (id: string) => void;
}) {
  const { t } = useTranslation();
  const mine = ask.pressed === warning.id;
  const said = useRef<HTMLParagraphElement>(null);
  const sent = ask.now.now === 'sent';

  useEffect(() => {
    if (sent && mine) said.current?.focus();
  }, [sent, mine]);

  if (ask.now.now === 'sent')
    return (
      <p
        ref={said}
        className="cw-asked"
        role={mine ? 'status' : undefined}
        tabIndex={-1}
        data-cw-asked={warning.message}
      >
        <Glyph name="tick" size={15} weight={2.8} />
        {t('eventMessages.ownersSent', { count: ask.now.owners })}
      </p>
    );

  const sending = ask.now.now === 'sending';
  const busy = sending && mine;

  return (
    <div className="cw-ask">
      <span className="cw-ask-row">
        <button
          type="button"
          className="desk-text cw-ask-button"
          aria-busy={busy}
          data-cw-ask={warning.message}
          {...offButton(sending, { dim: false })}
          onClick={() => onAsk(warning.id)}
        >
          {t('eventMessages.askOwner')}
        </button>
        {busy && <span className="cw-ring" aria-hidden="true" />}
      </span>
      {ask.now.now === 'notSent' && mine && (
        <p className="desk-error cw-failed" role="alert">
          <Glyph name="alert" size={15} weight={2.3} />
          {t('eventMessages.askNotSent')}
        </p>
      )}
    </div>
  );
}

/** The row's mark in Automatic messages: words and a triangle, with no link or button; the banner above has them. */
export function CreditsRowMark({ warning, id }: { warning: CreditsWarning; id: string }) {
  const { t } = useTranslation();

  return (
    <p id={id} className="cw-row-mark">
      <Glyph name="warn" size={16} weight={2.2} />
      {t('eventMessages.creditsWarning.rowMark', { date: sendsOn(warning, t) })}
    </p>
  );
}
