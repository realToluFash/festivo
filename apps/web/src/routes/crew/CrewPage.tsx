import { type CrewPage as Page, type CrewItem, realtimeTopic } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';

import { api } from '../../api.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { dateLocale, showLanguage } from '../../i18n/index.ts';
import { useHubTopics } from '../app/events/useHubTopics.ts';
import { AsOf, LinkGone } from '../cue/CuePage.tsx';
import { cueLanguage } from '../cue/cuePage.ts';
import { useOfflineFace } from '../cue/useOfflineFace.ts';
import { screenTime } from '../screen/roomScreen.ts';
import { useLinkAnswer } from '../screen/useLinkAnswer.ts';
import { crewDayName, crewTime, underTitle } from './crew.ts';
import '../cue/cuePage.css';
import './crewPage.css';

type Order = Extract<Page, { kind: 'order' }>;

/** /crew/:token (sc-212706): the whole running order for everyone working the event, with no sign-in and nothing to press. */
export function CrewPageRoute() {
  const { token = '' } = useParams();

  return <CrewLive key={token} token={token} />;
}

function CrewLive({ token }: { token: string }) {
  const { t } = useTranslation();
  const fetchPage = useCallback((signal: AbortSignal) => api.crewPage(token, { signal }), [token]);
  const prepare = useCallback(
    (page: Page) =>
      showLanguage(page.kind === 'gone' ? null : cueLanguage(navigator.languages, page.locale)),
    [],
  );
  const { load, ask } = useLinkAnswer(fetchPage, prepare, neverOver);
  const shown = load.kind === 'shown' && load.answer.kind === 'order' ? load.answer : null;
  useOfflineFace();

  useEffect(() => () => void showLanguage(null), []);

  useHubTopics(
    shown == null ? [] : [realtimeTopic('EventScreens', shown.eventId)],
    () => api.crewPageSubscription(token),
    ask,
    ask,
  );

  return (
    <div className="cue-shell">
      <meta name="robots" content="noindex, nofollow" />
      <meta name="referrer" content="no-referrer" />
      {(load.kind === 'gone' || (load.kind === 'shown' && load.answer.kind === 'gone')) && (
        <LinkGone />
      )}
      {shown != null && (
        <CrewOrder
          page={shown}
          t={t}
          locale={dateLocale()}
          asOf={
            load.kind === 'shown' && load.offline ? (
              <AsOf time={screenTime(shown.at, dateLocale())} />
            ) : null
          }
        />
      )}
    </div>
  );
}

/** Moving a Finished event's end brings its page back, so a gone page keeps asking. */
function neverOver(): boolean {
  return false;
}

/** The order as the crew sees it, on their link, in Preview and in the design demo, which reads in a language of its own. */
export function CrewOrder({
  page,
  t,
  locale,
  lang,
  asOf = null,
}: {
  page: Pick<Order, 'days' | 'opensAt'>;
  t: TFunction;
  locale: string;
  lang?: string;
  asOf?: ReactNode;
}) {
  const opensAt = useRef(page.opensAt);

  /** Only as the page opens: a refresh or a reconnect leaves the reader where they are. */
  useLayoutEffect(() => {
    if (opensAt.current != null)
      document.getElementById(`crew-${opensAt.current}`)?.scrollIntoView({ block: 'start' });
  }, []);

  return (
    <main className="cue-page" lang={lang}>
      <header className="cue-head">
        <h1 className="cue-title">{t('crewPage.title')}</h1>
      </header>
      {page.days.length === 0 && <p className="crew-title">{t('crewPage.empty')}</p>}
      {page.days.map(({ day, items }) => (
        <section
          key={day}
          className={day === page.opensAt ? 'crew-day is-today' : 'crew-day'}
          aria-labelledby={`crew-${day}`}
        >
          <h2 id={`crew-${day}`} className="crew-day-name">
            {crewDayName(day, locale)}
          </h2>
          <ol className="cue-list">
            {items.map((item) => (
              <CrewRow key={item.id} item={item} day={day} t={t} locale={locale} />
            ))}
          </ol>
        </section>
      ))}
      {asOf != null && <div className="crew-asof">{asOf}</div>}
    </main>
  );
}

function CrewRow({
  item,
  day,
  t,
  locale,
}: {
  item: CrewItem;
  day: string;
  t: TFunction;
  locale: string;
}) {
  const under = underTitle(item);

  return (
    <li className={item.state === 'now' ? 'crew-row is-now' : 'crew-row'}>
      <p className="crew-when">
        <time className="crew-time" dateTime={item.startsAt}>
          {crewTime(item, day, locale)}
          <WordGap />
        </time>
        {item.lengthMinutes != null && (
          <span>
            {t('schedule.minutes', { count: item.lengthMinutes })}
            <WordGap />
          </span>
        )}
      </p>
      {item.state !== 'ahead' && (
        <p className={item.state === 'now' ? 'crew-state is-now' : 'crew-state'}>
          {item.state === 'now' ? (
            <span className="crew-now-dot" aria-hidden="true" />
          ) : (
            <Glyph name={item.state === 'done' ? 'tick' : 'slash'} size={20} weight={2.6} />
          )}
          <span>
            {t(STATE_WORDS[item.state])}
            <WordGap />
          </span>
        </p>
      )}
      <div className="crew-what">
        <p className="crew-title" dir="auto">
          {item.title}
          {under !== '' && <WordGap />}
        </p>
        {under !== '' && (
          <p className="crew-under" dir="auto">
            {under}
          </p>
        )}
      </div>
    </li>
  );
}

/** Neighbouring boxes reach a braille display as one word ("120 minDone"). No-break, since a lone plain space collapses to nothing. */
function WordGap() {
  return <span className="crew-gap">{'\u00a0'}</span>;
}

const STATE_WORDS = {
  now: 'runView.now',
  done: 'runView.done',
  skipped: 'night.rowSkipped',
} as const satisfies Record<Exclude<CrewItem['state'], 'ahead'>, string>;
