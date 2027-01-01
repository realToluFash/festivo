import { type CuePage as Page, realtimeTopic } from '@soirely/api-client';
import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';

import { api } from '../../api.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { dateLocale, showLanguage } from '../../i18n/index.ts';
import { NotFound } from '../public/NotFound.tsx';
import { useHubTopics } from '../app/events/useHubTopics.ts';
import { screenTime } from '../screen/roomScreen.ts';
import { useLinkAnswer } from '../screen/useLinkAnswer.ts';
import { TextMeCard, TextMePreview } from './TextMeCard.tsx';
import { cueLanguage } from './cuePage.ts';
import { textLine } from './textMe.ts';
import { useOfflineFace } from './useOfflineFace.ts';
import { type Wake, useWakeLock } from './useWakeLock.ts';
import './cuePage.css';

/** /c/:token (sc-3896): an owner's own cues on their own phone, with no sign-in and the screen kept on. */
export function CuePageRoute() {
  const { token = '' } = useParams();

  return <CueLive key={token} token={token} />;
}

function CueLive({ token }: { token: string }) {
  const fetchPage = useCallback((signal: AbortSignal) => api.cuePage(token, { signal }), [token]);
  const prepare = useCallback(
    (page: Page) =>
      showLanguage(page.kind === 'gone' ? null : cueLanguage(navigator.languages, page.locale)),
    [],
  );
  const { load, ask } = useLinkAnswer(fetchPage, prepare, ended);
  const shown = load.kind === 'shown' ? load.answer : null;
  const eventId = shown != null && 'eventId' in shown ? shown.eventId : null;
  const over = shown != null && ended(shown);
  const wake = useWakeLock(shown?.kind === 'cues');
  useOfflineFace();

  useEffect(() => () => void showLanguage(null), []);

  useHubTopics(
    eventId == null || over ? [] : [realtimeTopic('EventScreens', eventId)],
    () => api.cuePageSubscription(token),
    ask,
    ask,
  );

  if (load.kind === 'gone') return <NotFound />;

  return (
    <div className="cue-shell">
      <meta name="robots" content="noindex, nofollow" />
      <meta name="referrer" content="no-referrer" />
      {load.kind === 'shown' && (
        <CueView
          page={load.answer}
          asOf={load.offline ? load.answer.at : null}
          wake={wake}
          texting={{ token, askedAt: load.askedAt, onChanged: ask }}
        />
      )}
    </div>
  );
}

/** An ended event cannot come back, so its page stops asking; a gone page keeps asking, since its name can get items back. */
function ended(page: Page): boolean {
  return page.kind === 'ended';
}

/** The page as the owner sees it; Preview as shows the same, with the wake-held line and a Text me that does nothing. */
export function CueView({
  page,
  asOf,
  wake,
  texting,
}: {
  page: Page;
  asOf: string | null;
  wake: Wake;
  texting?: { token: string; askedAt: number; onChanged: () => void };
}) {
  const { t } = useTranslation();
  const time = (at: string) => screenTime(at, dateLocale());

  if (page.kind === 'gone') return <LinkGone />;
  if (page.kind === 'ended' || page.kind === 'allDone')
    return (
      <main className="cue-page is-said">
        <h1 className="cue-said">{t('cuePage.noMore')}</h1>
        <p className="cue-text">{t('cuePage.thanks', { name: page.name })}</p>
        {page.kind === 'allDone' && (
          <p className="cue-text">
            {t('cuePage.willMessage', { organisation: page.organisation })}
          </p>
        )}
        {asOf != null && <AsOf time={time(asOf)} />}
      </main>
    );

  const header = [page.role, page.place, t('cuePage.left', { count: page.left })]
    .filter((part): part is string => part != null && part.trim() !== '')
    .join(' · ');

  return (
    <main className="cue-page">
      <header className="cue-head">
        <h1 className="cue-title" dir="auto">
          {t('cuePage.title', { name: page.name })}
        </h1>
        <p className="cue-text" dir="auto">
          {header}
        </p>
        {asOf != null && <AsOf time={time(asOf)} />}
      </header>
      <div className="cue-body">
        <div className="cue-left">
          <section className="cue-on" aria-labelledby="cue-on-h">
            <h2 id="cue-on-h" className="cue-label">
              {t('cuePage.on')}
            </h2>
            <p className="cue-on-time">
              <time dateTime={page.on.startsAt}>
                {t('cuePage.about', { time: time(page.on.startsAt) })}
              </time>
            </p>
            <p key={page.on.id} className="cue-on-title" dir="auto">
              {page.on.title}
            </p>
            {page.on.place != null && (
              <p className="cue-text" dir="auto">
                {page.on.place}
              </p>
            )}
            {page.on.note != null && (
              <p className="cue-note" dir="auto">
                {page.on.note}
              </p>
            )}
          </section>
          {page.texts?.preview === true || texting == null ? (
            <TextMePreview
              line={textLine(
                [page.on, ...page.later].map((one) => ({ ...one, text: null })),
                page.at,
              )}
            />
          ) : (
            page.texts != null && (
              <TextMeCard
                token={texting.token}
                texts={page.texts}
                at={page.at}
                askedAt={texting.askedAt}
                offline={asOf != null}
                onChanged={texting.onChanged}
              />
            )
          )}
        </div>
        {page.later.length > 0 && (
          <section className="cue-later" aria-labelledby="cue-later-h">
            <h2 id="cue-later-h" className="cue-label">
              {t('cuePage.later')}
            </h2>
            <ol className="cue-list">
              {page.later.map((one) => (
                <li key={one.id} className="cue-row">
                  <time className="cue-row-time" dateTime={one.startsAt}>
                    {t('cuePage.about', { time: time(one.startsAt) })}
                  </time>
                  <span className="cue-row-title" dir="auto">
                    {one.title}
                  </span>
                  {one.place != null && (
                    <span className="cue-text" dir="auto">
                      {one.place}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
      <p className="cue-text cue-wake">
        <Glyph name={wake === 'held' ? 'device' : 'alert'} size={22} weight={2.2} />
        {wake === 'held' ? t('cuePage.wakeHeld') : t('cuePage.wakeNone')}
      </p>
    </main>
  );
}

/** A link that opens nothing, and nothing about its event. */
export function LinkGone() {
  const { t } = useTranslation();

  return (
    <main className="cue-page is-said">
      <h1 className="cue-said">{t('staffLink.goneTitle')}</h1>
      <p className="cue-text">{t('staffLink.goneBody')}</p>
      <p className="cue-text">{t('staffLink.goneNext')}</p>
      <p className="cue-text cue-foot">{t('staffLink.foot')}</p>
    </main>
  );
}

export function AsOf({ time }: { time: string }) {
  const { t } = useTranslation();

  return (
    <p className="cue-text cue-asof" role="status">
      <span className="cue-dot" aria-hidden="true" />
      {t('cuePage.asOf', { time })}
    </p>
  );
}
