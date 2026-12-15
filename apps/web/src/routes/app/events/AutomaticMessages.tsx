import type {
  AutomaticMessageRow,
  AutomaticMessages,
  BeforeYouComeRow,
  CreditsWarning,
} from '@soirely/api-client';
import { formatWallClock } from '@soirely/domain';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { ActionPair } from '../../../components/ActionPair.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { useDialogKeys } from '../../../dialogFocus.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { meshFor } from '../../../mesh.ts';
import { offButton } from '../../../offButton.ts';
import { type Asking, type CardLoad, beforeOf, remindersOf, shownOn } from './automaticMessages.ts';
import { CreditsRowMark } from './CreditsBanners.tsx';
import { BellRow } from './MessagesBellRow.tsx';
import '../../../components/GeneralParts.css';
import './automaticMessages.css';

function nextDay(date: string): string {
  return new Intl.DateTimeFormat(dateLocale(), {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

export function AutomaticRow({
  eventId,
  line,
  on,
  onOpen,
}: {
  eventId: string;
  line: string | null;
  on: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const heading = t('eventMessages.automatic.heading');

  return (
    <ul className="mg-rows">
      <li>
        <Link
          to={`/app/events/${encodeURIComponent(eventId)}/messages/automatic`}
          className={on ? 'mg-row is-on' : 'mg-row'}
          aria-label={line == null ? heading : `${heading}, ${line}`}
          aria-current={on ? 'true' : undefined}
          data-focus="row:automatic"
          onClick={(click) => {
            if (!(click.metaKey || click.ctrlKey || click.shiftKey || click.altKey)) onOpen();
          }}
        >
          <span className={`mg-group today-cover is-${meshFor(eventId)} is-40`} aria-hidden="true">
            <Glyph name="clock" size={20} weight={2.1} />
          </span>
          <span className="desk-row-words">
            <span className="desk-row-title">
              <span className="desk-row-name">{heading}</span>
            </span>
            {line != null && <span className="desk-row-line">{line}</span>}
          </span>
        </Link>
      </li>
    </ul>
  );
}

const BONE_ROWS = ['reminders', 'beforeYouCome'] as const;

/** The card while it loads; while the event itself loads, the frame says so instead, and the card says nothing (sc-130910). */
export function CardBones({ status }: { status: string | null }) {
  const { t } = useTranslation();

  return (
    <div className="am-pane">
      <BellRow>
        <h2 id="am-auto" className="am-heading">
          {t('eventMessages.automatic.heading')}
        </h2>
      </BellRow>
      <section className="am-card" aria-labelledby="am-auto" aria-busy="true">
        {status != null && (
          <p className="desk-unseen" role="status">
            {status}
          </p>
        )}
        <ul className="am-rows" aria-hidden="true">
          {BONE_ROWS.map((key) => (
            <li key={key} className="am-row am-bones">
              <span className="am-bone am-bone-title" />
              <span className="am-bone am-bone-line" />
              <span className="am-bone am-bone-inset" />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function AutomaticCard({
  eventId,
  load,
  manage,
  whyId,
  asking,
  onPress,
  onPressTexts,
  onKeep,
  onTurnOff,
  onAgain,
}: {
  eventId: string;
  load: CardLoad;
  manage: boolean;
  whyId: string;
  asking: Asking | null;
  onPress: (row: AutomaticMessageRow | BeforeYouComeRow) => void;
  onPressTexts: (row: BeforeYouComeRow) => void;
  onKeep: () => void;
  onTurnOff: () => void;
  onAgain: () => void;
}) {
  const { t } = useTranslation();
  const heading = t('eventMessages.automatic.heading');

  if (load.kind === 'failed')
    return (
      <div className="am-pane">
        <BellRow>
          <h2 id="am-auto" className="am-heading" tabIndex={-1} data-focus="automatic">
            {heading}
          </h2>
        </BellRow>
        <section className="am-card" aria-labelledby="am-auto">
          <div className="mg-empty" role="alert">
            <p>{t('eventMessages.loadFailed')}</p>
            <button type="button" className="desk-text" onClick={onAgain}>
              {t('eventMessages.tryAgain')}
            </button>
          </div>
        </section>
      </div>
    );

  const row = load.kind === 'loaded' ? remindersOf(load.card) : null;
  const before = load.kind === 'loaded' ? beforeOf(load.card) : null;

  if (load.kind === 'loading' || row == null)
    return <CardBones status={t('eventMessages.automatic.loading')} />;

  return (
    <div className="am-pane">
      <BellRow>
        <h2 id="am-auto" className="am-heading" tabIndex={-1} data-focus="automatic">
          {heading}
        </h2>
      </BellRow>
      <section className="am-card" aria-labelledby="am-auto">
        {!manage && (
          <p id={whyId} className="mg-why">
            <Glyph name="info" size={16} weight={2.2} />
            <span>{t('eventMessages.automatic.viewOnly', { area: t('eventNav.messages') })}</span>
          </p>
        )}
        {!load.card.published && (
          <p className="am-inset am-draft">
            <span className="am-ring" aria-hidden="true" />
            {t('eventMessages.automatic.draft')}
          </p>
        )}
        <ul className="am-rows">
          <RemindersRow
            eventId={eventId}
            row={row}
            warning={warned(load.card, 'reminders')}
            manage={manage}
            whyId={whyId}
            onPress={onPress}
          />
          {before != null && (
            <BeforeRow
              row={before}
              warning={warned(load.card, 'beforeYouCome')}
              manage={manage}
              whyId={whyId}
              onPress={onPress}
              onPressTexts={onPressTexts}
            />
          )}
        </ul>
        <p className="am-footer">{t('eventMessages.automatic.footerByInvitation')}</p>
      </section>
      {asking === 'reminders' && (
        <TurnOff
          title={t('eventMessages.automatic.remindersTitle')}
          body={t('eventMessages.automatic.remindersBody', { count: row.waiting })}
          onKeep={onKeep}
          onTurnOff={onTurnOff}
        />
      )}
      {asking === 'beforeYouCome' && before != null && (
        <TurnOff
          title={t('eventMessages.automatic.beforeTitle')}
          body={t('eventMessages.automatic.beforeBody', { count: before.waiting })}
          onKeep={onKeep}
          onTurnOff={onTurnOff}
        />
      )}
    </div>
  );
}

function warned(
  card: AutomaticMessages,
  message: CreditsWarning['message'],
): CreditsWarning | null {
  return (card.creditsWarnings ?? []).find((one) => one.message === message) ?? null;
}

function RemindersRow({
  eventId,
  row,
  warning,
  manage,
  whyId,
  onPress,
}: {
  eventId: string;
  row: AutomaticMessageRow;
  warning: CreditsWarning | null;
  manage: boolean;
  whyId: string;
  onPress: (row: AutomaticMessageRow) => void;
}) {
  const { t } = useTranslation();
  const name = t('eventMessages.automatic.reminders');
  const on = shownOn(row);
  const off = !row.available || !manage;

  return (
    <li className="am-row">
      <div className="am-row-top">
        <h3 className="am-name">{name}</h3>
        <button
          type="button"
          role="switch"
          className="general-switch am-switch"
          aria-checked={on}
          aria-label={name}
          aria-describedby={manage ? 'am-reminders-when' : `${whyId} am-reminders-when`}
          data-focus="switch:reminders"
          data-dim={off || undefined}
          {...offButton(off, { dim: false })}
          onClick={() => onPress(row)}
        >
          <span className="general-track" aria-hidden="true">
            <span className="general-knob" />
          </span>
          <span className="general-word" aria-hidden="true">
            {on ? t('eventMessages.automatic.on') : t('eventMessages.automatic.off')}
          </span>
        </button>
      </div>
      <div id="am-reminders-when" className="am-words">
        <p className="am-line">
          {row.noReplyBy
            ? t('eventMessages.automatic.remindersWhenNoDate')
            : t('eventMessages.automatic.remindersWhen')}
        </p>
        <p className="am-line">{t('eventMessages.automatic.limit')}</p>
        <p className="am-line">
          {t('eventMessages.automatic.time', { time: formatWallClock(row.time, dateLocale()) })}
        </p>
        {on && row.credits != null && row.credits > 0 && (
          <p className="am-line am-row-credits" data-testid="am-reminders-credits">
            <Glyph name="coin" size={16} weight={2.2} />
            {t('eventMessages.automatic.credits', { count: row.credits })}
          </p>
        )}
        {on && warning != null && <CreditsRowMark warning={warning} id="am-reminders-mark" />}
      </div>
      {on && row.next != null && (
        <p className="am-inset am-next">
          <Glyph name="clock" size={16} weight={2.2} />
          {t('eventMessages.automatic.next', {
            date: nextDay(row.next.date),
            count: row.next.count,
          })}
        </p>
      )}
      {row.unavailable && (
        <p className="am-inset am-unavailable">
          <span className="am-ring" aria-hidden="true" />
          <Link to={`/app/events/${encodeURIComponent(eventId)}`}>
            {t('eventMessages.automatic.unavailable')}
          </Link>
        </p>
      )}
    </li>
  );
}

/** Before you come (sc-4329): its second switch asks nothing either way and shows only while the row is on; it keeps its value while the row is off. */
function BeforeRow({
  row,
  warning,
  manage,
  whyId,
  onPress,
  onPressTexts,
}: {
  row: BeforeYouComeRow;
  warning: CreditsWarning | null;
  manage: boolean;
  whyId: string;
  onPress: (row: BeforeYouComeRow) => void;
  onPressTexts: (row: BeforeYouComeRow) => void;
}) {
  const { t } = useTranslation();
  const name = t('eventMessages.automatic.before');
  const texts = t('eventMessages.automatic.beforeTexts');
  const on = shownOn(row);
  const off = !row.available || !manage;
  const credits = row.textsCredits != null && row.textsCredits > 0 ? row.textsCredits : null;
  const marked = on && row.texts && warning != null ? warning : null;
  const told = [
    manage ? null : whyId,
    credits == null ? null : 'am-paid-credits',
    marked == null ? null : 'am-before-mark',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <li className="am-row">
      <div className="am-row-top">
        <h3 className="am-name">{name}</h3>
        <button
          type="button"
          role="switch"
          className="general-switch am-switch"
          aria-checked={on}
          aria-label={name}
          aria-describedby={manage ? 'am-before-when' : `${whyId} am-before-when`}
          data-focus="switch:beforeYouCome"
          data-dim={off || undefined}
          {...offButton(off, { dim: false })}
          onClick={() => onPress(row)}
        >
          <span className="general-track" aria-hidden="true">
            <span className="general-knob" />
          </span>
          <span className="general-word" aria-hidden="true">
            {on ? t('eventMessages.automatic.on') : t('eventMessages.automatic.off')}
          </span>
        </button>
      </div>
      <div id="am-before-when" className="am-words">
        <p className="am-line">{t('eventMessages.automatic.beforeWhen')}</p>
        <p className="am-line">
          {t('eventMessages.automatic.time', { time: formatWallClock(row.time, dateLocale()) })}
        </p>
      </div>
      {on && (
        <div className="am-inset am-paid">
          <button
            type="button"
            role="switch"
            className="general-switch am-switch am-paid-switch"
            aria-checked={row.texts}
            aria-describedby={told === '' ? undefined : told}
            data-focus="switch:beforeYouComeTexts"
            data-dim={off || undefined}
            {...offButton(off, { dim: false })}
            onClick={() => onPressTexts(row)}
          >
            <span className="am-paid-name">{texts}</span>
            <span className="am-paid-control" aria-hidden="true">
              <span className="general-track">
                <span className="general-knob" />
              </span>
              <span className="general-word">
                {row.texts ? t('eventMessages.automatic.on') : t('eventMessages.automatic.off')}
              </span>
            </span>
          </button>
          {credits != null && (
            <span id="am-paid-credits" className="am-paid-credits">
              <Glyph name="coin" size={16} weight={2.2} />
              {t('eventMessages.automatic.credits', { count: credits })}
            </span>
          )}
          {marked != null && <CreditsRowMark warning={marked} id="am-before-mark" />}
        </div>
      )}
      {on && row.sent != null && (
        <p className="am-inset am-next">
          <Glyph name="tick" size={16} weight={2.4} />
          {t('eventMessages.automatic.gone', {
            date: nextDay(row.sent.date),
            count: row.sent.count,
          })}
        </p>
      )}
      {on && row.next != null && (
        <p className="am-inset am-next">
          <Glyph name="clock" size={16} weight={2.2} />
          {t('eventMessages.automatic.next', {
            date: nextDay(row.next.date),
            count: row.next.count,
          })}
        </p>
      )}
    </li>
  );
}

function TurnOff({
  title,
  body,
  onKeep,
  onTurnOff,
}: {
  title: string;
  body: string;
  onKeep: () => void;
  onTurnOff: () => void;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const keep = useRef<HTMLButtonElement>(null);

  useDialogKeys(box, onKeep, false);
  useEffect(() => keep.current?.focus(), []);

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" />
      <div
        ref={box}
        className="dialog am-off"
        role="dialog"
        aria-modal="true"
        aria-labelledby="am-off-title"
        aria-describedby="am-off-line"
        tabIndex={-1}
      >
        <div className="dialog-heading">
          <h2 id="am-off-title">{title}</h2>
          <p id="am-off-line">{body}</p>
        </div>
        <ActionPair
          className="dialog-actions"
          dismiss={
            <button ref={keep} type="button" className="link-button" onClick={onKeep}>
              {t('eventMessages.automatic.keepOn')}
            </button>
          }
          confirm={
            <button type="button" className="button button-danger" onClick={onTurnOff}>
              {t('eventMessages.automatic.turnOff')}
            </button>
          }
        />
      </div>
    </>
  );
}
