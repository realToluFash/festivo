import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import type { Reader } from './scheduleArea.ts';
import {
  type RunCard,
  type RunLine,
  cardDay,
  dayLine,
  isOpen,
  isRefused,
  leftShown,
  lengthWords,
  refusedWords,
  shownLines,
  whenOn,
  whoOf,
} from './runningOrder.ts';
import './runningOrder.css';

export interface RunCardActs {
  onAccept: (key: string | null) => void;
  onDiscard: (key: string | null) => void;
}

function Arrow() {
  const { t } = useTranslation();

  return (
    <>
      <span aria-hidden="true">{' → '}</span>
      <span className="visually-hidden">{` ${t('runningOrder.to')} `}</span>
    </>
  );
}

function Refused({ words }: { words: string }) {
  return (
    <p className="ra-status is-refused">
      <Glyph name="alert" size={16} weight={2.2} />
      <span>{words}</span>
    </p>
  );
}

function Status({ line, itemsMaximum }: { line: RunLine; itemsMaximum: number }) {
  const { t } = useTranslation();

  if (line.at === 'added' || line.at === 'saved')
    return (
      <>
        <p className={`ra-status is-${line.at}`}>
          <Glyph name="tick" size={16} weight={2.4} />
          <span>{t(line.at === 'added' ? 'runningOrder.added' : 'runningOrder.saved')}</span>
        </p>
        {line.notBack && <Refused words={t('runningOrder.notBack', { title: line.title })} />}
      </>
    );
  if (line.notSaved) return <Refused words={t('guestList.notSaved')} />;
  if (!isRefused(line)) return null;

  return <Refused words={refusedWords(line, t, itemsMaximum)} />;
}

function LineView({
  line,
  day,
  reader,
  itemsMaximum,
  acts,
}: {
  line: RunLine;
  day: string | null;
  reader: Reader;
  itemsMaximum: number;
  acts: RunCardActs;
}) {
  const { t } = useTranslation();
  const when = whenOn(line.startsAt, day, reader, t);
  const moves = line.kind === 'change' && line.wasStartsAt !== line.startsAt;
  const lengthens = line.kind === 'change' && line.wasLengthMinutes !== line.lengthMinutes;

  return (
    <li
      className={`ra-line is-${line.at}${line.notBack ? ' is-not-back' : ''}`}
      data-line={line.key}
    >
      <p className="ra-kind">
        <span className={`ra-tag is-${line.kind}`}>
          {t(line.kind === 'new' ? 'runningOrder.newItem' : 'runningOrder.change')}
        </span>
      </p>
      <h4 className="ra-title">{line.title}</h4>
      {line.kind === 'new' ? (
        <p className="ra-when">
          {when} · {lengthWords(line.lengthMinutes, t)}
        </p>
      ) : (
        <dl className="ra-diff">
          {moves && (
            <div>
              <dt>{t('schedule.starts')}</dt>
              <dd>
                {line.wasStartsAt == null ? '' : whenOn(line.wasStartsAt, day, reader, t)}
                <Arrow />
                <b>{when}</b>
              </dd>
            </div>
          )}
          {lengthens && (
            <div>
              <dt>{t('schedule.lasts')}</dt>
              <dd>
                {lengthWords(line.wasLengthMinutes, t)}
                <Arrow />
                <b>{lengthWords(line.lengthMinutes, t)}</b>
              </dd>
            </div>
          )}
        </dl>
      )}
      <p className="ra-who">{whoOf(line, t)}</p>
      <Status line={line} itemsMaximum={itemsMaximum} />
      {(isOpen(line) || isRefused(line)) && (
        <div className="ra-acts">
          {isOpen(line) && (
            <button
              type="button"
              className="desk-text"
              data-accept={line.key}
              aria-label={t('runningOrder.acceptAt', { title: line.title, time: when })}
              onClick={() => acts.onAccept(line.key)}
            >
              {t('runningOrder.accept')}
            </button>
          )}
          <button
            type="button"
            className="desk-text"
            data-discard={line.key}
            aria-label={t('runningOrder.discardAt', { title: line.title, time: when })}
            onClick={() => acts.onDiscard(line.key)}
          >
            {t('runningOrder.discard')}
          </button>
        </div>
      )}
    </li>
  );
}

/** sc-3995's card: the lines in time order, each with Accept and Discard, then what was left out and why, then Accept all and Discard. */
export function RunCardView({
  card,
  reader,
  itemsMaximum,
  acts,
}: {
  card: RunCard;
  reader: Reader;
  itemsMaximum: number;
  acts: RunCardActs;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const day = cardDay(card);
  const lines = shownLines(card);
  const none = card.lines.length === 0;
  const allGone = !none && card.discarded == null && lines.length === 0;
  const dayWords = dayLine(card, reader);

  return (
    <section className="ra-card" aria-labelledby={titleId}>
      <div className="ra-top">
        <h3 id={titleId} className="ra-first">
          {none
            ? t('runningOrder.nothingToAccept')
            : t('runningOrder.changes', { count: lines.length })}
        </h3>
        {!none && dayWords != null && <p className="ra-day">{dayWords}</p>}
        {none && <p className="ra-day">{t('runningOrder.notCharged')}</p>}
      </div>
      {lines.length > 0 && (
        <ul className="ra-lines">
          {lines.map((line) => (
            <LineView
              key={line.key}
              line={line}
              day={day}
              reader={reader}
              itemsMaximum={itemsMaximum}
              acts={acts}
            />
          ))}
        </ul>
      )}
      {allGone && <p className="ra-day">{t('runningOrder.allDiscarded')}</p>}
      {card.discarded != null && (
        <p className="ra-day">
          {t(card.discarded === 'all' ? 'runningOrder.allDiscarded' : 'runningOrder.restDiscarded')}
        </p>
      )}
      {card.leftOut.length > 0 && (
        <section className="ra-out" aria-label={t('runningOrder.leftOut')}>
          <h4 className="ra-sub">{t('runningOrder.leftOut')}</h4>
          <ul>
            {card.leftOut.map((one, at) => {
              const shown = leftShown(one, reader, t);

              return (
                <li key={at}>
                  {shown != null && <span className="ra-left-what">{shown}</span>}
                  <span className="ra-reason">
                    <Glyph name="alert" size={16} weight={2.2} />
                    <span>
                      <span className="ra-label">{t('runningOrder.leftOutLine')}</span> {one.reason}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {lines.some(isOpen) && (
        <div className="ra-card-acts">
          <button type="button" className="ap-pill is-primary" onClick={() => acts.onAccept(null)}>
            {t('runningOrder.acceptAll')}
          </button>
          <button
            type="button"
            className="ap-pill is-secondary"
            onClick={() => acts.onDiscard(null)}
          >
            {t('runningOrder.discard')}
          </button>
        </div>
      )}
    </section>
  );
}
