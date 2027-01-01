import type { SeatingPlan } from '@soirely/api-client';
import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Glyph } from '../../../components/Glyph.tsx';
import { TextAction } from '../../../components/SettingsParts.tsx';
import { keepFocusIn } from '../../../dialogFocus.ts';
import { sectionOf, usableSeats } from './seatingDraw.ts';
import {
  type TrayFilter,
  type WaitingParty,
  chairStateOf,
  groupOf,
  initialsOf,
  partyTitle,
  peopleIn,
  peopleInParties,
  seatingName,
  shownParties,
  takenAt,
  waitingParties,
} from './seatingGuests.ts';
import { type FloorItem, itemName } from './seatingItems.ts';
import { TRAY_SAID } from './autoSeat.ts';
import { type AutoSeatActs, ProposalTray } from './AutoSeat.tsx';
import { BackHead, Line, ShapeTile } from './SeatingParts.tsx';
import { NotesButton, TraySwitch, useBrokenAt, useNotes } from './SeatingNotes.tsx';
import { AccessRequests } from './SeatingRequests.tsx';
import { rowLine } from './SeatingRows.tsx';
import { StateMark, chairStateWord, tableLine } from './SeatingTables.tsx';

/** The Seat tab's Without a seat: the switch, the count, search, a chip per group and a row per party (sc-4013). */
export function SeatTray({
  plan,
  filter,
  onFilter,
  picked,
  onPick,
  readOnly,
  chips = true,
  leaveOut,
  proposalTray,
}: {
  plan: SeatingPlan;
  filter: TrayFilter;
  onFilter: (filter: TrayFilter) => void;
  picked: string | null;
  onPick: (id: string | null) => void;
  readOnly: boolean;
  chips?: boolean;
  leaveOut?: ReadonlySet<string> | undefined;
  proposalTray?: AutoSeatActs | undefined;
}) {
  const { t } = useTranslation();
  const notes = useNotes();
  const switchId = useId();
  const headId = useId();
  const parties = waitingParties(plan.guests);
  const listed = parties.filter((party) => filter.unsure || party.lead.reply === 'coming');
  const unsure = parties
    .filter((party) => party.lead.reply !== 'coming')
    .reduce((sum, party) => sum + peopleIn(party), 0);
  const groupRank = (party: WaitingParty) => groupOf(party) ?? '';
  const matching = shownParties(parties, filter);
  const count = peopleInParties(matching);
  const seatedIds = new Set(
    plan.guests.filter((guest) => guest.seat != null).map((guest) => guest.id),
  );
  const followsSeatedLead = ({ lead }: WaitingParty) =>
    lead.fullName == null && lead.leadId != null && seatedIds.has(lead.leadId);
  const shown = matching
    .filter((party) => leaveOut?.has(party.lead.id) !== true)
    .sort(
      (a, b) =>
        Number(followsSeatedLead(b)) - Number(followsSeatedLead(a)) ||
        (groupRank(a) === ''
          ? 1
          : groupRank(b) === ''
            ? -1
            : groupRank(a).localeCompare(groupRank(b))) ||
        seatingName(t, a.lead).localeCompare(seatingName(t, b.lead)),
    );
  const inProposal = matching.length - shown.length;
  const searching = filter.search.trim() !== '' || filter.groups.length > 0;
  const nobodySeated = plan.guests.every((guest) => guest.seat == null);
  const groups = [...new Set(listed.map(groupRank))]
    .map((group) => ({
      group,
      n: peopleInParties(listed.filter((party) => groupRank(party) === group)),
    }))
    .sort((a, b) => (a.group === '' ? 1 : b.group === '' ? -1 : a.group.localeCompare(b.group)));

  const title = (party: WaitingParty) => partyTitle(t, party);

  return (
    <div className="st-stack is-tray">
      {chips && <TraySwitch without={count} />}
      <div className="st-switch-row">
        <span id={switchId}>{t('seating.showUnsure')}</span>
        <button
          type="button"
          role="switch"
          className="st-switch"
          aria-checked={filter.unsure}
          aria-labelledby={switchId}
          onClick={() => onFilter({ ...filter, unsure: !filter.unsure })}
        >
          <span className="st-switch-track" aria-hidden="true">
            <span className="st-switch-knob" />
          </span>
        </button>
      </div>
      {notes != null && chips ? (
        <h2 id={headId} className="visually-hidden">
          {t('seating.withoutSeat')}
        </h2>
      ) : (
        <div className="st-tray-head">
          <h2 id={headId}>{t('seating.withoutSeat')}</h2>
          <span className="st-tray-count">{t('seating.trayCount', { n: count })}</span>
        </div>
      )}
      {filter.unsure && unsure > 0 && (
        <p className="st-line is-strong">{t('seating.moreUnsure', { count: unsure })}</p>
      )}
      {listed.length === 0 && !searching ? (
        <p className="st-line" id={TRAY_SAID}>
          {nobodySeated ? t('seating.nobodyComing') : t('seating.everyoneSeated')}
        </p>
      ) : (
        <>
          <div className="st-search">
            <Glyph name="search" size={16} weight={2.2} />
            <input
              type="search"
              aria-label={t('seating.searchByName')}
              placeholder={t('seating.searchByName')}
              value={filter.search}
              onChange={(event) => onFilter({ ...filter, search: event.target.value })}
            />
          </div>
          {chips && groups.length > 1 && (
            <div className="st-chips">
              {groups.map(({ group, n }) => (
                <button
                  key={group}
                  type="button"
                  role="checkbox"
                  aria-checked={filter.groups.includes(group)}
                  className={filter.groups.includes(group) ? 'st-chip is-on' : 'st-chip'}
                  onClick={() =>
                    onFilter({
                      ...filter,
                      groups: filter.groups.includes(group)
                        ? filter.groups.filter((one) => one !== group)
                        : [...filter.groups, group],
                    })
                  }
                >
                  {t('seating.groupCount', {
                    group: group === '' ? t('seating.noGroup') : group,
                    n,
                  })}
                </button>
              ))}
            </div>
          )}
          {proposalTray != null && (
            <ProposalTray
              plan={plan}
              matching={new Set(matching.map((party) => party.lead.id))}
              acts={proposalTray}
              picked={picked}
              onPick={onPick}
            />
          )}
          {shown.length === 0 && inProposal > 0 ? null : shown.length === 0 ? (
            <div className="st-stack is-tight">
              <p className="st-strong">{t('seating.noMatch')}</p>
              <div className="st-acts">
                <button
                  type="button"
                  className="desk-text"
                  onClick={() => onFilter({ ...filter, search: '', groups: [] })}
                >
                  {t('seating.clearSearch')}
                </button>
              </div>
            </div>
          ) : (
            <ul className="st-rows" aria-labelledby={headId}>
              {shown.map((party) => {
                const on = picked === party.lead.id;
                const people = [party.lead, ...party.companions];
                const requestId =
                  on && !readOnly && people.some((guest) => guest.accessRequest)
                    ? `${headId}-access-${party.lead.id}`
                    : undefined;
                const reply =
                  party.lead.reply === 'maybe'
                    ? t('seating.notSureYet')
                    : party.lead.reply === 'noReply'
                      ? t('seating.noReply')
                      : null;

                return (
                  <li
                    key={party.lead.id}
                    className={
                      chips && notes != null ? 'st-party-line snote-with' : 'st-party-line'
                    }
                  >
                    <button
                      type="button"
                      className={on ? 'st-party is-on' : 'st-party'}
                      aria-pressed={on}
                      aria-describedby={requestId}
                      data-party={party.lead.id}
                      disabled={readOnly}
                      onClick={() => onPick(on ? null : party.lead.id)}
                    >
                      <span className="st-avatar" aria-hidden="true">
                        {initialsOf(seatingName(t, party.lead))}
                      </span>
                      <span className="st-row-words">
                        <span className="st-row-name">{title(party)}</span>
                        <span className="st-row-line">
                          {[groupOf(party) ?? t('seating.noGroup'), reply]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                    </button>
                    {chips && <NotesButton guestId={party.lead.id} />}
                    {requestId != null && (
                      <AccessRequests id={requestId} plan={plan} people={people} />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** A table or row chosen in Seat: its chairs in order with their states in words, and what can be done with everyone at it (sc-4013). */
export function PlaceGuests({
  plan,
  item,
  readOnly,
  movingSeat,
  onPickSeated,
  tray,
  onUnseatAll,
  onMoveAll,
  onRename,
}: {
  plan: SeatingPlan;
  item: Extract<FloorItem, { kind: 'table' | 'row' }>;
  readOnly: boolean;
  movingSeat: number | null;
  onPickSeated: (item: FloorItem, seat: number) => void;
  tray: ReactNode;
  onUnseatAll: (item: FloorItem) => void;
  onMoveAll: (item: FloorItem) => void;
  onRename: (item: FloorItem) => void;
}) {
  const { t } = useTranslation();
  const notes = useNotes();
  const requestGroup = useId();
  const place = item.one;
  const line = item.kind === 'table' ? tableLine(t, plan, item.one) : rowLine(t, plan, item.one);
  const broken = useBrokenAt(place.id);

  return (
    <div className="st-stack">
      <BackHead title={itemName(t, item)} line={line} />
      {takenAt(plan, place.id) === 0 ? (
        <>
          <Line>{t('seating.emptyTable')}</Line>
          {tray}
        </>
      ) : (
        <>
          <ul className="st-rows is-dense">
            {Array.from({ length: place.seats }, (_, index) => index + 1).map((seat) => {
              const { state, guest } = chairStateOf(
                plan,
                place.id,
                seat,
                place.unusableSeats.includes(seat),
              );

              const words = (
                <>
                  <StateMark
                    state={state}
                    square={item.kind === 'table' && item.one.shape === 'cocktail'}
                  />
                  <span className="st-row-words">
                    <span className="st-row-name">{t('seating.seatN', { n: seat })}</span>
                    <span className="st-row-line">
                      {[
                        item.kind === 'table' && item.one.wheelchairSpaces.includes(seat)
                          ? t('seating.wheelchairSpace')
                          : null,
                        chairStateWord(t, state, guest),
                        guest?.reply === 'maybe'
                          ? t('seating.notSureYet')
                          : guest?.reply === 'noReply'
                            ? t('seating.noReply')
                            : null,
                        guest != null && broken.some((one) => one.need?.guestId === guest.id)
                          ? t('seating.noteBrokenLine')
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </>
              );
              const on = movingSeat === seat;
              const requestId =
                !readOnly && guest?.accessRequest ? `${requestGroup}-access-${seat}` : undefined;
              const canPick = state === 'taken' && !readOnly;

              return (
                <li
                  key={seat}
                  aria-describedby={canPick ? undefined : requestId}
                  className={notes == null ? 'st-row is-dense' : 'st-row is-dense snote-with'}
                >
                  {canPick ? (
                    <button
                      type="button"
                      className={on ? 'st-party is-seat is-on' : 'st-party is-seat'}
                      aria-pressed={on}
                      aria-describedby={requestId}
                      onClick={() => onPickSeated(item, seat)}
                    >
                      {words}
                    </button>
                  ) : (
                    words
                  )}
                  {state === 'taken' && guest != null && <NotesButton guestId={guest.id} />}
                  {requestId != null && guest != null && (
                    <AccessRequests id={requestId} plan={plan} people={[guest]} at="panel" />
                  )}
                </li>
              );
            })}
          </ul>
          {!readOnly && (
            <div className="st-acts">
              <TextAction label={t('seating.unseatAll')} onClick={() => onUnseatAll(item)} />
              <TextAction label={t('seating.moveAll')} onClick={() => onMoveAll(item)} />
              <TextAction label={t('seating.rename')} onClick={() => onRename(item)} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Short party or a taken chair, on the Floor plan: the choice under the table that was clicked. */
export function SeatChoicePop({
  kind,
  name,
  words,
  go,
  left,
  top,
  onCancel,
}: {
  kind: 'short' | 'swap';
  name: string;
  words: string;
  go: { label: string; run: () => void };
  left: number;
  top: number;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    box.current?.style.setProperty('left', `${Math.round(left)}px`);
    box.current?.style.setProperty('top', `${Math.round(top)}px`);
  }, [left, top]);
  useLayoutEffect(() => cancel.current?.focus(), []);

  return (
    <div ref={box} className={`st-float st-pop is-${kind}`} role="dialog" aria-label={name}>
      <p className="st-strong">{words}</p>
      <div className="st-pair">
        <button ref={cancel} type="button" className="button" onClick={onCancel}>
          {t('seating.cancel')}
        </button>
        <button type="button" className="button button-primary" onClick={go.run}>
          {go.label}
        </button>
      </div>
    </div>
  );
}

/** Move everyone to…: only the tables with room for everyone at `from`, or a line saying none has (sc-5030). */
export function MoveAllPop({
  plan,
  from,
  onMove,
  inline = false,
}: {
  plan: SeatingPlan;
  from: FloorItem;
  onMove: (to: Extract<FloorItem, { kind: 'table' }>) => void;
  inline?: boolean;
}) {
  const { t } = useTranslation();
  const n = takenAt(plan, from.one.id);
  const room = plan.tables.filter(
    (one) => one.id !== from.one.id && usableSeats(one) - takenAt(plan, one.id) >= n,
  );
  const box = useRef<HTMLDivElement>(null);
  const none = room.length === 0;

  useLayoutEffect(() => {
    box.current?.querySelector<HTMLElement>('button, [data-said="pop"]')?.focus();
  }, [from.one.id]);
  useLayoutEffect(() => {
    const node = box.current;
    const keys = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || node == null) return;
      if (none) event.preventDefault();
      else keepFocusIn(node, event);
    };

    node?.addEventListener('keydown', keys);
    return () => node?.removeEventListener('keydown', keys);
  }, [none]);

  return (
    <div
      ref={box}
      className={`st-pop is-move-all ${inline ? 'is-inline' : 'st-float'}`}
      role="dialog"
      aria-label={t('seating.moveAll')}
    >
      <h2>{t('seating.moveAll')}</h2>
      <p className="st-line" tabIndex={none ? -1 : undefined} data-said={none ? 'pop' : undefined}>
        {t(room.length === 0 ? 'seating.roomForNone' : 'seating.roomForAll', { count: n })}
      </p>
      {room.length > 0 && (
        <ul className="st-rows is-dense">
          {room.map((one) => (
            <li key={one.id}>
              <button
                type="button"
                className="st-party"
                onClick={() => onMove({ kind: 'table', one })}
              >
                <ShapeTile glyph={one.shape === 'rectangular' ? 'rect' : one.shape} />
                <span className="st-row-words">
                  <span className="st-row-name">{one.name}</span>
                  <span className="st-row-line">
                    {t('seating.freeLine', {
                      section: sectionOf(plan, one)?.name ?? t('seating.noSection'),
                      n: usableSeats(one) - takenAt(plan, one.id),
                    })}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
