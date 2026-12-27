import i18next from 'i18next';
import { type ReactNode, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { TextAction } from '../components/SettingsParts.tsx';
import {
  CUE_WORDS,
  type CueAnswer,
  type CueLang,
  type CueWorld,
  type Wake,
  cuePage,
  cueStart,
  cueTime,
  headerLine,
  keyOfSlug,
  langOf,
  ownersOf,
  worldOf,
} from './cueLinks.ts';
import { TextMeCard, TextMeDemo, TextMePreview } from './TextMeCard.tsx';
import { laterBy } from './guestProgramme.ts';
import { scheduleAt } from './schedule.ts';
import {
  ON_WORDS,
  type TextMeState,
  textLine,
  textMeState,
  tooCloseAt,
  upcomingOf,
  waitingSaid,
} from './textMe.ts';
import { type Load, useLoad } from './useDataControl.ts';
import { type Card, afterStop, useTextMe } from './useTextMe.ts';
import '../components/SettingsParts.css';
import '../routes/app/events/runArea.css';
import './runView.css';
import './cuePage.css';

/** /demo/cue/:who (sc-3896): the cue link's page, phone first, by ?state=. */
export function CuePageRoute() {
  const { who } = useParams();
  const [params] = useSearchParams();
  const raw = params.get('state');
  const text = textMeState(params.get('text'));
  const lang = params.get('lang');

  return (
    <CueLive
      key={`${who ?? ''}|${raw ?? ''}|${params.get('text') ?? ''}|${lang ?? ''}`}
      who={who}
      raw={raw}
      text={text}
      locale={lang}
    />
  );
}

/** /demo/events/:id/schedule/cues/:who (sc-3896): Preview as {owner}, in the member’s language. */
export function CuePreviewRoute() {
  const { who } = useParams();
  const [params] = useSearchParams();
  const start = cueStart(params.get('state'));
  const world = worldOf(start);
  const lang = langOf(params.get('locale'));
  const key = keyOfSlug(world.items, who);
  const shown = cuePage(world, key ?? '');
  const card =
    params.get('text') === 'preview' ? (
      <TextMePreview line={textLine(upcomingOf(world, key ?? ''), world.at)} />
    ) : null;
  const name =
    ownersOf(world.items).find((one) => one.key === key)?.name ?? (who ?? '').replace(/-/g, ' ');
  const [load, retry] = useLoad(params.get('load') === 'failed' ? 'failed' : 'loaded');

  return (
    <PreviewShell
      lang={lang}
      line={i18next.getFixedT(lang)('cueLinks.previewLine', { name })}
      load={load}
      retry={retry}
    >
      <CueView shown={shown} lang={lang} asOf={null} wake="held" card={card} />
    </PreviewShell>
  );
}

export function PreviewShell({
  lang,
  line,
  load,
  retry,
  children,
}: {
  lang: CueLang;
  line: string;
  load: Load;
  retry: () => void;
  children: ReactNode;
}) {
  const t = i18next.getFixedT(lang);
  const [params] = useSearchParams();
  const locale = params.get('locale');

  return (
    <div className="cue-preview" lang={lang}>
      <header className="cue-preview-bar">
        <Link
          className="gs-pill is-secondary cue-back"
          to={scheduleAt(undefined, locale == null ? '' : `locale=${locale}`)}
        >
          <Glyph name="back" size={16} weight={2.2} />
          {t('cueLinks.previewBack')}
        </Link>
        <p className="cue-preview-badge">
          <Glyph name="eye" size={16} weight={2.2} />
          {t('cueLinks.previewBadge')}
        </p>
        <p className="cue-preview-line">{line}</p>
      </header>
      <section className="cue-preview-frame" aria-label={t('cueLinks.previewBadge')}>
        {load === 'loaded' ? (
          children
        ) : (
          <div className="desk-failed cue-preview-failed">
            <p className="desk-line" role="status">
              {load === 'loading' ? t('cueLinks.previewLoading') : t('cueLinks.previewFailed')}
            </p>
            {load === 'failed' && <TextAction label={t('cueLinks.tryAgain')} onClick={retry} />}
          </div>
        )}
      </section>
    </div>
  );
}

/** What an offline page still shows, and what the server did to the card meanwhile. */
interface Held {
  world: CueWorld;
  missed: Partial<Card>;
}

function CueLive({
  who,
  raw,
  text,
  locale,
}: {
  who: string | undefined;
  raw: string | null;
  text: TextMeState | null;
  /** ?lang=, over the state's own language. */
  locale: string | null;
}) {
  const start = cueStart(text?.cue ?? raw);
  const [world, setWorld] = useState<CueWorld>(() => ({
    ...worldOf(start),
    ...(text?.at == null ? {} : { at: text.at }),
    ...(text?.marks == null ? {} : { marks: text.marks }),
  }));
  const key = keyOfSlug(world.items, who);
  const live = cuePage(world, key ?? '');
  const [held, setHeld] = useState<Held | null>(() =>
    start.offline ? { world, missed: {} } : null,
  );
  const wake = useWakeLock(start.wake);
  const seen = held?.world ?? world;
  const shown = cuePage(seen, key ?? '');
  const lang: CueLang = locale == null ? start.lang : langOf(locale);
  const on = live.kind === 'cues' ? world.items.find((one) => one.id === live.on.id) : undefined;
  const running = on != null && world.marks[on.id] != null && world.marks[on.id]?.ended == null;
  const [card, setCard] = useTextMe(text?.card ?? { step: 'off' });
  const server: Card = { ...card, ...held?.missed };
  const setServer = (next: Partial<Card>) => {
    if (held == null) setCard(next);
    else setHeld({ ...held, missed: { ...held.missed, ...next } });
  };
  const upcoming = upcomingOf(seen, key ?? '');
  const ahead = upcomingOf(world, key ?? '').map((one) => one.title);
  const textMe =
    text == null ? null : (
      <TextMeCard
        card={card}
        set={setCard}
        line={textLine(upcoming, seen.at)}
        offline={held != null}
        tooClose={() => tooCloseAt(upcoming, seen.at)}
        waiting={upcoming
          .map((one) => one.title)
          .filter((title) => card.on?.waiting.includes(title))}
        words={ON_WORDS[lang]}
        lang={lang}
      />
    );

  const reconnect = () => {
    const stopped = card.on != null && server.on == null;

    setHeld(null);
    setCard({
      ...held?.missed,
      ...(stopped
        ? afterStop(card, ON_WORDS[lang].stopped)
        : {
            said: waitingSaid(
              card.on?.waiting ?? [],
              server.on?.waiting ?? [],
              ahead,
              ON_WORDS[lang],
            ),
          }),
    });
  };

  const mark = (id: string, started: string, ended?: string) => {
    setServer({ said: '' });
    setWorld({
      ...world,
      started: true,
      marks: { ...world.marks, [id]: ended == null ? { started } : { started, ended } },
    });
  };

  return (
    <div className="cue-shell">
      <CueView shown={shown} lang={lang} asOf={held?.world.at ?? null} wake={wake} card={textMe} />
      <details className="rv-demo-only cue-demo">
        <summary>Demo only: what the event does</summary>
        <p>{`The clock reads ${cueTime(world.at, 'en')}. The page follows at once here; the product within 10 seconds of a press, within 60 when an item overruns, and within 60 when the link is replaced.`}</p>
        <div className="cue-demo-acts">
          {on != null && running && (
            <button
              type="button"
              className="rv-act"
              onClick={() => mark(on.id, world.marks[on.id]?.started ?? world.at, world.at)}
            >
              {`Done on ${on.title}`}
            </button>
          )}
          {on != null && !running && (
            <button type="button" className="rv-act" onClick={() => mark(on.id, world.at)}>
              {`Start ${on.title}`}
            </button>
          )}
          {on != null && !running && (
            <button
              type="button"
              className="rv-act"
              onClick={() => {
                setServer({ said: '' });
                setWorld({ ...world, skipped: [...world.skipped, on.id] });
              }}
            >
              {`Skip ${on.title}`}
            </button>
          )}
          <button
            type="button"
            className="rv-act"
            onClick={() => setWorld({ ...world, at: laterBy(world.at, 5) })}
          >
            Move the clock on 5 min
          </button>
          <button
            type="button"
            className="rv-act"
            onClick={() => (held == null ? setHeld({ world, missed: {} }) : reconnect())}
          >
            {held == null ? 'Lose the connection' : 'Reconnect'}
          </button>
          {!world.replaced && (
            <button
              type="button"
              className="rv-act"
              onClick={() => setWorld({ ...world, replaced: true })}
            >
              Replace this link on the Schedule
            </button>
          )}
          {!world.ended && (
            <button
              type="button"
              className="rv-act"
              onClick={() => setWorld({ ...world, ended: true })}
            >
              Finish or call off the event
            </button>
          )}
        </div>
        <p>{`Screen wake lock: ${wake === 'held' ? 'held' : 'not held by this browser'}.`}</p>
        {text != null && (
          <TextMeDemo card={server} set={setServer} ahead={ahead} words={ON_WORDS[lang]} />
        )}
      </details>
    </div>
  );
}

/** Asks for a screen wake lock (W3C Screen Wake Lock API) while open and again on coming back; the line follows what the browser last answered. */
function useWakeLock(start: Wake | null): Wake {
  const [wake, setWake] = useState<Wake>(start ?? 'held');

  useEffect(() => {
    if (start === 'none') return;
    let lock: WakeLockSentinel | null = null;
    let pending = false;
    let gone = false;
    const ask = () => {
      if (gone || pending || lock != null || document.visibilityState !== 'visible') return;
      if (navigator.wakeLock == null) {
        setWake('none');

        return;
      }
      pending = true;
      navigator.wakeLock.request('screen').then(
        (got) => {
          pending = false;
          if (gone) {
            void got.release();

            return;
          }
          lock = got;
          setWake('held');
          got.addEventListener('release', () => {
            lock = null;
            if (gone) return;
            setWake('none');
            ask();
          });
        },
        () => {
          pending = false;
          if (!gone) setWake('none');
        },
      );
    };

    ask();
    document.addEventListener('visibilitychange', ask);

    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [start]);

  return wake;
}

function CueView({
  shown,
  lang,
  asOf,
  wake,
  card,
}: {
  shown: CueAnswer;
  lang: CueLang;
  asOf: string | null;
  wake: Wake;
  /** sc-14611's Text me card, under You're on; only on the states that show it. */
  card: ReactNode;
}) {
  const w = CUE_WORDS[lang];

  if (shown.kind === 'gone') return <GonePage lang={lang} />;
  if (shown.kind === 'ended' || shown.kind === 'allDone')
    return (
      <main className="cue-page is-said" lang={lang}>
        <h1 className="cue-said">{w.noMore}</h1>
        <p className="cue-text">{w.thanks(shown.name)}</p>
        {shown.kind === 'allDone' && <p className="cue-text">{w.willMessage(shown.organiser)}</p>}
        {asOf != null && <AsOf said={w.asOf(cueTime(asOf, lang))} />}
      </main>
    );

  return (
    <main className="cue-page" lang={lang}>
      <header className="cue-head">
        <h1 className="cue-title" dir="auto">
          {w.title(shown.name)}
        </h1>
        <p className="cue-text" dir="auto">
          {headerLine(shown, lang)}
        </p>
        {asOf != null && <AsOf said={w.asOf(cueTime(asOf, lang))} />}
      </header>
      <div className="cue-body">
        <div className="cue-left">
          <section className="cue-on" aria-labelledby="cue-on-h">
            <h2 id="cue-on-h" className="cue-label">
              {w.on}
            </h2>
            <p className="cue-on-time">
              <time dateTime={shown.on.about}>{w.about(cueTime(shown.on.about, lang))}</time>
            </p>
            <p key={shown.on.id} className="cue-on-title" dir="auto">
              {shown.on.title}
            </p>
            {shown.on.place != null && (
              <p className="cue-text" dir="auto">
                {shown.on.place}
              </p>
            )}
            {shown.on.note != null && (
              <p className="cue-note" dir="auto">
                {shown.on.note}
              </p>
            )}
          </section>
          {card}
        </div>
        {shown.later.length > 0 && (
          <section className="cue-later" aria-labelledby="cue-later-h">
            <h2 id="cue-later-h" className="cue-label">
              {w.later}
            </h2>
            <ol className="cue-list">
              {shown.later.map((one) => (
                <li key={one.id} className="cue-row">
                  <time className="cue-row-time" dateTime={one.about}>
                    {w.about(cueTime(one.about, lang))}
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
        {wake === 'held' ? w.wakeHeld : w.wakeNone}
      </p>
    </main>
  );
}

export function GonePage({ lang }: { lang: CueLang }) {
  const w = CUE_WORDS[lang];

  return (
    <main className="cue-page is-said" lang={lang}>
      <h1 className="cue-said">{w.goneTitle}</h1>
      <p className="cue-text">{w.goneBody}</p>
      <p className="cue-text">{w.goneNext}</p>
      <p className="cue-text cue-foot">{w.foot}</p>
    </main>
  );
}

export function AsOf({ said }: { said: string }) {
  return (
    <p className="cue-text cue-asof" role="status">
      <span className="cue-dot" aria-hidden="true" />
      {said}
    </p>
  );
}
