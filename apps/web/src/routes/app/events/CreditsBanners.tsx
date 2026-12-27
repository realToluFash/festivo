import type { CreditsWarning } from '@soirely/api-client';
import {
  type OwnerAsk,
  askNotSentLine,
  askPress,
  compareCreditsWarnings,
  formatEventClock,
  formatEventWeekday,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { duration, lessMotion } from '../../../leaving.ts';
import { offButton } from '../../../offButton.ts';
import './creditsBanners.css';

/** The banner names the automatic message as its row in Automatic messages does. */
const MESSAGE_NAME = {
  reminders: 'eventMessages.automatic.reminders',
  beforeYouCome: 'eventMessages.automatic.before',
} as const satisfies Record<CreditsWarning['message'], string>;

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
  const shown = useLeaving(warnings);

  if (shown.length === 0) return null;

  const onAsk = (id: string) => {
    if (ask.now.now === 'sending' || ask.now.now === 'sent') return;
    setAsk((was) => ({ ...was, pressed: id }));
    press(() => api.askOwnersForCredits(event.organisationId, event.id));
  };

  return (
    <div className="messages-credits-banners">
      {shown.map(({ warning, leaving }) => (
        <Banner
          key={warning.id}
          warning={warning}
          arriving={first != null && !first.has(warning.id)}
          leaving={leaving}
          way={billing ? <AddCredits /> : <AskPart warning={warning} ask={ask} onAsk={onAsk} />}
        />
      ))}
    </div>
  );
}

/** A cleared banner fades out over 120 ms, as the demo's stack does, and goes at once under Reduce motion; focus inside it moves to the page's title. */
function useLeaving(
  warnings: readonly CreditsWarning[],
): { warning: CreditsWarning; leaving: boolean }[] {
  const [was, setWas] = useState(warnings);
  const [gone, setGone] = useState<readonly CreditsWarning[]>([]);

  if (was !== warnings) {
    const still = new Set(warnings.map((one) => one.id));
    const left = was.filter((one) => !still.has(one.id));
    setWas(warnings);
    setGone([...gone.filter((one) => !still.has(one.id)), ...left]);
  }

  useLayoutEffect(() => {
    if (document.activeElement?.closest('.credits-warning-banner.is-leaving') != null)
      document.querySelector<HTMLElement>('[data-focus="title"]')?.focus();
  }, [gone]);

  useEffect(() => {
    if (gone.length === 0) return;
    const timer = window.setTimeout(() => setGone([]), lessMotion() ? 0 : duration('motionFast'));
    return () => window.clearTimeout(timer);
  }, [gone]);

  return [
    ...warnings.map((warning) => ({ warning, leaving: false })),
    ...gone.map((warning) => ({ warning, leaving: true })),
  ].sort((a, b) => compareCreditsWarnings(a.warning, b.warning));
}

function Banner({
  warning,
  arriving,
  leaving,
  way,
}: {
  warning: CreditsWarning;
  arriving: boolean;
  leaving: boolean;
  way: React.ReactNode;
}) {
  const { t } = useTranslation();
  const id = `credits-warning-title-${warning.id}`;

  return (
    <section
      className={
        leaving
          ? 'credits-warning-banner is-leaving'
          : arriving
            ? 'credits-warning-banner is-arriving'
            : 'credits-warning-banner'
      }
      aria-labelledby={id}
      aria-hidden={leaving || undefined}
      data-cw={warning.message}
    >
      <Glyph name="warn" size={20} weight={2.2} />
      <div className="credits-warning-words">
        <h2 id={id} className="credits-warning-title">
          {t('eventMessages.creditsWarning.title', {
            message: t(MESSAGE_NAME[warning.message]),
          })}
        </h2>
        <p className="credits-warning-text">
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
    <Link className="desk-text credits-warning-add" to="/app/settings/plan-and-billing">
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
        className="credits-warning-asked"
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
    <div className="credits-warning-ask">
      <span className="credits-warning-ask-row">
        <button
          type="button"
          className="desk-text credits-warning-ask-button"
          aria-busy={busy}
          data-cw-ask={warning.message}
          {...offButton(sending, { dim: false })}
          onClick={() => onAsk(warning.id)}
        >
          {t('eventMessages.askOwner')}
        </button>
        {busy && <span className="credits-warning-ring" aria-hidden="true" />}
      </span>
      {ask.now.now === 'notSent' && mine && (
        <p className="desk-error credits-warning-failed" role="alert">
          <Glyph name="alert" size={15} weight={2.3} />
          {askNotSentLine(ask.now, t, 'eventMessages', dateLocale())}
        </p>
      )}
    </div>
  );
}

/** The row's mark in Automatic messages: words and a triangle, with no link or button; the banner above has them. */
export function CreditsRowMark({ warning, id }: { warning: CreditsWarning; id: string }) {
  const { t } = useTranslation();

  return (
    <p id={id} className="credits-warning-row-mark">
      <Glyph name="warn" size={16} weight={2.2} />
      {t('eventMessages.creditsWarning.rowMark', { date: sendsOn(warning, t) })}
    </p>
  );
}
