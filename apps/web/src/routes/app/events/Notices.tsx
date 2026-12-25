import { ApiError, type OrganisationEvent, type StaffReminder } from '@soirely/api-client';
import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Switch } from '../../../components/GeneralParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { can, useSessionState } from '../../../session.ts';
import { type NoticeMark, reminderLines } from '@soirely/domain';
import { Link } from 'react-router';
import { AskOwner } from './MessagesWaysPast.tsx';
import './notices.css';

/** The staffing page's Reminder the day before (sc-4333), with sc-96965's cost line and shortfall warning: Add credits for billing.manage, Ask an owner for anyone else. Read again whenever the roster changes, since who it reaches does. */
export function ReminderCard({
  event,
  manage,
  roster,
  onOver,
  onConcluded,
  announce,
}: {
  event: OrganisationEvent;
  manage: boolean;
  /** Changes whenever the roster does. */
  roster: unknown;
  /** The switch was refused because the event is over; the caller shows the line, as it does for a refused send. */
  onOver: () => void;
  onConcluded: () => void;
  announce: (text: string) => void;
}) {
  const { t } = useTranslation();
  const [card, setCard] = useState<StaffReminder | null>(null);
  const [busy, setBusy] = useState(false);
  const [notSaved, setNotSaved] = useState(false);
  const state = useSessionState();
  const session = state.status === 'signedIn' ? state.session : null;
  const billing =
    session != null &&
    session.organisation?.id === event.organisationId &&
    can(session, 'billing.manage');

  useEffect(() => {
    let live = true;
    api
      .staffReminder(event.id)
      .then((answer) => {
        if (live) setCard(answer);
      })
      .catch(() => undefined);

    return () => {
      live = false;
    };
  }, [event.id, roster]);

  const refreshEvent = useEffectEvent(onConcluded);
  const concluded = card?.concluded != null;
  useEffect(() => {
    if (concluded && event.phase !== 'finished') refreshEvent();
  }, [concluded, event.phase]);

  if (card == null) return null;
  const lines = reminderLines(card, dateLocale(), t);

  async function flip(next: boolean) {
    if (card == null || busy) return;
    setBusy(true);
    setNotSaved(false);
    try {
      setCard(await api.setStaffReminder(event.id, next));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'event_concluded') {
        onOver();
        announce(t('notices.alreadyOver'));
        setCard(await api.staffReminder(event.id).catch(() => card));
      } else {
        setNotSaved(true);
        announce(card.on ? t('notices.notSavedOn') : t('notices.notSavedOff'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="sn-card sv-card" aria-labelledby="sv-title">
        <div className="sn-card-top">
          <div className="sn-card-names">
            <h2 id="sv-title">{t('notices.card')}</h2>
          </div>
          {lines.kind === 'open' &&
            (manage ? (
              <Switch
                on={card.on}
                label={t('notices.switchLabel')}
                words={{ on: t('notices.on'), off: t('notices.off') }}
                told="sv-does"
                busy={busy}
                onChange={(next) => void flip(next)}
              />
            ) : (
              <p className="sv-word">{card.on ? t('notices.on') : t('notices.off')}</p>
            ))}
        </div>
        {lines.kind === 'finished' ? (
          <p className="sv-finished">{lines.line}</p>
        ) : (
          <>
            <p id="sv-does" className="mn-sub">
              {t('notices.does', { time: card.time })} {t('notices.doesAtEnd')}
            </p>
            {notSaved && (
              <p className="rs-missed" role="alert">
                <Glyph name="alert" size={15} weight={2.2} />
                {card.on ? t('notices.notSavedOn') : t('notices.notSavedOff')}
              </p>
            )}
            {(lines.top != null || lines.ceiling != null || lines.left.length > 0) && (
              <div className="sv-lines">
                {lines.top != null && <p className="sv-next">{lines.top}</p>}
                {lines.cost != null && <p className="sv-line">{lines.cost}</p>}
                {lines.short > 0 && (
                  <div className="sv-short">
                    <p className="sv-short-says">
                      <Glyph name="warn" size={18} weight={2.3} />
                      {t('notices.short', { count: lines.short })}
                    </p>
                    {billing ? (
                      <Link
                        to="/app/settings/plan-and-billing"
                        className="gs-pill is-primary sv-short-act"
                      >
                        {t('notices.addCredits')}
                      </Link>
                    ) : (
                      <AskOwner event={event} pill />
                    )}
                  </div>
                )}
                {lines.ceiling != null && <p className="sv-line">{lines.ceiling}</p>}
                {lines.left.map((line) => (
                  <p key={line} className="sv-line">
                    {line}
                  </p>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}

export function NoticeLines({ lines }: { lines: { mark: NoticeMark | null; words: string }[] }) {
  if (lines.length === 0) return null;

  return (
    <span className="sv-row-lines">
      {lines.map((line, i) => (
        <span
          key={`${i}-${line.words}`}
          className={line.mark == null ? 'sv-row-line is-under' : 'sv-row-line'}
        >
          {line.mark != null && <Mark mark={line.mark} />}
          {line.words}
        </span>
      ))}
    </span>
  );
}

const MARK_CLASS = {
  waiting: 'is-waiting',
  quiet: 'is-quiet',
  told: 'is-told',
  toldByText: 'is-told',
  failed: 'is-failed',
  unreachable: 'is-unreachable',
  called_off: 'is-called-off',
  ended: 'is-ended',
} satisfies Record<NoticeMark, string>;

const GLYPHS = {
  waiting: 'clock',
  quiet: 'bellOff',
  told: 'message',
  toldByText: 'message',
  failed: 'clear',
  unreachable: 'alert',
} as const;

/** A person nobody can reach: in place of their briefing word (sc-96965). */
export function UnreachableWord() {
  const { t } = useTranslation();

  return (
    <span className="rs-link">
      <Mark mark="unreachable" />
      {t('notices.unreachable')}
    </span>
  );
}

/** Each mark a shape of its own, so none relies on colour: a call-off struck through, an end a stop square. */
function Mark({ mark }: { mark: NoticeMark }) {
  if (mark === 'called_off' || mark === 'ended')
    return (
      <span className={`sv-mark ${MARK_CLASS[mark]}`} aria-hidden="true">
        <span className="sv-mark-inner" />
      </span>
    );

  return (
    <span className={`sv-mark ${MARK_CLASS[mark]}`} aria-hidden="true">
      <Glyph name={GLYPHS[mark]} size={mark === 'failed' ? 10 : 14} weight={2.6} />
    </span>
  );
}
