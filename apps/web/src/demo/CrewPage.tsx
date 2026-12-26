import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import {
  CREW_LINK_WORDS,
  CREW_WORDS,
  type CrewAnswer,
  type CrewRow,
  crewDayName,
  crewPage,
  crewStart,
  crewTime,
  underTitle,
} from './crewLinks.ts';
import { AsOf, GonePage, PreviewShell } from './CuePage.tsx';
import { type CueLang, type CueWorld, cueTime, langOf } from './cueLinks.ts';
import { laterBy } from './guestProgramme.ts';
import { dayOf, sampleItems } from './schedule.ts';
import { useLoad } from './useDataControl.ts';
import '../routes/app/events/runArea.css';
import './runView.css';
import './cuePage.css';
import './crewPage.css';

/** /demo/crew (sc-212706): the crew link's page, phone first, by ?state=. */
export function CrewPageRoute() {
  const [params] = useSearchParams();
  const raw = params.get('state');
  const locale = params.get('lang');

  return <CrewLive key={`${raw ?? ''}|${locale ?? ''}`} raw={raw} locale={locale} />;
}

/** /demo/events/:id/schedule/crew (sc-212706): Preview, in the member’s language. */
export function CrewPreviewRoute() {
  const [params] = useSearchParams();
  const [load, retry] = useLoad(params.get('load') === 'failed' ? 'failed' : 'loaded');

  return (
    <PreviewShell line={CREW_LINK_WORDS.previewLine} load={load} retry={retry}>
      <CrewView
        shown={crewPage(crewStart(params.get('state')))}
        lang={langOf(params.get('locale'))}
        asOf={null}
      />
    </PreviewShell>
  );
}

function CrewLive({ raw, locale }: { raw: string | null; locale: string | null }) {
  const start = crewStart(raw);
  const [world, setWorld] = useState<CueWorld>(start);
  const [held, setHeld] = useState<CueWorld | null>(start.offline ? start : null);
  const lang = locale == null ? start.lang : langOf(locale);
  const live = crewPage(world);
  const today =
    live.kind === 'order' ? (live.days.find((one) => one.day === dayOf(world.at))?.rows ?? []) : [];
  const running = today.filter((one) => one.state === 'now');
  const next = today.find((one) => one.state === 'ahead');

  const act = (label: string, change: Partial<CueWorld>) => (
    <button
      key={label}
      type="button"
      className="rv-act"
      onClick={() => setWorld({ ...world, ...change })}
    >
      {label}
    </button>
  );
  const marked = (id: string, started: string, ended?: string): Partial<CueWorld> => ({
    started: true,
    marks: { ...world.marks, [id]: ended == null ? { started } : { started, ended } },
  });

  return (
    <div className="cue-shell">
      <CrewView shown={crewPage(held ?? world)} lang={lang} asOf={held?.at ?? null} />
      <details className="rv-demo-only cue-demo">
        <summary>Demo only: what the event does</summary>
        <p>{`The clock reads ${cueTime(world.at, 'en')}. The page follows at once here; the product within 10 seconds of a press or an edit, within 60 when an item overruns, and within 60 when the link stops working.`}</p>
        <div className="cue-demo-acts">
          {running.map((one) =>
            act(
              `Done on ${one.title}`,
              marked(one.id, world.marks[one.id]?.started ?? world.at, world.at),
            ),
          )}
          {next != null && act(`Start ${next.title}`, marked(next.id, world.at))}
          {next != null &&
            act(`Skip ${next.title}`, { started: true, skipped: [...world.skipped, next.id] })}
          {next != null &&
            act(`Move ${next.title} 30 min later`, {
              items: world.items.map((one) =>
                one.id === next.id ? { ...one, starts: laterBy(one.starts, 30) } : one,
              ),
            })}
          {act('Move the clock on 5 min', { at: laterBy(world.at, 5) })}
          {world.items.length > 0
            ? act('Clear the schedule', { items: [], marks: {}, skipped: [] })
            : act('Add the items again', { items: sampleItems() })}
          <button
            type="button"
            className="rv-act"
            onClick={() => setHeld(held == null ? world : null)}
          >
            {held == null ? 'Lose the connection' : 'Reconnect'}
          </button>
          {!world.replaced && act('Replace this link on the Schedule', { replaced: true })}
          {!world.ended && act('Finish or call off the event', { ended: true })}
        </div>
      </details>
    </div>
  );
}

function CrewView({
  shown,
  lang,
  asOf,
}: {
  shown: CrewAnswer;
  lang: CueLang;
  asOf: string | null;
}) {
  const w = CREW_WORDS[lang];

  if (shown.kind === 'gone') return <GonePage lang={lang} />;

  return (
    <main className="cue-page" lang={lang}>
      <header className="cue-head">
        <h1 className="cue-title">{w.title}</h1>
        {shown.days.length > 0 && <p className="cue-text">{w.moves}</p>}
        {asOf != null && <AsOf time={asOf} lang={lang} />}
      </header>
      {shown.days.length === 0 && (
        <div className="cue-head">
          <p className="crew-title">{w.empty}</p>
          <p className="cue-text">{w.emptyNext}</p>
        </div>
      )}
      {shown.days.map(({ day, rows }) => (
        <section key={day} aria-labelledby={`crew-${day}`}>
          <h2 id={`crew-${day}`} className="crew-day-name">
            {crewDayName(day, lang)}
          </h2>
          <ol className="cue-list">
            {rows.map((row) => (
              <CrewItem key={row.id} row={row} day={day} lang={lang} />
            ))}
          </ol>
        </section>
      ))}
    </main>
  );
}

function CrewItem({ row, day, lang }: { row: CrewRow; day: string; lang: CueLang }) {
  const w = CREW_WORDS[lang];
  const under = underTitle(row);

  return (
    <li className={row.state === 'now' ? 'crew-row is-now' : 'crew-row'}>
      <p className="crew-when">
        <time className="crew-time" dateTime={row.startsAt}>
          {crewTime(row, day, lang)}
        </time>
        {row.lasts != null && <span>{w.lasts(row.lasts)}</span>}
      </p>
      {row.state !== 'ahead' && (
        <p className={row.state === 'now' ? 'crew-state is-now' : 'crew-state'}>
          {row.state === 'now' ? (
            <span className="crew-now-dot" aria-hidden="true" />
          ) : (
            <Glyph name={row.state === 'done' ? 'tick' : 'slash'} size={20} weight={2.6} />
          )}
          {w.states[row.state]}
        </p>
      )}
      <div className="crew-what">
        <p className="crew-title" dir="auto">
          {row.title}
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
