import {
  type FocusEvent,
  useEffect,
  useEffectEvent,
  useId,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';

import { Glyph, type GlyphName } from '../components/Glyph.tsx';
import { Ask, Dialog, type Tell, TextAction } from '../components/SettingsParts.tsx';
import { focusWhenFree } from '../layers.ts';
import { DemoBell } from './DemoBell.tsx';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { CLOCKS, type SampleEvent, sampleEvent } from './events.ts';
import { AddForm } from './GuestForms.tsx';
import { GroupChips, GroupsColumn } from './GuestGroups.tsx';
import { SearchRow } from './Guests.tsx';
import { GuestsCardView, SelectBar, SelectRows, SelectedSaid } from './GuestsParts.tsx';
import { useRemovedWords, type RemovedWords } from './useRemovedWords.ts';
import { type Removed, UNDO_SECONDS, nextCount } from './guestRemove.ts';
import {
  GGW,
  type GroupFilter,
  type GuestGroup,
  deleteGroup,
  groupCounts,
  groupLine,
  groupNameLength,
  groupProblem,
  makeGroup,
  renameGroup,
  settleGroup,
  sortedGroups,
} from './guestGroups.ts';
import {
  type Filter,
  type Guest,
  type GuestsCard,
  type Values,
  WALK_IN,
  addGuest,
  countsOf,
  guestsCardOf,
  invitesOn,
  replyByOf,
  todayOf,
  viewOf,
} from './guests.ts';
import { MW, companionsWith } from './guestsMark.ts';
import {
  ARRIVE_MS,
  type Action,
  type Arrival,
  EVERY_REPLY,
  type Line,
  MMW,
  type ManyStart,
  type ManyState,
  NEW_GROUP,
  type Sheet,
  type Target,
  arrive,
  manyStart,
  inviteOpenOf,
  inviteSelection,
  manyStateOf,
  moveMany,
  onlyCompanions,
  over,
  emptyRevealBy,
  listRevealBy,
  removeMany,
  removeQuestion,
  remindOpenOf,
  remindSelection,
  shownGuests,
  undoMany,
} from './guestsMany.ts';
import { eventSends, reminderOf } from './guestsRemind.ts';
import { barInvites, inviteesOf } from './guestsBarInvite.ts';
import { openInvitation } from './guestsInviteOpen.ts';
import { carriedTo, openReminder } from './guestsRemindOpen.ts';
import { GW, REPLY_WORDS, figure } from './guestsWords.ts';
import './guests.css';
import './guestGroups.css';
import './guestsMark.css';
import './guestsMany.css';

const LINE_GLYPH: Record<Line['kind'], GlyphName> = {
  moved: 'tick',
  removed: 'tick',
  undone: 'tick',
  nothingRemoved: 'info',
  nobody: 'info',
  failed: 'alert',
};

const LINE_TONE: Record<Line['kind'], 'done' | 'quiet' | 'held'> = {
  moved: 'done',
  removed: 'done',
  undone: 'done',
  nothingRemoved: 'quiet',
  nobody: 'quiet',
  failed: 'held',
};

const NONE: ReadonlySet<string> = new Set();
/** Where guestsMany.css docks the bar and the line at the screen's foot. */
const DOCKED = '(width <= 40rem)';
const REVEAL_GAP = 8;

/** sc-3776 on the web, from 1280 down to 320: a box on each guest, the bar with Add to group and Remove from the list, and the one line that says what happened. */
export function GuestsMany() {
  const [params] = useSearchParams();
  const raw = params.get('state');
  const opened = remindOpenOf(raw);
  const inviting = inviteOpenOf(raw);
  const state = manyStateOf(raw);

  if (opened != null) return <RemindOpened selection={remindSelection(opened)} params={params} />;
  if (inviting != null) return <InviteOpened {...inviteSelection(inviting)} params={params} />;

  return <ManyAt key={state} state={state} />;
}

/** A New message state: the bar's Send reminder pressed on a sample selection, then Messages. */
function RemindOpened({
  selection,
  params,
}: {
  selection: readonly string[];
  params: URLSearchParams;
}) {
  const [to] = useState(() => {
    const list = manyStart('none').list;
    const selected = new Set(selection);
    const reminder = reminderOf(list, selected);

    return carriedTo(
      openReminder(
        reminder.chosen,
        list.filter((one) => selected.has(one.id) && !reminder.chosen.includes(one)),
        reminder,
      ),
      params,
    );
  });

  return <Navigate to={to} replace />;
}

/** An invitation state: the bar's Send invitations pressed on a sample selection, then Messages (sc-166734). */
function InviteOpened({
  selection,
  step,
  params,
}: {
  selection: readonly string[];
  step: 'write' | 'check';
  params: URLSearchParams;
}) {
  const [to] = useState(() => {
    const list = [...manyStart('none').list, WALK_IN];

    return carriedTo(openInvitation(inviteesOf(list, new Set(selection)), step), params);
  });

  return <Navigate to={to} replace />;
}

function ManyAt({ state }: { state: ManyState }) {
  const [start] = useState(() => manyStart(state));
  const sample = sampleEvent(start.event);

  if (sample == null) return null;
  const event: SampleEvent = start.status == null ? sample : { ...sample, status: start.status };

  return (
    <EventsShell
      renderSide={(tell, covered) => (
        <EventSidebar event={event} area="guests" now={CLOCKS.rest} tell={tell} inert={covered} />
      )}
    >
      {(tell) => <ManyPage event={event} start={start} tell={tell} />}
    </EventsShell>
  );
}

function ManyPage({ event, start, tell }: { event: SampleEvent; start: ManyStart; tell: Tell }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const root = useRef<HTMLDivElement>(null);
  const pending = useRef<string | null>(null);
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const [list, setList] = useState<Guest[]>(start.list);
  const [groups, setGroups] = useState<GuestGroup[]>(start.groups);
  const [choice, setChoice] = useState<Filter>(start.choice);
  const [q, setQ] = useState(start.q);
  const [groupFilters, setGroupFilters] = useState<readonly GroupFilter[]>(start.groupFilters);
  const [menu, setMenu] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(start.selected));
  const [pretend, setPretend] = useState(start.pretend);
  const [cleared, setCleared] = useState(start.cleared);
  const [sheet, setSheet] = useState<Sheet | null>(start.sheet);
  const [asking, setAsking] = useState(start.asking);
  const [line, setLine] = useState<Line | null>(start.line);
  const [undo, setUndo] = useState<Removed[] | null>(start.undo);
  const [adding, setAdding] = useState(false);
  const [grouping, setGrouping] = useState(false);
  const [emptied, setEmptied] = useState(start.list.length === 0);
  const [arrived, setArrived] = useState(0);
  const manages = start.manages;
  const counts = countsOf(list);
  const { view, shown } = viewOf(
    list,
    choice === 'changed' ? 'all' : choice,
    q,
    EVERY_REPLY,
    replyByOf(event.id),
    manages,
    false,
    groupFilters,
  );
  const ids = shownGuests(view);
  const everyone = ids.length > 0 && ids.every((id) => selected.has(id));
  const companions = companionsWith(list, selected);
  const count = pretend ?? selected.size;
  const undoing = line?.kind === 'removed' && undo != null;
  const looking = choice !== 'all' || q.trim() !== '' || groupFilters.length > 0;
  const marks = invitesOn(event, CLOCKS.rest);
  const sends = eventSends(event, CLOCKS.rest);
  const empty = list.length === 0;
  /** sc-50772: once a removal empties the list, the line sits above the card until Undo or its 10 seconds end; a save there clears any filter so the saved guest shows. */
  const lineOnTop = empty || adding || grouping || emptied;
  const words = useRemovedWords();
  const card = guestsCardOf(event, list, 'live', CLOCKS.rest, manages);
  const revealed = useRef<Line | null>(null);

  /** sc-178168 (#182972, 17 Dec): at 320, once a removal from far down leaves only the reserved room in view, the window comes to rest as the product's reveal leaves it: No guests yet and Add guest both above the docked line when they fit, and when they cannot, as in a Draft, the whole of Add guest with the heading above the window; No guests match, or the last row, with its top at the window's top. #187784: a removed state opens at the page's foot, where that removal leaves the window, and reveals from there, so QA has the placement to compare without a step. #190254: it waits for the fonts, as Portuguese's Draft guidance wraps to a third line once Instrument Sans arrives. */
  useEffect(() => {
    if (line?.kind !== 'removed') {
      revealed.current = null;
      return;
    }
    if (revealed.current === line) return;
    revealed.current = line;
    const page = root.current;
    if (page == null || window.matchMedia?.(DOCKED).matches !== true) return;
    const dock = page.querySelector('.gm-said');
    if (dock == null) return;
    const reveal = (): void => {
      if (!dock.isConnected || revealed.current !== line) return;
      if (line === start.line) window.scrollTo(0, document.documentElement.scrollHeight);
      const dockTop = dock.getBoundingClientRect().top;
      if (empty) {
        const heading = page.querySelector('.gs-says');
        const action = page.querySelector('.ev-card-foot .desk-step');
        const card = heading?.closest('.gs-card');
        if (card == null || heading == null || action == null) return;
        window.scrollBy(
          0,
          emptyRevealBy(
            card.getBoundingClientRect().bottom,
            heading.getBoundingClientRect().top,
            action.getBoundingClientRect().bottom,
            dockTop,
            REVEAL_GAP,
          ),
        );
        return;
      }
      const shown = page.querySelectorAll('.gs-list :is(.gs-row, .gs-none)');
      const last = shown[shown.length - 1];
      if (last == null) return;
      const bounds = last.getBoundingClientRect();
      window.scrollBy(
        0,
        listRevealBy(bounds.top, bounds.bottom, dockTop, last.matches('.gs-none')),
      );
    };
    if (line === start.line) void (document.fonts?.ready ?? Promise.resolve()).then(reveal);
    else reveal();
  }, [empty, line, start.line]);

  function focus(...keys: string[]): void {
    pending.current = keys.join(' ');
    rerender();
  }

  useEffect(() => {
    const keys = pending.current;

    if (keys == null) return;
    pending.current = null;
    focusWhenFree(() => {
      for (const key of keys.split(' ')) {
        const found = root.current?.querySelector<HTMLElement>(`[data-focus="${key}"]`);

        if (found != null) return found;
      }

      return null;
    });
  });

  /** A tab, a search or a filter changes what is shown, so nothing hidden stays selected (PM #5003). */
  function changeList(change: () => void): void {
    change();
    setMenu(false);
    if (selected.size === 0) return;
    setSelected(NONE);
    setPretend(null);
    setCleared(true);
  }

  function select(next: ReadonlySet<string>): void {
    setSelected(next);
    setPretend(null);
    setCleared(false);
    if (!undoing) setLine(null);
  }

  function toggle(id: string): void {
    const next = new Set(selected);

    if (next.has(id)) next.delete(id);
    else next.add(id);
    select(next);
  }

  function done(next: Line): void {
    setLine(next);
    setSheet(null);
    setAsking(false);
    focus('line');
  }

  /** sc-187956: another session's check-in, as a live update brings it. Once it leaves nobody to remove, the question closes into sc-1454's Nothing removed with the selection kept, so Remove 0 is never asked. */
  const arrival = useEffectEvent((next: Arrival) => {
    const now = arrive(list, next);
    const asked = removeQuestion(now, selected, ids);

    setList(now);
    setArrived((count) => count + 1);
    if (asking && asked.goes === 0) done({ kind: 'nothingRemoved', stayed: asked.stays });
  });

  useEffect(() => {
    const next = start.arrivals[arrived];

    if (!asking || next == null) return;
    const timer = window.setTimeout(() => arrival(next), ARRIVE_MS);

    return () => window.clearTimeout(timer);
  }, [asking, arrived, start.arrivals]);

  function move(to: Target): void {
    let now = groups;
    let id: string;

    if ('id' in to) id = to.id;
    else {
      const made = makeGroup(groups, to.name);

      now = made.groups;
      id = made.group.id;
      setGroups(now);
    }
    const after = moveMany(list, selected, now, id, start.meanwhile);

    setList(after.list);
    setSelected(NONE);
    setUndo(null);
    done(after.line);
  }

  function remove(): void {
    const after = removeMany(list, selected, ids);

    setList(after.list);
    setSelected(after.removed.length > 0 ? NONE : selected);
    setUndo(after.removed.length > 0 ? after.removed : null);
    setEmptied(after.list.length === 0);
    done(after.line);
  }

  function act(action: Action): void {
    if (action.kind === 'move') move(action.to);
    else remove();
  }

  function pressAdd(): void {
    if (over(count)) return;
    setSheet({ pick: null, typed: '', tried: false });
  }

  /** sc-3981: the selected guests with no reply go to New message; with none of them, nothing opens and the line says why. */
  function pressRemind(): void {
    if (over(count)) return;
    const reminder = reminderOf(list, selected);

    if (reminder.chosen.length === 0) {
      done({ kind: 'nobody', replied: reminder.replied, notInvited: reminder.notInvited });
      return;
    }
    void navigate(
      carriedTo(
        openReminder(
          reminder.chosen,
          list.filter((one) => selected.has(one.id) && !reminder.chosen.includes(one)),
          reminder,
        ),
        params,
      ),
    );
  }

  /** sc-166734: New message with the invitation, Who gets it holding exactly the selected guests but walk-ins; the selection stays until it is sent or closed. */
  function pressInvite(): void {
    if (over(count)) return;
    void navigate(carriedTo(openInvitation(inviteesOf(list, selected)), params));
  }

  function pressRemove(): void {
    if (over(count)) return;
    const asked = removeQuestion(list, selected, ids);

    if (asked.goes === 0) {
      done({ kind: 'nothingRemoved', stayed: asked.stays });
      return;
    }
    setAsking(true);
  }

  function undone(): void {
    if (undo == null) return;
    setList(undoMany(list, undo));
    setUndo(null);
    setEmptied(false);
    done({ kind: 'undone', guests: undo.length });
  }

  /** sc-181699: Nothing removed goes without touching the selection, and the bar is back as it was before the press. */
  function backToSelection(): void {
    setLine(null);
    focus('all');
  }

  function gone(): void {
    setUndo(null);
    setLine(null);
    setEmptied(false);
  }

  function clearFilters(): void {
    changeList(() => {
      setQ('');
      setChoice('all');
      setGroupFilters([]);
    });
    focus('find');
  }

  function onAlso(): void {
    if (card.also === 'changeDates')
      void navigate(`/demo/events/${event.id}`, { state: { open: 'dates' } });
    else tell('Make live has its own design.');
  }

  function startAdd(): void {
    setGrouping(false);
    setAdding(true);
    focus('name');
  }

  function openGroups(): void {
    setAdding(false);
    setGrouping(true);
    focus('form-heading');
  }

  function added(values: Values): void {
    let saved = values;

    if (values.group !== undefined) {
      const settled = settleGroup(groups, values.group);

      if (settled.groups.length !== groups.length) setGroups(settled.groups);
      saved = { ...values, group: settled.id == null ? null : { id: settled.id } };
    }
    setList((was) => addGuest(was, saved, todayOf(CLOCKS.rest)));
    if (!emptied) return;
    setQ('');
    setChoice('all');
    setGroupFilters([]);
  }

  const asked = asking ? removeQuestion(list, selected, ids) : null;
  const said = (
    <Said
      words={words}
      line={line}
      undo={undoing ? undo : null}
      onUndo={undone}
      onGone={gone}
      onRetry={act}
      onBack={backToSelection}
    />
  );
  const bar = manages && selected.size > 0 && (line == null || line.kind === 'undone');

  return (
    <div ref={root} className="desk-page ev-page gs gb">
      <div className="ev-wide gs-page">
        <div className="ev-crumb-row">
          <nav className="ev-crumb" aria-label={GW.crumb}>
            <ol>
              <li className="ev-crumb-part">
                <Link to="/demo/events">{GW.events}</Link>
              </li>
              <li className="ev-crumb-part">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <Link className="ev-crumb-name" to={`/demo/events/${event.id}`}>
                  {event.name}
                </Link>
              </li>
              <li className="ev-crumb-part" aria-current="page">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <span className="ev-crumb-name">{GW.title}</span>
              </li>
            </ol>
          </nav>
          <DemoBell tell={tell} />
        </div>
        <header className="gs-top">
          <h1 className="gs-title" tabIndex={-1} data-focus="title">
            {GW.title}
          </h1>
          <button
            type="button"
            className="gs-pill is-secondary"
            aria-pressed={grouping}
            data-focus="groups"
            onClick={openGroups}
          >
            {GGW.groups}
          </button>
        </header>
        {lineOnTop && <div className="gm-dock">{said}</div>}
        <GuestsCardView
          card={empty ? emptyCard(card, words) : card}
          mesh={event.mesh}
          step={card.step === 'add' ? words.addGuest : null}
          also={empty ? alsoOf(card.also, words) : null}
          onStep={startAdd}
          onAlso={onAlso}
        />
        <div className={adding || grouping ? 'gs-cols' : undefined}>
          <section className="gs-list gm-list" aria-label={GW.title}>
            {!empty && (
              <>
                <SearchRow
                  q={q}
                  choice={choice}
                  counts={counts}
                  changed={0}
                  menu={menu}
                  onQ={(next) => changeList(() => setQ(next))}
                  onChoice={(next) => changeList(() => setChoice(next))}
                  onMenu={setMenu}
                />
                <GroupChips
                  groups={groups}
                  list={list}
                  filter={groupFilters}
                  onFilter={(next) => changeList(() => setGroupFilters(next))}
                />
                {looking && (
                  <div className="gs-shown">
                    <p>{GW.shown(shown, counts.all)}</p>
                    <TextAction label={GW.clear} onClick={clearFilters} />
                  </div>
                )}
                <div role="status" className="gb-cleared">
                  {cleared && (
                    <div className="gm-line is-quiet">
                      <Glyph name="info" size={18} weight={2.4} />
                      <p>
                        <span>{MMW.cleared}</span>
                        <span className="gb-why">{MMW.clearedWhy}</span>
                      </p>
                    </div>
                  )}
                </div>
                <SelectedSaid count={bar ? count : null} companions={companions} />
                {!manages && <p className="desk-note gb-note">{MMW.viewOnly}</p>}
                {manages && ids.length > 0 && (
                  <label className="gs-tick gm-all">
                    <input
                      type="checkbox"
                      className="gs-box"
                      checked={everyone}
                      data-focus="all"
                      ref={(box) => {
                        if (box != null)
                          box.indeterminate = !everyone && ids.some((id) => selected.has(id));
                      }}
                      onChange={() => select(everyone ? NONE : new Set(ids))}
                    />
                    {MW.selectAll(ids.length)}
                  </label>
                )}
                {manages && onlyCompanions(view) && (
                  <p className="desk-note gb-note">{MMW.heldNote}</p>
                )}
                <div className="gm-dock gb-dock">
                  {!lineOnTop && said}
                  {bar && (
                    <SelectBar
                      count={count}
                      companions={companions}
                      pretend={pretend}
                      onMark={marks ? () => tell(MMW.markTheirOwn) : null}
                      onInvite={
                        barInvites({ messages: start.messages, invites: marks }, list, selected)
                          ? pressInvite
                          : null
                      }
                      onRemind={start.messages && sends ? pressRemind : null}
                      onAdd={pressAdd}
                      onAssign={start.seats ? () => tell(MMW.assignTheirOwn) : null}
                      onRemove={pressRemove}
                      onClear={() => {
                        select(NONE);
                        focus('all');
                      }}
                    />
                  )}
                </div>
                {shown === 0 ? (
                  <div className="gs-none" lang={words.lang}>
                    <h2>{words.noMatch}</h2>
                    <p className="desk-line">{words.noMatchLine}</p>
                    <TextAction label={words.clear} onClick={clearFilters} />
                  </div>
                ) : view.kind === 'groups' ? (
                  view.groups.map((group) => (
                    <section
                      key={group.reply}
                      className="gs-group"
                      aria-label={REPLY_WORDS[group.reply]}
                    >
                      <h2 className="gs-group-head">
                        {REPLY_WORDS[group.reply]}
                        <span className="gs-group-count"> · {figure(group.count)}</span>
                      </h2>
                      <SelectRows
                        rows={group.rows}
                        event={event.id}
                        groups={groups}
                        manages={manages}
                        selected={selected}
                        onToggle={toggle}
                      />
                    </section>
                  ))
                ) : (
                  <SelectRows
                    rows={view.rows}
                    event={event.id}
                    groups={groups}
                    manages={manages}
                    selected={selected}
                    onToggle={toggle}
                  />
                )}
              </>
            )}
          </section>
          {adding && (
            <section className="gs-column" aria-label={GW.addGuest}>
              <AddForm
                list={list}
                groups={groups}
                start={{}}
                focus={focus}
                onDone={() => {
                  setAdding(false);
                  focus(line != null ? 'line' : 'title');
                }}
                onAdd={added}
              />
            </section>
          )}
          {grouping && (
            <section className="gs-column" aria-label={GGW.groups}>
              <GroupsColumn
                groups={groups}
                list={list}
                manages={manages}
                start={{}}
                focus={focus}
                onMake={(name) => setGroups((was) => makeGroup(was, name).groups)}
                onRename={(id, name) => setGroups((was) => renameGroup(was, id, name))}
                onDelete={(id) => {
                  const after = deleteGroup(groups, list, id);

                  setGroups(after.groups);
                  setList(after.list);
                  setGroupFilters((was) => was.filter((one) => one !== id));
                }}
                onDone={() => {
                  setGrouping(false);
                  focus('groups');
                }}
              />
            </section>
          )}
        </div>
      </div>
      {sheet != null && (
        <GroupSheet
          count={selected.size}
          list={list}
          groups={groups}
          start={sheet}
          onCancel={() => {
            setSheet(null);
            focus('add');
          }}
          onMove={move}
        />
      )}
      {asked != null && asked.goes > 0 && (
        <RemoveMany
          asked={asked}
          onKeep={() => {
            setAsking(false);
            focus('remove');
          }}
          onRemove={remove}
        />
      )}
    </div>
  );
}

/** Where the line is announced and docked. The focus lands here after an action and the arrow keys scroll it, so the focus or the pointer anywhere in it pauses the Undo. */
function Said({
  words,
  line,
  ...rest
}: {
  words: RemovedWords;
  line: Line | null;
  undo: readonly Removed[] | null;
  onUndo: () => void;
  onGone: () => void;
  onRetry: (action: Action) => void;
  onBack: () => void;
}) {
  const focused = useRef(false);
  const pointed = useRef(false);

  function blurred(event: FocusEvent<HTMLDivElement>): void {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    focused.current = false;
  }

  return (
    <div
      className="gm-said gb-said"
      lang={words.lang}
      data-focus="line"
      tabIndex={-1}
      role="status"
      onPointerEnter={() => {
        pointed.current = true;
      }}
      onPointerLeave={() => {
        pointed.current = false;
      }}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={blurred}
    >
      {line != null && (
        <ResultLine
          words={words}
          line={line}
          held={() => focused.current || pointed.current}
          {...rest}
        />
      )}
    </div>
  );
}

/** The line that takes the bar's place: a shape and a word, never colour alone. After a remove it holds Undo for 10 seconds, paused while `held` says the focus or the pointer is on it. */
function ResultLine({
  words,
  line,
  held,
  undo,
  onUndo,
  onGone,
  onRetry,
  onBack,
}: {
  words: RemovedWords;
  line: Line;
  held: () => boolean;
  undo: readonly Removed[] | null;
  onUndo: () => void;
  onGone: () => void;
  onRetry: (action: Action) => void;
  onBack: () => void;
}) {
  const [left, setLeft] = useState(UNDO_SECONDS);
  const end = useRef(onGone);
  const holding = useRef(held);
  const open = undo != null;

  useEffect(() => {
    end.current = onGone;
    holding.current = held;
  }, [onGone, held]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(
      () => setLeft((was) => nextCount(was, holding.current())),
      1000,
    );

    return () => window.clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (open && left === 0) end.current();
  }, [open, left]);

  return (
    <div className={`gm-line is-${LINE_TONE[line.kind]}`}>
      <Glyph name={LINE_GLYPH[line.kind]} size={18} weight={2.4} />
      <p lang={words.lineLang(line)}>
        {words.line(line).map((said) => (
          <span key={said}>{said}</span>
        ))}
        {open && <span className="visually-hidden">{words.undoOpen}</span>}
      </p>
      {open && (
        <>
          <span className="gb-count" aria-hidden="true">
            {words.secondsLeft(left)}
          </span>
          <button type="button" className="gs-pill is-secondary" data-focus="undo" onClick={onUndo}>
            {words.undo}
          </button>
        </>
      )}
      {line.kind === 'failed' && (
        <TextAction label={MW.tryAgain} onClick={() => onRetry(line.action)} />
      )}
      {line.kind === 'nothingRemoved' && (
        <TextAction label={words.backToSelection} onClick={onBack} />
      )}
    </div>
  );
}

/** Add to group: the event's groups with how many people each holds, then New group, whose name is checked before anything is sent (sc-3775). */
function GroupSheet({
  count,
  list,
  groups,
  start,
  onCancel,
  onMove,
}: {
  count: number;
  list: readonly Guest[];
  groups: readonly GuestGroup[];
  start: Sheet;
  onCancel: () => void;
  onMove: (to: Target) => void;
}) {
  const name = useId();
  const [pick, setPick] = useState(start.pick);
  const [typed, setTyped] = useState(start.typed);
  const [tried, setTried] = useState(start.tried);
  const first = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const people = new Map(
    groupCounts(list, groups).rows.map((row) => [row.group?.id ?? '', row.people]),
  );
  const fresh = pick === NEW_GROUP;
  const problem = fresh ? groupProblem(groups, typed) : null;
  const wrong = tried
    ? pick == null
      ? MMW.chooseOne
      : problem == null
        ? null
        : groupLine(groups, typed, problem)
    : null;

  function confirm(): void {
    if (pick == null) {
      setTried(true);
      first.current?.focus();
      return;
    }
    if (pick !== NEW_GROUP) {
      onMove({ id: pick });
      return;
    }
    if (problem != null) {
      setTried(true);
      field.current?.focus();
      return;
    }
    onMove({ name: typed.trim() });
  }

  return (
    <Dialog
      title={MMW.groupTitle(count)}
      verb={MW.addToGroup}
      first={start.pick === NEW_GROUP ? field : first}
      onDismiss={onCancel}
      onConfirm={confirm}
    >
      <p className="desk-line gb-sheet-line">{MMW.groupLine}</p>
      <fieldset
        className="gs-fieldset"
        aria-describedby={wrong != null && pick == null ? `${name}-error` : undefined}
      >
        <legend className="gs-inset-title">{MMW.groupList}</legend>
        <div className="gs-ways gb-groups">
          {sortedGroups(groups).map((group, index) => (
            <label key={group.id} className={tried && pick == null ? 'gs-way is-wrong' : 'gs-way'}>
              <input
                ref={index === 0 ? first : undefined}
                type="radio"
                className="desk-radio"
                name={name}
                checked={pick === group.id}
                onChange={() => setPick(group.id)}
              />
              <span className="gb-group">
                {group.name}
                <span className="gb-people">{MMW.people(people.get(group.id) ?? 0)}</span>
              </span>
            </label>
          ))}
          <label className={tried && pick == null ? 'gs-way is-wrong' : 'gs-way'}>
            <input
              ref={groups.length === 0 ? first : undefined}
              type="radio"
              className="desk-radio"
              name={name}
              checked={fresh}
              onChange={() => setPick(NEW_GROUP)}
            />
            {MMW.newGroup}
          </label>
        </div>
      </fieldset>
      {fresh && (
        <div className="desk-field gg-name gb-new">
          <label htmlFor={`${name}-new`} className="desk-label gs-label">
            {MMW.groupName}
          </label>
          <div className={wrong == null ? 'desk-box' : 'desk-box is-wrong'}>
            <input
              ref={field}
              id={`${name}-new`}
              type="text"
              value={typed}
              autoComplete="off"
              spellCheck={false}
              placeholder={GGW.placeholder}
              aria-invalid={wrong != null}
              aria-describedby={[`${name}-count`, wrong == null ? null : `${name}-error`]
                .filter(Boolean)
                .join(' ')}
              onChange={(change) => setTyped(change.target.value)}
            />
          </div>
          <p id={`${name}-count`} className="desk-help">
            {GGW.ofMost(groupNameLength(typed))}
          </p>
        </div>
      )}
      {wrong != null && (
        <p id={`${name}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {wrong}
        </p>
      )}
    </Dialog>
  );
}

/** Remove {n} guests and their {m} companions? Who has replied, who goes with them, and by name who has arrived and stays; Keep on the list first. */
function RemoveMany({
  asked,
  onKeep,
  onRemove,
}: {
  asked: ReturnType<typeof removeQuestion>;
  onKeep: () => void;
  onRemove: () => void;
}) {
  const id = useId();

  return (
    <Ask
      title={MMW.removeTitle(asked.goes, asked.companions)}
      keep={MMW.keep}
      go={MMW.go(asked.goes)}
      red={false}
      describedBy={`${id}-goes`}
      onKeep={onKeep}
      onGo={onRemove}
    >
      <ul id={`${id}-goes`} className="gb-goes">
        {asked.replied > 0 && <li>{MMW.replied(asked.replied)}</li>}
        {asked.companions > 0 && <li>{MMW.companionsGo(asked.companions)}</li>}
        {asked.stays.map((one) => (
          <li key={one.name}>{MMW.stays(one)}</li>
        ))}
        <li>{MMW.nothingSent}</li>
      </ul>
    </Ask>
  );
}

/** An emptied event's card in the words `?locale=` asks for: a Draft keeps why nobody can be invited yet (sc-178168, 17 Dec). */
function emptyCard(card: GuestsCard, words: RemovedWords): GuestsCard {
  return {
    ...card,
    tags: card.tags.map((tag) => (tag.kind === 'draft' ? { ...tag, word: words.draft } : tag)),
    says: words.noGuests,
    line: card.line === GW.draftLine ? words.draftLine : card.line,
  };
}

function alsoOf(also: GuestsCard['also'], words: RemovedWords): string | null {
  return also === 'makeLive' ? words.makeLive : also === 'changeDates' ? words.changeDates : null;
}
