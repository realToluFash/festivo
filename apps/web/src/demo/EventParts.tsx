import { type ReactNode, useCallback, useMemo, useState } from 'react';
import i18next, { type TFunction } from 'i18next';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { type CardStepAction, type Milestone, eventPhase } from '@soirely/domain';

import { EventCard as ProductCard, EventThumb } from '../components/EventCard.tsx';
import { EventRow as ProductRow } from '../components/EventsList.tsx';
import { Toast } from '../components/Toast.tsx';
import { type Told, ActionToast } from './ActionToast.tsx';
import { type Shown, howSoon, rowLine, rowTag, shownEvent } from '../eventsList.ts';
import { dateLocale } from '../i18n/index.ts';
import {
  type SampleEvent,
  type Shown as DemoShown,
  type Tab,
  EVENT_WORDS,
  phaseWord,
  tagKind,
  venueLine,
} from './events.ts';
import { Glyph } from '../components/Glyph.tsx';
import { type CardMilestone, KW } from './kitchen.ts';
import { stepless } from './liveOneDay.ts';
import './liveOneDay.css';
import { LayersContext } from '../layers.ts';
import { PhoneBarContext, usePhoneShell } from './phoneBar.ts';
import { DeskSearch } from './Search.tsx';
import { Chevron, RowWords, Tag } from '../components/SettingsParts.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
import './today.css';
import '../components/SettingsParts.css';
import '../components/eventPage.css';
import './events.css';
import './kitchen.css';
import './phone.css';

/** The desk Events sits in: a sidebar, the main card, the layers dialogs open on, and a toast. */
export function EventsShell({
  renderSide,
  told: first = null,
  fit = false,
  ownNav = false,
  renderAside,
  children,
}: {
  renderSide: (tell: Tell, covered: boolean) => ReactNode;
  /** sc-3982: the assistant panel, a card beside the page's own on the right. */
  renderAside?: ((tell: Tell, covered: boolean) => ReactNode) | undefined;
  told?: string | Told | null;
  /** Fits a phone's window at 40rem and under (sc-57468): Events and Calendar. */
  fit?: boolean;
  /** At 40rem and under the page shows its sidebar behind its own Navigation button, so it takes no bar: the event's Menu held from outside (sc-95116, sc-171925). */
  ownNav?: boolean;
  children: (tell: Tell, show: (told: Told) => void) => ReactNode;
}) {
  const [told, setTold] = useState<Told | null>(() =>
    typeof first === 'string' ? { words: first } : first,
  );
  const tell = useCallback<Tell>((words) => setTold({ words }), []);
  const show = useCallback((next: Told) => setTold(next), []);
  const [stack, setStack] = useState<readonly string[]>([]);
  const push = useCallback(
    (id: string) => setStack((now) => [...now.filter((one) => one !== id), id]),
    [],
  );
  const pop = useCallback((id: string) => setStack((now) => now.filter((one) => one !== id)), []);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const layers = useMemo(() => ({ stack, push, pop, host }), [stack, push, pop, host]);
  const covered = stack.length > 0;
  const bar = usePhoneShell(fit || ownNav);

  return (
    <LayersContext value={layers}>
      <PhoneBarContext value={bar}>
        <div
          className={
            fit ? 'today desk ev dp-fit fits-phone' : bar ? 'today desk ev dp-bar' : 'today desk ev'
          }
        >
          <DeskSearch tell={tell}>
            {renderSide(tell, covered)}
            <main id="content" className="desk-main" inert={covered}>
              {children(tell, show)}
            </main>
            {renderAside?.(tell, covered)}
            <div ref={setHost} className="desk-layers" />
          </DeskSearch>
          {told?.action != null ? (
            <ActionToast key={told.words} told={told} onClose={() => setTold(null)} />
          ) : (
            told != null && (
              <Toast key={told.words} words={told.words} onClose={() => setTold(null)} />
            )
          )}
        </div>
      </PhoneBarContext>
    </LayersContext>
  );
}

const milestoneAt = (at: string, title: string): Milestone => ({
  at,
  title,
  note: null,
  owner: 'event',
  area: 'events',
  action: null,
});

/** A sample event as the product's list draws one: its place with its city, its start and end as its milestones unless its `dates` are given. */
export function shownSample(
  event: SampleEvent,
  now: Date,
  dates: readonly Milestone[] | null = null,
): Shown {
  return {
    ...shownEvent(
      {
        ...event,
        place: event.venue == null ? null : venueLine(event.venue),
        city: null,
        photo: event.photo ? 'standIn' : null,
        milestones: dates ?? [
          milestoneAt(event.startsAt, `${event.name} starts`),
          milestoneAt(event.endsAt, `${event.name} ends`),
        ],
      },
      eventPhase(event, now),
    ),
    mesh: event.mesh,
  };
}

/** The event's cover at a size, or its colour from meshFor while it has no photo. */
export function Thumb({ event, size }: { event: SampleEvent; size: 28 | 40 | 48 }) {
  return (
    <EventThumb event={{ mesh: event.mesh, photo: event.photo ? 'standIn' : null }} size={size} />
  );
}

/** sc-50996: a reader without events.manage reads the fact and who can act, under the product's own keys. */
const READER_LINES: Readonly<Record<string, string>> = {
  'events.nextChangeDates': EVENT_WORDS.endPassedReader,
  'events.nextResume': EVENT_WORDS.nextResumeReader,
};

function readerWords(language: string) {
  const local = i18next.cloneInstance({ lng: language });
  const t = local.t.bind(local) as unknown as (...args: unknown[]) => string;
  const read = (...args: unknown[]) =>
    (typeof args[0] === 'string' ? READER_LINES[args[0]] : undefined) ?? t(...args);

  local.t = read as unknown as TFunction;

  return local;
}

/** The product's cover card on a sample event, every step offered to the owner it is shown to and none to a reader (sc-50996). */
export function EventCard({
  event,
  now,
  level,
  milestone = null,
  reads = false,
  dates = null,
  to = `/demo/events/${event.id}`,
  onStep,
}: {
  event: SampleEvent;
  now: Date;
  level: 1 | 2;
  /** Its dates as the server serves them, where they are not the start and end (sc-93858). */
  dates?: readonly Milestone[] | null;
  /** On a list, where its name leads. */
  to?: string;
  /** Next up when it is a You milestone with an action, which becomes the card's one step (sc-30812). */
  milestone?: CardMilestone | null;
  reads?: boolean;
  onStep: (does: CardStepAction) => void;
}) {
  const { i18n } = useTranslation();
  const language = i18n.language;
  const words = useMemo(() => (reads ? readerWords(language) : null), [reads, language]);
  const shown = shownSample(event, now, dates);
  const held = stepless(shown.phase, shown.milestones, now, event.status === 'ended');
  const product = (
    <ProductCard
      event={shown}
      now={now}
      locale={dateLocale()}
      level={level}
      {...(level === 2 && { to })}
      nextUp={milestone == null ? null : <MilestoneStep milestone={milestone} />}
      takes={() => !reads}
      held={held}
      onStep={(step) => onStep(step.action)}
    />
  );
  const card = held ? (
    <div className="lod-held">
      <div className="lod-unseen">
        <ProductCard
          event={{ ...shown, phase: 'finished' }}
          now={now}
          locale={dateLocale()}
          level={level}
          takes={() => !reads}
          onStep={() => undefined}
        />
      </div>
      {product}
    </div>
  ) : (
    product
  );

  return words == null ? card : <I18nextProvider i18n={words}>{card}</I18nextProvider>;
}

function MilestoneStep({ milestone }: { milestone: CardMilestone }) {
  return (
    <>
      <ul className="kitchen-glass">
        <li className="desk-glass">
          <Glyph name="user" size={14} weight={2.4} />
          {KW.you}
        </li>
        {milestone.overdue && (
          <li className="desk-glass">
            <Glyph name="alert" size={14} weight={2.4} />
            {KW.overdue}
          </li>
        )}
      </ul>
      <p className="ev-card-next">{milestone.title}</p>
      <p className="desk-on-card">{milestone.line}</p>
      {milestone.link != null && (
        <Link className="desk-step" to={milestone.link}>
          {milestone.label}
          <Glyph name="arrow" size={16} weight={2.4} />
        </Link>
      )}
    </>
  );
}

export function PhaseTag({ shown }: { shown: DemoShown }) {
  return <Tag kind={tagKind(shown)} word={phaseWord(shown)} />;
}

/** The product's row on a sample event; where tabs are mixed every row says its phase. With `figures`, the event's guest line sits under the row's link, beside it and never inside it (sc-3786). */
export function EventRow({
  event,
  now,
  tab,
  figures = null,
}: {
  event: SampleEvent;
  now: Date;
  tab: Tab | 'all';
  figures?: ReactNode;
}) {
  const shown = shownSample(event, now);
  const to = `/demo/events/${event.id}`;
  const everyPhase = tab === 'all';

  if (figures == null)
    return (
      <ProductRow event={shown} now={now} locale={dateLocale()} to={to} everyPhase={everyPhase} />
    );

  return <FiguredRow shown={shown} now={now} to={to} everyPhase={everyPhase} figures={figures} />;
}

function FiguredRow({
  shown,
  now,
  to,
  everyPhase,
  figures,
}: {
  shown: Shown;
  now: Date;
  to: string;
  everyPhase: boolean;
  figures: ReactNode;
}) {
  const { t } = useTranslation();
  const tag = rowTag(shown, everyPhase, t);
  const soon = howSoon(shown, now, t);

  return (
    <li className="ev-figured">
      <Link className="desk-row ev-row" to={to}>
        <EventThumb event={shown} size={48} />
        <RowWords
          title={shown.name}
          tag={tag != null && <Tag kind={tag.kind} word={tag.word} />}
          lines={[rowLine(shown, now, dateLocale(), t)]}
        />
        {soon != null && <span className="ev-soon">{soon}</span>}
        <Chevron />
      </Link>
      {figures}
    </li>
  );
}

/** Something an AC adds that main has not built: its words in a dashed pill, naming its story. */
export function NotBuilt({ words }: { words: string }) {
  return <span className="ev-pill">{words}</span>;
}
