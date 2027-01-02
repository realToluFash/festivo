import i18next from 'i18next';
import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { CrewOrder } from '../routes/crew/CrewPage.tsx';
import { type CrewAnswer, crewPage, crewStart } from './crewLinks.ts';
import { AsOf, GonePage, PreviewShell } from './CuePage.tsx';
import { type CueLang, type CueWorld, LOCALES, cueTime, langOf } from './cueLinks.ts';
import { laterBy } from './guestProgramme.ts';
import { dayOf, sampleItems } from './schedule.ts';
import { useLoad } from './useDataControl.ts';
import '../routes/app/events/runArea.css';
import './runView.css';
import './cuePage.css';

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
  const lang = langOf(params.get('locale'));
  const [load, retry] = useLoad(params.get('load') === 'failed' ? 'failed' : 'loaded');

  return (
    <PreviewShell
      lang={lang}
      line={i18next.getFixedT(lang)('crewLink.previewLine')}
      load={load}
      retry={retry}
    >
      <CrewView shown={crewPage(crewStart(params.get('state')))} lang={lang} asOf={null} />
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
    live.kind === 'order'
      ? (live.days.find((one) => one.day === dayOf(world.at))?.items ?? [])
      : [];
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
  const t = i18next.getFixedT(lang);

  if (shown.kind === 'gone') return <GonePage lang={lang} />;

  return (
    <CrewOrder
      page={shown}
      t={t}
      locale={LOCALES[lang]}
      lang={lang}
      asOf={asOf == null ? null : <AsOf said={t('cuePage.asOf', { time: cueTime(asOf, lang) })} />}
    />
  );
}
