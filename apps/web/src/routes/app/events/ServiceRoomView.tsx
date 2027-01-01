import {
  type FloorGuest,
  type FloorRead,
  type FloorTable,
  type Freshness,
  type GuestRequestRead,
  type PlateStage,
  type RequestAction,
  type RoomAlertRead,
  type RoomWord,
  type RoomSection,
  type RoomSort,
  type RoomSortKey,
  type ServicePhase,
  type ServicePlateRead,
  type ServiceView,
  alertButton,
  alertTeamPlace,
  openingServiceView,
  DECLINE_REASON_MAX,
  ariaSort,
  closedRequestsAt,
  formatTimeOfDay,
  hasOpenRequest,
  listFormat,
  minutesOpen,
  openRequestsAt,
  openingView,
  panelRequests,
  planOrder,
  planStep,
  planStop,
  pressSort,
  requestActions,
  roomAlerts,
  roomSections,
  roomWord,
  runOutReads,
  runOutTargets,
  sortedRows,
  typedWithin,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph, type GlyphName } from '../../../components/Glyph.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { stillHeld } from '../../../layers.ts';
import { type RequestClosing, type RequestTaken, useFloor } from '../../public/useFloor.ts';
import { sectionName } from '../../../sectionName.ts';
import { SKELETON_AFTER_MS, useShownAfter } from '../../../shownAfter.ts';
import { FlagLine } from './FlagLine.tsx';
import { ChooseButton, HowItsGoing } from './HowItsGoing.tsx';
import { alertWords } from './howItsGoingRead.ts';
import { SectionQueues } from './SectionQueue.tsx';
import { TeamView } from './TeamView.tsx';
import { RunOutPanel } from './RunOutPanel.tsx';
import type { RunOutTarget } from './runOutChoice.ts';
import { servingTableName } from './servingTableName.ts';
import { showPanel } from './showPanel.ts';
import './room.css';

const VIEW_KEY = 'soirely.serviceRoom.view';

const REREAD_MS = 30_000;

type Shape = 'clock' | 'ban' | 'ring' | 'dot' | 'hatched' | 'dashed' | 'grey' | 'filled';

const SHAPE_OF_WORD: Record<RoomWord, Shape> = {
  behind: 'clock',
  waitingForChoice: 'ban',
  toServe: 'ring',
  onATray: 'dot',
  waitingOnTheKitchen: 'hatched',
  notHereYet: 'dashed',
  notFiredYet: 'grey',
  served: 'filled',
};

const SHAPE_OF_STAGE: Record<PlateStage, Shape> = {
  toServe: 'ring',
  dishing: 'dot',
  checked: 'dot',
  onItsWay: 'dot',
  served: 'filled',
};

const ALERT_GLYPH: Record<RoomAlertRead['kind'], GlyphName> = {
  request: 'bubble',
  behind: 'behind',
  allergy: 'sentBack',
  nobody: 'userX',
  heldUp: 'hourglass',
  leftBehind: 'flag',
  stationNobody: 'userX',
  paused: 'pause',
  runOut: 'slash',
};

type CardLine =
  'offline' | 'notTaken' | 'takeClosed' | 'failed' | 'notClosed' | 'closeFailed' | 'stage' | 'flag';

function closedFirstKey(line: CardLine | undefined) {
  if (line === 'notClosed') return 'service.floor.requests.notClosed';

  return line === 'takeClosed' ? 'service.floor.requests.notTakenClosed' : null;
}

interface LateNotice {
  id: string;
  pressed: Element | null;
}

/** False while the re-read has yet to bring the notice. Focus the person has moved since pressing stays theirs. */
function settledLate({ id, pressed }: LateNotice): boolean {
  const notice = document.getElementById(`sr-notice-${id}`);
  if (notice == null) return false;
  if (stillHeld(pressed)) notice.focus();

  return true;
}

const NIGHT_MS = 16 * 60 * 60 * 1000;

/** The view last chosen on this device, kept for the night (sc-34107). */
function storedView(): string | null {
  try {
    const [view, at] = (localStorage.getItem(VIEW_KEY) ?? '').split('@');
    if (view == null || view === '') return null;

    return at == null || Date.now() - Number(at) < NIGHT_MS ? view : null;
  } catch {
    return null;
  }
}

function storeView(view: ServiceView): void {
  try {
    localStorage.setItem(VIEW_KEY, `${view}@${Date.now()}`);
  } catch {
    // The choice is a convenience; without storage the page opens on Plan.
  }
}

const tileId = (key: string) => `sr-t-${key.replace(/[^\w-]/gu, '-')}`;

const tableName = servingTableName;

function peopleOf(people: readonly { name: string }[]): string {
  return listFormat(dateLocale(), { type: 'unit', style: 'short' }).format(
    people.map((one) => one.name),
  );
}

function wordSaid(t: TFunction, table: FloorTable): string {
  const word = t(`service.floor.word.${roomWord(table)}`, { count: table.wait ?? 0 });

  return table.earlierCourse == null
    ? word
    : t('service.floor.earlier', { course: table.earlierCourse, word });
}

/** The Key's Behind line: the minute a tile turns Behind, as the API counts it. */
function behindMeans(t: TFunction, behindAfter: number | undefined): string {
  return behindAfter == null
    ? t('service.room.behind')
    : t('service.room.key.behindMeans', { count: behindAfter });
}

/** The whole sentence a screen reader reads for a tile or a row, each part its own catalogue entry. */
function tableSaid(t: TFunction, table: FloorTable, request: boolean): string {
  const parts = [
    tableName(t, table),
    ...(table.earlierCourse == null ? [] : [table.earlierCourse]),
    ...(roomWord(table) === 'behind'
      ? [t('service.room.behind'), t('service.room.said.minutes', { count: table.wait ?? 0 })]
      : [t(`service.floor.word.${roomWord(table)}`)]),
    ...(request ? [t('service.room.said.request')] : []),
    t('service.floor.covers', { count: table.covers }),
    ...(table.flagged.length > 0
      ? [t('service.floor.flaggedSaid', { count: table.flagged.length })]
      : []),
  ];

  return listFormat(dateLocale(), { type: 'unit', style: 'short' }).format(parts);
}

function itemsOf(t: TFunction, plate: ServicePlateRead): string {
  return plate.items.map((one) => one.name ?? t('service.floor.chefsChoice')).join(', ');
}

function heldItem(t: TFunction, item: { name: string | null } | undefined, key: string): string {
  return item == null ? key : (item.name ?? t('service.floor.chefsChoice'));
}

function Mark({ shape }: { shape: Shape }) {
  if (shape === 'clock') return <Glyph name="behind" size={14} weight={2.2} />;
  if (shape === 'ban') return <Glyph name="slash" size={14} weight={2.2} />;

  return <span className="sr-shape" data-shape={shape} aria-hidden="true" />;
}

/** How long the longest behind table has waited, for the room List gives State; undefined with none behind. */
function longestBehind(tables: readonly FloorTable[]): 'minutes' | 'hundreds' | undefined {
  const waits = tables.filter((one) => roomWord(one) === 'behind').map((one) => one.wait ?? 0);
  if (waits.length === 0) return undefined;

  return Math.max(...waits) < 100 ? 'minutes' : 'hundreds';
}

function StateLine({ table }: { table: FloorTable }) {
  const { t } = useTranslation();

  return (
    <span className="sr-state" data-word={roomWord(table)}>
      <Mark shape={SHAPE_OF_WORD[roomWord(table)]} />
      <span>{wordSaid(t, table)}</span>
    </span>
  );
}

function Extras({ table, request }: { table: FloorTable; request: boolean }) {
  const { t } = useTranslation();
  const flagged = table.flagged.length;

  return (
    <>
      {request && (
        <span className="sr-extra">
          <Glyph name="bubble" size={14} />
          {t('service.room.request')}
        </span>
      )}
      {flagged > 0 && (
        <span className="sr-extra sr-flagged">
          <Glyph name="flag" size={14} />
          <span aria-hidden="true">{t('service.floor.flagged', { count: flagged })}</span>
          <span className="visually-hidden">
            {t('service.floor.flaggedSaid', { count: flagged })}
          </span>
        </span>
      )}
    </>
  );
}

/** Service's whole room (sc-4026): the section cards, Plan or List, and Alerts or the open table's panel. */
export function ServiceRoomView({
  eventId,
  phase,
  onFreshness,
}: {
  eventId: string;
  phase: ServicePhase;
  /** Service's strip turns with the floor's reads, which go on while heartbeats say nothing of the API (sc-34107). */
  onFreshness?: ((freshness: Freshness) => void) | undefined;
}) {
  const { t } = useTranslation();
  const floor = useFloor(eventId);
  const { retry, freshness } = floor;

  useEffect(() => onFreshness?.(freshness), [freshness, onFreshness]);

  useEffect(() => {
    const timer = setInterval(retry, REREAD_MS);

    return () => clearInterval(timer);
  }, [retry]);

  if (floor.seen.kind === 'loading') return <Loading />;
  if (floor.seen.kind !== 'shown')
    return (
      <p className="mn-failed" role="alert">
        <Glyph name="alert" size={17} weight={2.2} />
        {t('service.floor.loadFailed')}
      </p>
    );

  return <Room eventId={eventId} read={floor.seen.floor} floor={floor} phase={phase} />;
}

type Floor = ReturnType<typeof useFloor>;

function Views({
  view,
  manage,
  onChoose,
}: {
  view: ServiceView;
  manage: boolean;
  onChoose: (view: ServiceView) => void;
}) {
  const { t } = useTranslation();
  const views: readonly ServiceView[] = manage
    ? ['going', 'plan', 'list', 'team']
    : ['plan', 'list'];

  return (
    <div className="rk-views" role="group" aria-label={t('service.room.show')}>
      {views.map((one) => (
        <button
          key={one}
          type="button"
          className="rk-view"
          aria-pressed={view === one}
          onClick={() => onChoose(one)}
        >
          {t(`service.room.view.${one}`)}
        </button>
      ))}
    </div>
  );
}

/** The room's shape while its first read is out, as the demo's loading state draws it: Plan and List, the floor, and Alerts beside it. */
function Loading() {
  const { t } = useTranslation();
  const shown = useShownAfter(SKELETON_AFTER_MS);
  const [view, setView] = useState<ServiceView>(() => openingView(storedView(), true));

  return (
    <div className="sr-page">
      <Views
        view={view}
        manage={false}
        onChoose={(next) => {
          setView(next);
          storeView(next);
        }}
      />
      <div className="sr-fit">
        <div className="sr-room" aria-busy="true" aria-label={t('service.room.loading')}>
          {shown && (
            <>
              <div className="sr-floor">
                <div className="sr-skeleton sr-skeleton-row" />
                <div className="sr-skeleton sr-skeleton-plan" />
              </div>
              <div className="sr-skeleton sr-skeleton-side" />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Room({
  eventId,
  read,
  floor,
  phase,
}: {
  eventId: string;
  read: FloorRead;
  floor: Floor;
  phase: ServicePhase;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const sections = roomSections(read, locale);
  const tables = sections.flatMap((section) => section.tables);
  const hasPlan = tables.length > 0;
  const [view, setView] = useState<ServiceView>(() =>
    openingServiceView(storedView(), hasPlan, read.manage),
  );
  const [giveFirst, setGiveFirst] = useState<string | null>(null);
  const [queueChosen, setQueueChosen] = useState<string | null>(null);
  const [queueShown, setQueueShown] = useState<string | null>(null);
  const [teamOn, setTeamOn] = useState<{ place: string; at: number } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [top, setTop] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [sort, setSort] = useState<RoomSort>({ key: 'table', reversed: false });
  const [lines, setLines] = useState<Record<string, CardLine>>({});
  const [offline, setOffline] = useState(false);
  const [say, setSay] = useState('');
  const [runOut, setRunOut] = useState<{ target: RunOutTarget; opener: string } | null>(null);
  const runOutCache = useMemo(
    () => runOutReads(({ courseId, item }) => api.runOutChoices(eventId, courseId, item)),
    [eventId],
  );
  const [changed, setChanged] = useState(0);
  const focusTo = useRef('');
  const lateNotice = useRef<LateNotice | null>(null);
  const heard = useRef<Set<string> | null>(null);
  const started = phase !== 'notStarted';
  const alerts = read.manage && started ? roomAlerts(read) : [];
  const openTable = tables.find((one) => one.key === open) ?? null;
  const online = floor.freshness.state !== 'noConnection';
  useEffect(() => {
    runOutCache.warm(runOutTargets(started ? read : null), online);
  }, [runOutCache, read, online, started]);

  useEffect(() => {
    if (focusTo.current === '') {
      if (lateNotice.current != null && settledLate(lateNotice.current)) lateNotice.current = null;
      return;
    }
    lateNotice.current = null;
    const first = focusTo.current
      .split(' | ')
      .map((selector) => document.querySelector<HTMLElement>(selector))
      .find((node) => node != null);
    first?.focus();
    if (first?.id === 'sr-panel-title') showPanel(first);
    focusTo.current = '';
  });

  const alertIds = alerts.map((one) => one.id).join(' ');
  useEffect(() => {
    const ids = alertIds === '' ? [] : alertIds.split(' ');
    const before = heard.current;
    heard.current = new Set(ids);
    if (before == null) return;
    const fresh = alerts.find((one) => !before.has(one.id));
    if (fresh != null) setSay(alertWords(t, fresh, (key) => key).title);
    // Only a change in which alerts are listed is announced.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertIds]);

  function openRunOut(target: RunOutTarget, opener: string): void {
    setRunOut({ target, opener });
  }

  /** Focus goes back to what opened the panel, else the item's kitchen line, else a heading that stays. */
  function closeRunOut(): void {
    if (runOut == null) return;
    const line = runOut.opener.replace(/^\[data-run-out-choose=/u, '[data-run-out-line=');
    setRunOut(null);
    focusTo.current = [runOut.opener, line, '#hg-kitchen-heading', '#sr-alerts-heading'].join(
      ' | ',
    );
  }

  function choose(next: ServiceView): void {
    setView(next);
    storeView(next);
  }

  function team(place: string): void {
    setTeamOn({ place, at: Date.now() });
    choose('team');
  }

  function openPanel(key: string, request: string | null = null): void {
    setOpen(key);
    setLast(key);
    setTop(request);
    focusTo.current = '#sr-panel-title';
  }

  function closePanel(): void {
    const key = open;
    setOpen(null);
    setTop(null);
    if (key != null) focusTo.current = `#${tileId(key)}`;
  }

  function refusedOffline(): void {
    setOffline(true);
    setSay(t('service.room.offline'));
  }

  function lineFor(id: string, line: CardLine | null, pressed: Element | null = null): void {
    setOffline(false);
    setLines((was) => {
      const next = { ...was };
      if (line == null) delete next[id];
      else next[id] = line;

      return next;
    });
    if (line === 'notTaken' || line === 'takeClosed' || line === 'notClosed')
      lateNotice.current = { id, pressed };
    else if (line != null && line !== 'offline') focusTo.current = `#sr-notice-${id}`;
  }

  async function take(request: GuestRequestRead): Promise<void> {
    const pressed = document.activeElement;
    const answer: RequestTaken = await floor.takeRequest(request.id);
    if (answer === 'offline') refusedOffline();
    else lineFor(request.id, answer === 'taken' ? null : answer, pressed);
    if (answer === 'taken') setSay(t('service.room.said.taken', { words: request.words }));
  }

  function closed(
    request: GuestRequestRead,
    answer: RequestClosing,
    said: string,
    pressed: Element | null,
  ): void {
    if (answer === 'offline') refusedOffline();
    else if (answer === 'closed') {
      lineFor(request.id, null);
      setSay(t(said, { words: request.words }));
    } else if (answer === 'refused' || answer === 'failed') lineFor(request.id, 'closeFailed');
    else if (answer !== 'blank') lineFor(request.id, answer, pressed);
  }

  async function finish(request: GuestRequestRead): Promise<void> {
    const pressed = document.activeElement;
    closed(request, await floor.finishRequest(request.id), 'service.room.said.done', pressed);
  }

  async function decline(request: GuestRequestRead, reason: string): Promise<RequestClosing> {
    const pressed = document.activeElement;
    const answer = await floor.declineRequest(request.id, reason);
    closed(request, answer, 'service.room.said.declined', pressed);

    return answer;
  }

  return (
    <div className="sr-page">
      {offline && !online && (
        <div className="rk-refused" role="status">
          <Glyph name="wifiOff" size={18} />
          <span>{t('service.room.offline')}</span>
        </div>
      )}
      <Views view={view} manage={read.manage} onChoose={choose} />
      {view === 'team' && read.manage ? (
        <TeamView eventId={eventId} online={online} opens={teamOn} />
      ) : view === 'going' ? (
        <>
          <HowItsGoing
            eventId={eventId}
            online={online}
            started={started}
            onTeam={read.manage ? team : undefined}
            giveFirst={giveFirst}
            onGiveOpened={() => setGiveFirst(null)}
            onChoose={openRunOut}
            changed={changed}
            onUnanswered={floor.retry}
            onGoToTable={(alert) => {
              choose(hasPlan ? 'plan' : 'list');
              openPanel(alert.table, alert.kind === 'request' ? alert.request : null);
            }}
            queue={
              read.manage && phase !== 'ended'
                ? {
                    selected: queueShown,
                    onSelect: setQueueChosen,
                    renderPanel: (withList) => (
                      <SectionQueues
                        eventId={eventId}
                        online={online}
                        selected={queueChosen}
                        onSelect={setQueueChosen}
                        onShown={setQueueShown}
                        withList={withList}
                      />
                    ),
                  }
                : undefined
            }
          />
        </>
      ) : (
        <div className="sr-fit">
          <div className="sr-room">
            <div className="sr-floor">
              {hasPlan && <Sections sections={sections} />}
              {view === 'plan' ? (
                hasPlan ? (
                  <Plan
                    read={read}
                    sections={sections}
                    open={open}
                    last={last}
                    onFocus={setLast}
                    onOpen={(key) => openPanel(key)}
                    onMove={(key) => {
                      setLast(key);
                      focusTo.current = `#${tileId(key)}`;
                    }}
                    onEscape={closePanel}
                  />
                ) : (
                  <section className="rk-card sr-no-plan" aria-labelledby="sr-no-plan">
                    <h2 id="sr-no-plan" className="rk-card-title">
                      {t('service.room.noPlan')}
                    </h2>
                    <button className="button" type="button" onClick={() => choose('list')}>
                      {t('service.room.showList')}
                    </button>
                  </section>
                )
              ) : hasPlan ? (
                <List
                  read={read}
                  tables={sortedRows(tables, sort, locale)}
                  sort={sort}
                  open={open}
                  onSort={(key) => setSort(pressSort(sort, key))}
                  onOpen={(key) => openPanel(key)}
                  onEscape={closePanel}
                />
              ) : (
                <section className="rk-card sr-no-plan" aria-labelledby="sr-no-plan">
                  <h2 id="sr-no-plan" className="rk-card-title">
                    {t('service.room.noPlan')}
                  </h2>
                  <p className="rk-meta">{t('service.room.noPlanLine')}</p>
                </section>
              )}
            </div>
            {openTable != null ? (
              <Panel
                read={read}
                table={openTable}
                top={top}
                freshness={floor.freshness}
                lines={lines}
                onClose={closePanel}
                onTake={(request) => void take(request)}
                onDone={(request) => void finish(request)}
                onDecline={decline}
                onOffline={refusedOffline}
              />
            ) : (
              read.manage && (
                <Alerts
                  alerts={alerts}
                  tables={tables}
                  onGo={(alert) =>
                    openPanel(alert.table, alert.kind === 'request' ? alert.request : null)
                  }
                  onGive={(alert) => {
                    setGiveFirst(alert.id);
                    choose('going');
                  }}
                  onTeam={team}
                  onChoose={openRunOut}
                />
              )
            )}
          </div>
        </div>
      )}
      {runOut != null && read.manage && (
        <RunOutPanel
          key={`${runOut.target.course}:${runOut.target.item}`}
          eventId={eventId}
          target={runOut.target}
          reads={runOutCache}
          online={online}
          freshness={floor.freshness}
          onClose={closeRunOut}
          onChanged={() => {
            setChanged((n) => n + 1);
            floor.retry();
          }}
          onAvailable={(said) => {
            setRunOut(null);
            setSay(said);
            focusTo.current = '#hg-kitchen-heading | #sr-alerts-heading';
          }}
        />
      )}
      <div className="visually-hidden" aria-live="polite">
        {say}
      </div>
    </div>
  );
}

function Sections({ sections }: { sections: readonly RoomSection[] }) {
  const { t } = useTranslation();

  return (
    <ul className="sr-sections" aria-label={t('service.room.sections')}>
      {sections.map((section) => {
        const nobody = section.people.length === 0;
        const name = sectionName(t, section);

        return (
          <li key={section.id} className="rk-card sr-section">
            <span className="rk-tile" data-nobody={nobody || undefined} aria-hidden="true">
              {nobody ? <Glyph name="userX" size={20} /> : name.slice(-1)}
            </span>
            <div className="sr-section-words">
              <strong>
                {nobody
                  ? t('service.room.sectionNobody', { section: name })
                  : t('service.room.sectionLine', {
                      section: name,
                      people: peopleOf(section.people),
                    })}
              </strong>
              <span className="rk-meta">
                {t('service.room.tables', { count: section.tables.length })}
              </span>
              {section.behind && (
                <span className="rk-chip">
                  <Glyph name="behind" size={12} />
                  {t('service.room.behind')}
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Plan({
  read,
  sections,
  open,
  last,
  onFocus,
  onOpen,
  onMove,
  onEscape,
}: {
  read: FloorRead;
  sections: readonly RoomSection[];
  open: string | null;
  last: string | null;
  onFocus: (key: string) => void;
  onOpen: (key: string) => void;
  onMove: (key: string) => void;
  onEscape: () => void;
}) {
  const { t } = useTranslation();
  const order = planOrder(sections);
  const stop = planStop(order, open, last);

  return (
    <section className="rk-card sr-plan" aria-labelledby="sr-plan-heading">
      <h2 id="sr-plan-heading" className="visually-hidden">
        {t('service.room.view.plan')}
      </h2>
      <div className="sr-zones">
        {sections.map((section) => (
          <div key={section.id} className="sr-zone">
            <span className="rk-label">{sectionName(t, section)}</span>
            <ul className="sr-tiles">
              {section.tables.map((table) => {
                const request = hasOpenRequest(read, table.key);

                return (
                  <li key={table.key}>
                    <button
                      id={tileId(table.key)}
                      type="button"
                      className="sr-tile"
                      data-word={roomWord(table)}
                      aria-label={tableSaid(t, table, request)}
                      aria-expanded={open === table.key}
                      tabIndex={stop === table.key ? 0 : -1}
                      onFocus={() => onFocus(table.key)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && open != null) {
                          event.preventDefault();
                          onEscape();
                          return;
                        }
                        const to = planStep(order, table.key, event.key);
                        if (to == null) return;
                        event.preventDefault();
                        onMove(to);
                      }}
                      onClick={() => onOpen(table.key)}
                    >
                      <span className="sr-tile-head">
                        <strong>{tableName(t, table)}</strong>
                        <span className="rk-meta">{table.covers}</span>
                      </span>
                      <StateLine table={table} />
                      <Extras table={table} request={request} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <Key
        behindAfter={read.room?.behindAfter}
        choice={sections.some((section) =>
          section.tables.some((table) => roomWord(table) === 'waitingForChoice'),
        )}
      />
    </section>
  );
}

function Key({ behindAfter, choice }: { behindAfter: number | undefined; choice: boolean }) {
  const { t } = useTranslation();
  const words: RoomWord[] = [
    'behind',
    ...(choice ? ['waitingForChoice' as const] : []),
    'toServe',
    'onATray',
    'waitingOnTheKitchen',
    'notHereYet',
    'notFiredYet',
    'served',
  ];

  return (
    <div className="sr-key">
      <h3 className="rk-label">{t('service.room.key.title')}</h3>
      <ul className="sr-key-list">
        {words.map((word) => (
          <li key={word} className="sr-state" data-word={word}>
            <Mark shape={SHAPE_OF_WORD[word]} />
            <span>
              {word === 'behind' ? behindMeans(t, behindAfter) : t(`service.floor.word.${word}`)}
            </span>
          </li>
        ))}
        <li className="sr-extra">
          <Glyph name="bubble" size={14} />
          {t('service.room.key.request')}
        </li>
        <li className="sr-extra sr-flagged">
          <Glyph name="flag" size={14} />
          {t('service.room.key.flaggedMeans')}
        </li>
      </ul>
    </div>
  );
}

/** A column's name beside its value in List's blocks; a screen reader has it from the table. */
function Label({ column }: { column: 'section' | 'covers' | 'state' | 'wait' | 'onIt' }) {
  const { t } = useTranslation();

  return (
    <span className="sr-label" aria-hidden="true">
      {t(`service.room.column.${column}`)}
    </span>
  );
}

/* eslint-disable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role -- a browser may drop a table's own roles once CSS stacks its rows, and the values would lose their headings (WCAG 2.2 §1.3.1). */
function List({
  read,
  tables,
  sort,
  open,
  onSort,
  onOpen,
  onEscape,
}: {
  read: FloorRead;
  tables: readonly FloorTable[];
  sort: RoomSort;
  open: string | null;
  onSort: (key: RoomSortKey) => void;
  onOpen: (key: string) => void;
  onEscape: () => void;
}) {
  const { t } = useTranslation();
  const head = (key: RoomSortKey) => {
    const said = ariaSort(sort, key);

    return (
      <th scope="col" role="columnheader" aria-sort={said}>
        <button type="button" className="sr-sort" onClick={() => onSort(key)}>
          {t(`service.room.column.${key}`)}
          <span aria-hidden="true">
            {said === 'none' ? '' : said === 'ascending' ? ' ↑' : ' ↓'}
          </span>
        </button>
      </th>
    );
  };

  return (
    <section className="rk-card sr-list" aria-labelledby="sr-list-heading">
      <h2 id="sr-list-heading" className="visually-hidden">
        {t('service.room.view.list')}
      </h2>
      <table className="sr-table" role="table" data-behind={longestBehind(tables)}>
        <thead role="rowgroup">
          <tr role="row">
            {head('table')}
            {head('section')}
            <th scope="col" role="columnheader">
              {t('service.room.column.covers')}
            </th>
            <th scope="col" role="columnheader">
              {t('service.room.column.state')}
            </th>
            {head('wait')}
            <th scope="col" role="columnheader">
              {t('service.room.column.onIt')}
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {tables.map((table) => {
            const request = hasOpenRequest(read, table.key);

            return (
              <tr key={table.key} role="row" data-open={open === table.key || undefined}>
                <td role="cell">
                  <button
                    id={tileId(table.key)}
                    type="button"
                    className="sr-row-button"
                    aria-label={tableSaid(t, table, request)}
                    aria-expanded={open === table.key}
                    onKeyDown={(event) => {
                      if (event.key !== 'Escape' || open == null) return;
                      event.preventDefault();
                      onEscape();
                    }}
                    onClick={() => onOpen(table.key)}
                  >
                    {tableName(t, table)}
                  </button>
                </td>
                <td role="cell">
                  <Label column="section" />
                  <span>{sectionName(t, table.section)}</span>
                </td>
                <td className="sr-number" role="cell">
                  <Label column="covers" />
                  <span>{table.covers}</span>
                </td>
                <td role="cell">
                  <Label column="state" />
                  <div className="sr-cell">
                    <StateLine table={table} />
                    <Extras table={table} request={request} />
                  </div>
                </td>
                <td className="sr-number" role="cell">
                  <Label column="wait" />
                  <span>
                    {table.wait == null
                      ? t('service.room.nothingWaiting')
                      : t('service.room.minutes', { count: table.wait })}
                  </span>
                </td>
                <td role="cell">
                  <Label column="onIt" />
                  <span>
                    {table.people.length === 0 ? t('service.room.nobody') : peopleOf(table.people)}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/* eslint-enable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role */

function Alerts({
  alerts,
  tables,
  onGo,
  onGive,
  onTeam,
  onChoose,
}: {
  alerts: readonly RoomAlertRead[];
  tables: readonly FloorTable[];
  onGo: (alert: RoomAlertRead & { table: string }) => void;
  onGive: (alert: RoomAlertRead) => void;
  onTeam: (place: string) => void;
  onChoose: (target: RunOutTarget, opener: string) => void;
}) {
  const { t } = useTranslation();
  const nameOf = (key: string) => {
    const table = tables.find((one) => one.key === key);

    return table == null ? '' : tableName(t, table);
  };

  return (
    <section className="rk-card sr-side" aria-labelledby="sr-alerts-heading">
      <h2 id="sr-alerts-heading" className="rk-card-title" tabIndex={-1}>
        {t('service.room.alerts.title')}
      </h2>
      {alerts.length === 0 ? (
        <p className="rk-meta">{t('service.room.alerts.none')}</p>
      ) : (
        <ul className="rk-rows">
          {alerts.map((alert) => (
            <li key={alert.id} className="rk-alert sr-alert">
              <span className="rk-alert-icon" data-kind={alert.kind} aria-hidden="true">
                <Glyph name={ALERT_GLYPH[alert.kind]} size={18} />
              </span>
              <div className="rk-alert-words">
                <strong>{alertWords(t, alert, nameOf).title}</strong>
                <span className="rk-meta">{alertWords(t, alert, nameOf).line}</span>
                {(alert.kind === 'allergy' || alert.kind === 'leftBehind') && (
                  <FlagLine guest={alert.guest} />
                )}
                {alert.kind === 'runOut' ? (
                  <ChooseButton className="sr-go" alert={alert} onChoose={onChoose} />
                ) : alert.kind === 'paused' ? (
                  <button
                    className="button button-primary sr-go"
                    type="button"
                    onClick={() => onGive(alert)}
                  >
                    {t('service.room.alerts.giveTo')}
                  </button>
                ) : alertButton(alert, true) === 'team' && alertTeamPlace(alert, '') != null ? (
                  <button
                    className="button sr-go"
                    type="button"
                    onClick={() => onTeam(alertTeamPlace(alert, '') ?? '')}
                  >
                    {t('service.team.title')}
                  </button>
                ) : (
                  alertButton(alert) === 'goToTable' &&
                  'table' in alert && (
                    <button className="button sr-go" type="button" onClick={() => onGo(alert)}>
                      {t('service.room.alerts.go')}
                    </button>
                  )
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function seatStage(t: TFunction, guest: FloorGuest): { shape: Shape | null; said: string } {
  const order = guest.order;
  if (order == null) {
    const why = guest.noOrder ?? 'notFiredYet';

    return {
      shape: why === 'notHereYet' ? 'dashed' : why === 'notFiredYet' ? 'grey' : null,
      said:
        why === 'notFiredYet' ? t('service.floor.word.notFiredYet') : t(`service.noOrder.${why}`),
    };
  }
  if (order.held) return { shape: 'hatched', said: t('service.held') };

  return { shape: SHAPE_OF_STAGE[order.stage], said: t(`service.stage.${order.stage}`) };
}

function Panel({
  read,
  table,
  top,
  freshness,
  lines,
  onClose,
  onTake,
  onDone,
  onDecline,
  onOffline,
}: {
  read: FloorRead;
  table: FloorTable;
  top: string | null;
  freshness: Freshness;
  lines: Readonly<Record<string, CardLine>>;
  onClose: () => void;
  onTake: (request: GuestRequestRead) => void;
  onDone: (request: GuestRequestRead) => void;
  onDecline: (request: GuestRequestRead, reason: string) => Promise<RequestClosing>;
  onOffline: () => void;
}) {
  const { t } = useTranslation();
  const section = sectionName(t, table.section);
  const open = panelRequests(openRequestsAt(read, table.key), top).filter(
    (one) => one.closed == null,
  );
  const closed = closedRequestsAt(read, table.key);
  const aside = useRef<HTMLElement>(null);
  const course = read.courses.find((one) => one.course.id === table.courseId);
  const courseName = (id: string) =>
    read.courses.find((one) => one.course.id === id)?.course.name ?? '';

  useEffect(() => {
    const box = aside.current;
    const press = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    box?.addEventListener('keydown', press);

    return () => box?.removeEventListener('keydown', press);
  }, [onClose]);

  const onItLine =
    table.people.length === 0
      ? t('service.floor.onItNobody', { section })
      : t('service.floor.onIt', { section, people: peopleOf(table.people) });
  const [onItWord = ''] = onItLine.split(' · ', 1);

  const owedLine = (plate: ServicePlateRead) => {
    const last = plate.sentBack.at(-1);

    return [
      ...(plate.courseId === table.courseId ? [] : [courseName(plate.courseId)]),
      t(`service.owed.${plate.owedReason ?? 'toFollow'}`),
      ...(plate.owedReason === 'sentBack' && last != null
        ? [t(`service.sentBack.${last.reason}`)]
        : []),
      itemsOf(t, plate),
    ].join(' · ');
  };

  return (
    <aside ref={aside} className="rk-card sr-side sr-panel" aria-labelledby="sr-panel-title">
      <div className="sr-panel-head">
        <div className="sr-panel-words">
          <h2 id="sr-panel-title" className="rk-card-title" tabIndex={-1}>
            {tableName(t, table)}
          </h2>
          <StateLine table={table} />
          <span className="rk-meta">
            {t('service.floor.header', {
              covers: t('service.floor.covers', { count: table.covers }),
              section,
            })}
          </span>
        </div>
        <button className="button" type="button" onClick={onClose}>
          {t('service.room.close')}
        </button>
      </div>

      {table.flagged.length > 0 && (
        <section className="sr-part" aria-labelledby="sr-flagged">
          <h3 id="sr-flagged" className="rk-sub">
            {t('service.floor.flaggedGuests')}
          </h3>
          <ul className="rk-rows">
            {table.flagged.map((guest) => (
              <li key={guest.id} className="sr-seat-row">
                <strong>{guest.name ?? t('service.floor.seat', { seat: guest.seat })}</strong>
                <FlagLine guest={guest} />
                {guest.order != null && (
                  <span className="rk-meta">
                    {itemsOf(t, guest.order)} · {seatStage(t, guest).said}
                  </span>
                )}
                {guest.owed.map((plate) => (
                  <span key={plate.id} className="rk-meta">
                    {owedLine(plate)}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="sr-part" aria-labelledby="sr-requests">
        <h3 id="sr-requests" className="rk-sub">
          {t('service.room.requests', { count: open.length })}
        </h3>
        {!read.manage && <p className="rk-meta">{t('service.room.noManage')}</p>}
        {open.length === 0 ? (
          <p className="rk-meta">{t('service.room.noRequests')}</p>
        ) : (
          <ul className="sr-requests">
            {open.map((request) => (
              <RequestCard
                key={request.id}
                read={read}
                request={request}
                freshness={freshness}
                line={lines[request.id]}
                onTake={onTake}
                onDone={onDone}
                onDecline={onDecline}
                onOffline={onOffline}
              />
            ))}
          </ul>
        )}
      </section>

      {table.trays.length > 0 && (
        <section className="sr-part" aria-labelledby="sr-trays">
          <h3 id="sr-trays" className="rk-sub">
            {t('service.floor.trays')}
          </h3>
          <ul className="rk-rows">
            {table.trays.map((tray) => (
              <li key={tray.id} className="sr-tray">
                <span>
                  {t('service.floor.tray', {
                    waiter: tray.waiter ?? t('service.unnamed'),
                    plates: t('service.floor.plates', { count: tray.plates }),
                    stage: tray.stage == null ? '' : t(`service.stage.${tray.stage}`),
                  })}
                </span>
                {tray.paused && (
                  <span className="rk-chip rk-paused">
                    <Glyph name="pause" size={12} />
                    {t('service.floor.trayPaused')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="sr-part" aria-labelledby="sr-seats">
        <h3 id="sr-seats" className="rk-sub">
          {t('service.floor.seats')}
        </h3>
        <SeatRing guests={table.guests} />
        <ul className="rk-rows">
          {table.guests.map((guest) => {
            const stage = seatStage(t, guest);
            const held = guest.order?.held === true ? guest.order : null;
            const readyIn = held?.holding
              .map((key) => course?.items.find((one) => one.key === key)?.readyIn)
              .find((n) => n != null);

            return (
              <li key={guest.id} className="sr-seat-row">
                <div className="sr-seat-head">
                  <strong>
                    {guest.name == null
                      ? t('service.floor.seat', { seat: guest.seat })
                      : t('service.room.seatNamed', { seat: guest.seat, name: guest.name })}
                  </strong>
                  <span className="sr-state">
                    {stage.shape != null && <Mark shape={stage.shape} />}
                    <span>{stage.said}</span>
                  </span>
                </div>
                <FlagLine guest={guest} />
                {guest.order != null && <span className="rk-meta">{itemsOf(t, guest.order)}</span>}
                {held != null && (
                  <span className="rk-meta">
                    {[
                      held.holding
                        .map((key) =>
                          heldItem(
                            t,
                            course?.items.find((one) => one.key === key),
                            key,
                          ),
                        )
                        .join(', '),
                      ...(readyIn == null ? [] : [t('service.readyIn', { minutes: readyIn })]),
                      ...(held.choice == null ? [] : [t(`service.choice.${held.choice}`)]),
                    ].join(' · ')}
                  </span>
                )}
                {guest.owed.map((plate) => (
                  <span key={plate.id} className="sr-owed">
                    {owedLine(plate)}
                  </span>
                ))}
              </li>
            );
          })}
        </ul>
      </section>

      {closed.length > 0 && (
        <section className="sr-part" aria-labelledby="sr-closed">
          <h3 id="sr-closed" className="rk-sub">
            {t('service.floor.requests.closedTitle')}
          </h3>
          <ul className="sr-requests">
            {closed.map((request) => {
              const closedFirst = closedFirstKey(lines[request.id]);

              return (
                <li key={request.id} className="sr-request" data-closed>
                  {closedFirst != null && request.closed != null && (
                    <p
                      className="sr-notice"
                      id={`sr-notice-${request.id}`}
                      tabIndex={-1}
                      role="status"
                    >
                      <Glyph name="warn" size={16} />
                      <span>
                        {t(closedFirst, {
                          name: request.closed.by?.name ?? t('service.unnamed'),
                          time: formatTimeOfDay(request.closed.at, dateLocale()),
                        })}
                      </span>
                    </p>
                  )}
                  <strong>{kindLine(t, request)}</strong>
                  <span>{request.words}</span>
                  {request.closed != null && (
                    <span className="rk-meta">
                      {t('service.floor.requests.closedLine', {
                        outcome: t(`service.floor.requests.outcomes.${request.closed.outcome}`),
                        name: request.closed.by?.name ?? t('service.unnamed'),
                        time: formatTimeOfDay(request.closed.at, dateLocale()),
                      })}
                    </span>
                  )}
                  {request.closed?.reason != null && (
                    <span className="rk-meta">
                      {t('service.room.why', { reason: request.closed.reason })}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="sr-on-it">
        <strong>{onItWord}</strong>
        {onItLine.slice(onItWord.length)}
      </p>
    </aside>
  );
}

function kindLine(t: TFunction, request: GuestRequestRead): string {
  const kind = t(`service.floor.requests.kinds.${request.kind}`);

  return request.seat == null
    ? kind
    : t('service.floor.requests.seatOf', { kind, seat: request.seat });
}

function ownerSaid(
  t: TFunction,
  request: GuestRequestRead,
  read: FloorRead,
  freshness: Freshness,
): string {
  const asOf = freshness.state === 'noConnection' && freshness.asOf != null ? freshness.asOf : null;
  const minutes = minutesOpen(request.openedAt, asOf ?? new Date());
  const line =
    request.kind === 'moment'
      ? read.floorLead == null
        ? t('service.floor.requests.withManagers', { minutes })
        : t('service.floor.requests.lead', { lead: read.floorLead, minutes })
      : request.takenBy == null
        ? t('service.floor.requests.nobody', { minutes })
        : request.takenBy.you
          ? t('service.floor.requests.you', { minutes })
          : t('service.floor.requests.other', { name: request.takenBy.name, minutes });

  return asOf == null
    ? line
    : t('service.floor.requests.asOf', { line, time: formatTimeOfDay(asOf, dateLocale()) });
}

function cardNotice(t: TFunction, request: GuestRequestRead, line: CardLine | undefined) {
  if (line === 'notTaken' && request.takenBy != null && request.takenAt != null)
    return t('service.floor.requests.notTaken', {
      name: request.takenBy.name,
      time: formatTimeOfDay(request.takenAt, dateLocale()),
    });
  if (line === 'failed') return t('service.floor.requests.takeFailed');
  if (line === 'closeFailed') return t('service.floor.requests.closeFailed');
  if (line === 'stage' && request.plate != null)
    return t('service.floor.requests.plate.stageRefused', {
      seat: request.seat ?? '',
      course: request.plate.course.name,
    });
  if (line === 'flag' && request.plate != null)
    return t('service.floor.requests.plate.flagRefused', {
      seat: request.seat ?? '',
      dish: request.plate.next.name,
    });

  return null;
}

function RequestCard({
  read,
  request,
  freshness,
  line,
  onTake,
  onDone,
  onDecline,
  onOffline,
}: {
  read: FloorRead;
  request: GuestRequestRead;
  freshness: Freshness;
  line: CardLine | undefined;
  onTake: (request: GuestRequestRead) => void;
  onDone: (request: GuestRequestRead) => void;
  onDecline: (request: GuestRequestRead, reason: string) => Promise<RequestClosing>;
  onOffline: () => void;
}) {
  const { t } = useTranslation();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [wrong, setWrong] = useState(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const shown = line ?? request.plate?.blocked ?? undefined;
  const actions: RequestAction[] = read.manage
    ? requestActions(request, shown === 'stage' || shown === 'flag' ? shown : null)
    : [];
  const notice = cardNotice(t, request, shown);
  const reasonId = `sr-reason-${request.id}`;

  useEffect(() => {
    if (declining) reasonRef.current?.focus();
  }, [declining]);

  function press(action: RequestAction): void {
    if (action === 'take') onTake(request);
    else if (action === 'done') onDone(request);
    else if (freshness.state === 'noConnection') onOffline();
    else {
      setDeclining(true);
      setReason('');
      setWrong(false);
    }
  }

  async function send(): Promise<void> {
    const answer = await onDecline(request, reason);
    if (answer === 'blank') {
      setWrong(true);
      reasonRef.current?.focus();
      return;
    }
    if (answer !== 'offline' && answer !== 'failed') setDeclining(false);
  }

  return (
    <li className="sr-request">
      <strong>{kindLine(t, request)}</strong>
      <span>{request.words}</span>
      {request.plate != null && (
        <span className="rk-meta">
          {t('service.room.plateNow', {
            now: request.plate.now?.name ?? t('service.floor.requests.plate.nothingChosen'),
            next: request.plate.next.name,
          })}
        </span>
      )}
      <span className="rk-meta">{ownerSaid(t, request, read, freshness)}</span>
      {notice != null && (
        <p className="sr-notice" id={`sr-notice-${request.id}`} tabIndex={-1} role="status">
          <Glyph name="warn" size={16} />
          <span>{notice}</span>
        </p>
      )}
      {declining ? (
        <form
          className="sr-decline"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <div className="field">
            <label htmlFor={reasonId}>{t('service.floor.requests.reason')}</label>
            <textarea
              id={reasonId}
              ref={reasonRef}
              className={wrong ? 'input sr-reason input-wrong' : 'input sr-reason'}
              value={reason}
              aria-invalid={wrong || undefined}
              aria-describedby={wrong ? `${reasonId}-error` : undefined}
              onChange={(event) => {
                const next = typedWithin(reason, event.target.value, DECLINE_REASON_MAX);
                setReason(next);
                if (next.trim() !== '') setWrong(false);
              }}
            />
            {wrong && (
              <p id={`${reasonId}-error`} className="field-error">
                <Glyph name="warn" size={16} />
                <span>{t('service.room.sayWhy')}</span>
              </p>
            )}
          </div>
          <div className="sr-buttons">
            <button className="button button-primary" type="submit">
              {t('service.floor.requests.declineSend')}
            </button>
            <button className="button" type="button" onClick={() => setDeclining(false)}>
              {t('service.floor.requests.keep')}
            </button>
          </div>
        </form>
      ) : (
        actions.length > 0 && (
          <div className="sr-buttons">
            {actions.map((action, at) => (
              <button
                key={action}
                className={at === 0 && action !== 'decline' ? 'button button-primary' : 'button'}
                type="button"
                onClick={() => press(action)}
              >
                {t(`service.floor.requests.${action}`)}
              </button>
            ))}
          </div>
        )
      )}
    </li>
  );
}

function SeatRing({ guests }: { guests: readonly FloorGuest[] }) {
  const { t } = useTranslation();
  const c = 110;

  return (
    <svg className="sr-ring" viewBox="0 0 220 220" width={220} height={220} aria-hidden="true">
      <defs>
        <pattern
          id="sr-hatch"
          width="4"
          height="4"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="4" height="4" className="sr-hatch-ground" />
          <path d="M0 0v4" className="sr-hatch-line" />
        </pattern>
      </defs>
      <circle cx={c} cy={c} r={52} className="sr-ring-table" />
      {guests.map((guest, at) => {
        const angle = (at / guests.length) * Math.PI * 2 - Math.PI / 2;
        const x = c + Math.cos(angle) * 86;
        const y = c + Math.sin(angle) * 86;
        const shape = seatStage(t, guest).shape ?? 'none';

        return (
          <g key={guest.id}>
            <circle cx={x} cy={y} r={17} className="sr-ring-seat" data-shape={shape} />
            <text x={x} y={y + 4.5} textAnchor="middle" className="sr-ring-n" data-shape={shape}>
              {guest.seat}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
