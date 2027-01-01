import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react';

import { Glyph } from '../../../components/Glyph.tsx';
import {
  LIST_BEFORE as BEFORE,
  type ListCheck as Check,
  type ListChoices as Choices,
  type HeaderIssue,
  type HeadingIssue,
  type ListIssue as Issue,
  type ListLeftOut as LeftOut,
  type ListPerson,
  type ListWorld,
  type NameIssue,
  LIST_OUT as OUT,
  type OverIssue,
  type TwiceIssue,
  askHeaderAgain,
  takenOffTable as offTable,
  peopleOffTable as peopleOff,
  peopleUnder,
  listNameKey as plain,
  putBackAt as putBack,
  undoTableChoices as undoTable,
  withoutKeys as without,
} from '@soirely/domain';
import { type TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { listed, listedApart } from './seatFromListWords.ts';
import { StationSelect } from './StationSelect.tsx';

/** What Good to know and the foot say beside the check: the notes and needs the save would break, in Seating's words, whose Auto-seat proposal is open, and whether guests see their tables. */
export interface ListNotes {
  broken: readonly string[];
  proposalBy: string | null;
  shared: boolean;
}

export type SettleChoice = (next: Choices, focus: string | null, words?: string) => void;

interface Checking {
  t: TFunction;
  world: ListWorld;
  header: string | null;
  check: Check;
  choices: Choices;
  onSettle: SettleChoice;
}

const MOST_HITS = 6;
const NONE_CHOSEN = '';

const placeName = ({ world }: Checking, id: string): string => world.places[id] ?? '';
const quoted = ({ t }: Checking, words: string): string => t('seatFromList.quoted', { words });
const about = ({ t }: Checking, act: string, what: string): string =>
  t('seatFromList.about', { act, what });
const personOf = ({ check }: Checking, pid: string): string => check.people.get(pid)?.name ?? '';

const givenTo = ({ check }: Checking, pid: string): string | null => check.given.get(pid) ?? null;

function aboutPerson(on: Checking, person: ListPerson): string {
  const { t, world } = on;
  const companions = world.people.filter((one) => one.host === person.id);
  const [first] = companions;
  const party =
    person.host != null
      ? t('seatFromList.companionOf', { name: personOf(on, person.host) })
      : first == null
        ? t('seatFromList.alone')
        : companions.length === 1
          ? t('seatFromList.withOne', { name: first.name })
          : t('seatFromList.withMore', { count: companions.length - 1, name: first.name });
  const reply = t(`guestList.reply.${person.reply === 'notSure' ? 'maybe' : person.reply}`);
  const seat =
    person.seat == null
      ? t('seatFromList.noSeat')
      : t('seatFromList.atNow', { table: placeName(on, person.seat) });

  return [party, reply, seat].join(' · ');
}

/** A table's chairs as they will be after the save, counting `mine` as not yet placed. */
function seatsOf({ t, check }: Checking, id: string, mine?: (pid: string) => boolean): string {
  const table = check.tables.get(id);
  const room = check.room.get(id);

  if (table == null || room == null) return '';
  const back =
    mine == null
      ? 0
      : [...check.places].filter(([pid, place]) => place.to === id && mine(pid)).length;

  return [
    t('seatFromList.chairs', {
      count: table.chairs,
      free: Math.max(0, room.cap - room.need + back),
    }),
    ...(room.held > 0 ? [t('seatFromList.held', { count: room.held })] : []),
    ...(table.unusable > 0 ? [t('seatFromList.unusable', { count: table.unusable })] : []),
  ].join(' · ');
}

function tableOptions(on: Checking, mine?: (pid: string) => boolean) {
  return on.world.tables.map((table) => ({
    value: table.id,
    label: on.t('seatFromList.tableOption', {
      table: table.name,
      seats: seatsOf(on, table.id, mine),
    }),
  }));
}

export function CheckList({
  notes,
  typed = null,
  changes,
  refused = null,
  failed,
  busy,
  onBack,
  onSeat,
  ...given
}: Omit<Checking, 't'> & {
  notes: ListNotes;
  typed?: { line: string; words: string } | null;
  /** What a refused save named; null when none was refused. */
  changes: readonly string[] | null;
  refused?: { title: string; line: string } | null;
  failed: boolean;
  busy: boolean;
  onBack: () => void;
  onSeat: () => void;
}) {
  const { t } = useTranslation();
  const on: Checking = { ...given, t };
  const { check } = on;
  const nextAt = useRef(-1);
  const n = check.changed.length;
  const blocked = check.open > 0;
  const off = blocked || n === 0;

  function goToNext() {
    const open = check.issues.filter((issue) => issue.open);
    nextAt.current = (nextAt.current + 1) % open.length;
    document.getElementById(`sl-${open[nextAt.current]?.id ?? ''}`)?.focus();
  }

  return (
    <section className="gi-step-body">
      <header className="gi-head">
        <h1 id="sl-title" className="gs-title" tabIndex={-1}>
          {blocked ? t('seatFromList.look', { count: check.open }) : t('seatFromList.checkTitle')}
        </h1>
        <p className="desk-line">
          {blocked ? t('seatFromList.lookSub') : t('seatFromList.checkSub')}
        </p>
      </header>
      {changes != null && (
        <Refused title={t('seatFromList.changedTitle')} line={t('seatFromList.changedLine')}>
          <ul className="rp-what">
            {changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        </Refused>
      )}
      <div className="sl-check" inert={busy}>
        {check.issues.length > 0 && (
          <section className="sl-sec" aria-labelledby="sl-look">
            <h2 id="sl-look">
              {t('seatFromList.secLook')} <Count n={check.open} />
            </h2>
            <ol className="gi-rows">
              {check.issues.map((issue) => (
                <li key={issue.id} className={issue.open ? 'sl-card is-open' : 'sl-card'}>
                  <Card on={on} issue={issue} typed={typed} />
                </li>
              ))}
            </ol>
          </section>
        )}
        <GoodToKnow on={on} notes={notes} />
        <Tables on={on} />
        <Left on={on} />
      </div>
      <div className="rp-dock">
        {notes.shared && (
          <p className="sl-tell">
            <Glyph name="users" size={17} weight={2.2} />
            {t('seatFromList.shared')}
          </p>
        )}
        {refused != null && <Refused title={refused.title} line={refused.line} />}
        {failed && (
          <Refused title={t('seatFromList.failedTitle')} line={t('seatFromList.failedLine')} />
        )}
        <div className="sl-foot">
          <div className="sl-waits">
            {blocked && (
              <>
                <p id="sl-waits" className="sl-tell is-warn">
                  <Glyph name="warn" size={16} weight={2.2} />
                  {t('seatFromList.left', { count: check.open })}
                </p>
                <button type="button" className="desk-text" onClick={goToNext}>
                  {t('seatFromList.next')}
                </button>
              </>
            )}
            {!blocked && n === 0 && (
              <p id="sl-waits" className="sl-tell">
                {t('seatFromList.nobody')}
              </p>
            )}
          </div>
          <div className="gi-foot">
            <button
              type="button"
              className="gs-pill is-secondary gi-pill"
              disabled={busy}
              onClick={onBack}
            >
              {t('seatFromList.back')}
            </button>
            <button
              id="sl-seat"
              type="button"
              className="gs-pill is-primary gi-pill"
              aria-disabled={off || undefined}
              aria-busy={busy || undefined}
              aria-describedby={off ? 'sl-waits' : undefined}
              onClick={onSeat}
            >
              {busy
                ? t('seatFromList.seating', { count: n })
                : failed
                  ? t('seatFromList.again')
                  : n === 0
                    ? t('seatFromList.seatNobody')
                    : t('seatFromList.seat', { count: n })}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Count({ n }: { n: number }) {
  return <span className="sl-count">{n}</span>;
}

function Refused({ title, line, children }: { title: string; line: string; children?: ReactNode }) {
  return (
    <div className="gi-refused" role="alert">
      <Glyph name="alert" size={18} weight={2.2} />
      <div className="rp-told">
        <p className="gi-refused-title">{title}</p>
        {children}
        {line !== '' && <p>{line}</p>}
      </div>
    </div>
  );
}

function Frame({
  on,
  issue,
  title,
  why,
  under,
  children,
}: {
  on: Checking;
  issue: Issue;
  title: string;
  why: string;
  under?: string | undefined;
  children: ReactNode;
}) {
  const { t } = on;
  const where =
    issue.no === 0
      ? null
      : under == null
        ? t('seatFromList.line', { n: issue.no })
        : t('seatFromList.lineUnder', { n: issue.no, table: under });

  return (
    <>
      <div className="sl-card-head">
        <h3 id={`sl-${issue.id}`} className="sl-name" tabIndex={-1}>
          {title}
        </h3>
        {where != null && <span className="sl-where">{where}</span>}
        <span className={issue.open ? 'sl-tag is-open' : 'sl-tag'}>
          <Glyph name={issue.open ? 'warn' : 'tick'} size={15} weight={2.2} />
          {issue.open ? t('seatFromList.open') : t('seatFromList.settled')}
        </span>
      </div>
      <p className="sl-why">{why}</p>
      {children}
    </>
  );
}

function Settled({
  on,
  issue,
  title,
  words,
  onUndo,
}: {
  on: Checking;
  issue: Issue;
  title: string;
  words: string;
  onUndo: () => void;
}) {
  const undo = on.t('seatFromList.undo');

  return (
    <div className="gi-done">
      <Glyph name="tick" size={16} weight={2.6} />
      <span>{words}</span>
      <button
        id={`sl-${issue.id}-undo`}
        type="button"
        className="desk-text"
        aria-label={about(on, undo, title)}
        onClick={onUndo}
      >
        {undo}
      </button>
    </div>
  );
}

function Fix({
  on,
  words,
  what,
  onPress,
}: {
  on: Checking;
  words: string;
  what: string;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      className="gs-pill is-secondary gi-pill"
      aria-label={about(on, words, what)}
      onClick={onPress}
    >
      {words}
    </button>
  );
}

function Radios({
  name,
  legend,
  options,
  chosen,
  onChoose,
}: {
  name: string;
  legend: string;
  options: readonly { value: string; words: string; line: string }[];
  chosen: string | null;
  onChoose: (value: string) => void;
}) {
  return (
    <fieldset className="sl-radios">
      <legend>{legend}</legend>
      {options.map((one) => (
        <label key={one.value} className="sl-radio">
          <input
            type="radio"
            name={name}
            value={one.value}
            checked={one.value === chosen}
            onChange={() => onChoose(one.value)}
          />
          <b>{one.words}</b>
          <span>{one.line}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Card({
  on,
  issue,
  typed,
}: {
  on: Checking;
  issue: Issue;
  typed: { line: string; words: string } | null;
}) {
  switch (issue.kind) {
    case 'header':
      return <HeaderCard on={on} issue={issue} />;
    case 'nobody':
    case 'shared':
      return (
        <NameCard on={on} issue={issue} typed={typed?.line === issue.id ? typed.words : null} />
      );
    case 'twice':
      return <TwiceCard on={on} issue={issue} />;
    case 'over':
      return <OverCard on={on} issue={issue} />;
    default:
      return <HeadingCard on={on} issue={issue} />;
  }
}

function HeaderCard({ on, issue }: { on: Checking; issue: HeaderIssue }) {
  const { t, check, choices, onSettle } = on;
  const title = quoted(on, on.header ?? '');

  return (
    <Frame on={on} issue={issue} title={title} why={t('seatFromList.headerTitle')}>
      {choices.header != null ? (
        <Settled
          on={on}
          issue={issue}
          title={title}
          words={
            choices.header === OUT ? t('seatFromList.outHeader') : t('seatFromList.headerPerson')
          }
          onUndo={() => onSettle(askHeaderAgain(choices, issue.line, check), 'sl-header')}
        />
      ) : (
        <>
          <p className="sl-help">{t('seatFromList.headerLine')}</p>
          <div className="gi-fixes">
            <Fix
              on={on}
              words={t('seatFromList.headerOut')}
              what={title}
              onPress={() =>
                onSettle({ ...choices, header: OUT }, 'sl-header-undo', t('seatFromList.outHeader'))
              }
            />
            <Fix
              on={on}
              words={t('seatFromList.headerPerson')}
              what={title}
              onPress={() =>
                onSettle(
                  { ...choices, header: 'person' },
                  'sl-header-undo',
                  t('seatFromList.headerPersonSaid'),
                )
              }
            />
          </div>
        </>
      )}
    </Frame>
  );
}

function NameCard({ on, issue, typed }: { on: Checking; issue: NameIssue; typed: string | null }) {
  const { t, check, choices, onSettle } = on;
  const { line, key, pid } = issue.name;
  const title = quoted(on, line.written);
  const under = check.heads.get(key);
  const pick = (person: string, focus: string | null, words?: string) =>
    onSettle({ ...choices, person: { ...choices.person, [line.id]: person } }, focus, words);
  const drop = (focus: string | null) =>
    onSettle({ ...choices, person: without(choices.person, [line.id]) }, focus);

  return (
    <Frame
      on={on}
      issue={issue}
      title={title}
      why={
        issue.kind === 'nobody'
          ? t('seatFromList.nobodyTitle')
          : t('seatFromList.sharedTitle', { count: line.people.length })
      }
      under={under == null || key === BEFORE ? undefined : under.written}
    >
      {choices.person[line.id] === OUT ? (
        <Settled
          on={on}
          issue={issue}
          title={title}
          words={t('seatFromList.outLine')}
          onUndo={() => drop(`sl-${issue.id}`)}
        />
      ) : (
        <>
          {issue.kind === 'nobody' ? (
            <>
              <p className="sl-help">{t('seatFromList.nobodyLine')}</p>
              <WhoIsIt
                on={on}
                id={`sl-${issue.id}-who`}
                pid={pid}
                typed={typed}
                onPick={(person) =>
                  pick(
                    person.id,
                    null,
                    t('seatFromList.picked', { name: person.name, about: aboutPerson(on, person) }),
                  )
                }
                onDrop={() => drop(null)}
              />
            </>
          ) : (
            <Radios
              name={`sl-${issue.id}`}
              legend={t('seatFromList.sharedLine')}
              options={line.people.flatMap((id) => {
                const person = check.people.get(id);
                return person == null
                  ? []
                  : [{ value: id, words: person.name, line: aboutPerson(on, person) }];
              })}
              chosen={pid}
              onChoose={(person) => pick(person, null)}
            />
          )}
          <div className="gi-fixes">
            <Fix
              on={on}
              words={t('seatFromList.leaveOne')}
              what={line.written}
              onPress={() => pick(OUT, `sl-${issue.id}-undo`, t('seatFromList.outLine'))}
            />
            {issue.kind === 'nobody' && (
              <Fix
                on={on}
                words={t('seatFromList.isHeading')}
                what={line.written}
                onPress={() =>
                  onSettle(
                    {
                      ...choices,
                      person: without(choices.person, [line.id]),
                      asHead: { ...choices.asHead, [line.id]: true },
                    },
                    `sl-h${line.no}`,
                  )
                }
              />
            )}
          </div>
        </>
      )}
    </Frame>
  );
}

function WhoIsIt({
  on,
  id,
  pid,
  typed,
  onPick,
  onDrop,
}: {
  on: Checking;
  id: string;
  pid: string | null;
  typed: string | null;
  onPick: (person: ListPerson) => void;
  onDrop: () => void;
}) {
  const { t, world, check } = on;
  const [search, setSearch] = useState(typed);
  const [at, setAt] = useState(0);
  const got = pid == null ? null : (check.people.get(pid) ?? null);
  const asked = plain(search ?? '');
  const open = asked !== '';
  const hits = open
    ? world.people
        .filter((person) => !person.unnamed && plain(person.name).includes(asked))
        .slice(0, MOST_HITS)
    : [];
  const active = Math.min(at, hits.length - 1);

  function choose(person: ListPerson) {
    setSearch(null);
    onPick(person);
  }

  function key(press: KeyboardEvent) {
    if (!open) return;
    const step = press.key === 'ArrowDown' ? 1 : press.key === 'ArrowUp' ? hits.length - 1 : 0;

    if (step !== 0 && hits.length > 0) {
      press.preventDefault();
      setAt((active + step) % hits.length);
    } else if (press.key === 'Enter') {
      press.preventDefault();
      const hit = hits[active];
      if (hit != null) choose(hit);
    } else if (press.key === 'Escape') {
      press.preventDefault();
      setSearch(null);
    }
  }

  return (
    <div className="desk-field sl-field">
      <label htmlFor={id} className="desk-label">
        {t('seatFromList.who')}
      </label>
      <div className="desk-box">
        <input
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
          aria-describedby={got == null ? `${id}-hint` : `${id}-got ${id}-hint`}
          value={search ?? got?.name ?? ''}
          onChange={(change) => {
            setSearch(change.target.value);
            setAt(0);
            if (got != null) onDrop();
          }}
          onBlur={() => setSearch((was) => (was === '' ? null : was))}
          onKeyDown={key}
        />
      </div>
      <ul
        id={`${id}-list`}
        className="sl-hits"
        role="listbox"
        aria-label={t('seatFromList.who')}
        hidden={!open}
      >
        {hits.map((person, index) => (
          <li
            key={person.id}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === active}
            className={index === active ? 'sl-hit is-on' : 'sl-hit'}
            onMouseDown={(press) => press.preventDefault()}
            onClick={() => choose(person)}
            onKeyDown={(press) => {
              if (press.key === 'Enter') choose(person);
            }}
          >
            <b>{person.name}</b>
            <span>{aboutPerson(on, person)}</span>
          </li>
        ))}
        {hits.length === 0 && (
          <li className="sl-hit" role="option" aria-selected="false" aria-disabled="true">
            {t('seatFromList.noMatch')}
          </li>
        )}
      </ul>
      {got != null && (
        <p id={`${id}-got`} className="sl-help">
          {aboutPerson(on, got)}
        </p>
      )}
      <p id={`${id}-hint`} className="desk-help">
        {t('seatFromList.whoHint')}
      </p>
    </div>
  );
}

function TwiceCard({ on, issue }: { on: Checking; issue: TwiceIssue }) {
  const { t, choices, onSettle } = on;
  const name = personOf(on, issue.pid);
  const pick = (to: string, focus: string | null, words?: string) =>
    onSettle({ ...choices, twice: { ...choices.twice, [issue.pid]: to } }, focus, words);

  return (
    <Frame on={on} issue={issue} title={name} why={t('seatFromList.twiceTitle')}>
      {choices.twice[issue.pid] === OUT ? (
        <Settled
          on={on}
          issue={issue}
          title={name}
          words={t('seatFromList.outLine')}
          onUndo={() =>
            onSettle({ ...choices, twice: without(choices.twice, [issue.pid]) }, `sl-${issue.id}`)
          }
        />
      ) : (
        <>
          <Radios
            name={`sl-${issue.id}`}
            legend={t('seatFromList.twiceLine', { name })}
            options={issue.tables.map((id) => ({
              value: id,
              words: placeName(on, id),
              line: seatsOf(on, id, (pid) => pid === issue.pid),
            }))}
            chosen={choices.twice[issue.pid] ?? null}
            onChoose={(to) => pick(to, null)}
          />
          <div className="gi-fixes">
            <Fix
              on={on}
              words={t('seatFromList.leaveOne')}
              what={name}
              onPress={() => pick(OUT, `sl-${issue.id}-undo`, t('seatFromList.outLine'))}
            />
          </div>
        </>
      )}
    </Frame>
  );
}

function OverCard({ on, issue }: { on: Checking; issue: OverIssue }) {
  const { t, check, choices, onSettle } = on;
  const { table } = issue;
  const room = check.room.get(table);
  const name = placeName(on, table);
  const added = check.changed.filter((pid) => check.places.get(pid)?.to === table);
  const rows = added.filter((pid) => !added.includes(check.places.get(pid)?.follows ?? ''));

  if (!issue.open)
    return (
      <Frame on={on} issue={issue} title={name} why={t('seatFromList.overSettled')}>
        <Settled
          on={on}
          issue={issue}
          title={name}
          words={t('seatFromList.overFixed', { count: peopleOff(check, choices, table).length })}
          onUndo={() => onSettle(undoTable(choices, table), `sl-${issue.id}`)}
        />
      </Frame>
    );

  return (
    <Frame
      on={on}
      issue={issue}
      title={name}
      why={t('seatFromList.overTitle', { count: issue.over })}
    >
      <p className="sl-help">
        {t('seatFromList.overLine', {
          cap: t('seatFromList.overCap', { count: room?.cap ?? 0 }),
          stay: t('seatFromList.overStay', { count: room?.stay ?? 0 }),
          count: added.length,
        })}
      </p>
      <ul className="sl-over">
        {rows.map((pid) => {
          const person = check.people.get(pid);
          const who = personOf(on, pid);
          const more = added.filter((one) => check.places.get(one)?.follows === pid).length;

          return (
            <li key={pid}>
              <div className="sl-who">
                <b>{more > 0 ? t('seatFromList.withParty', { name: who, n: more }) : who}</b>
                <span>
                  {person?.seat != null
                    ? t('seatFromList.moves', { table: placeName(on, person.seat) })
                    : person == null
                      ? ''
                      : aboutPerson(on, person)}
                </span>
              </div>
              <StationSelect
                id={`sl-over-${pid}`}
                label={t('seatFromList.tableOf', { name: who })}
                value={table}
                shown={name}
                options={tableOptions(on)}
                onChange={(to) =>
                  onSettle(
                    {
                      ...choices,
                      move: {
                        ...choices.move,
                        [pid]: { from: offTable(choices, pid, table), given: givenTo(on, pid), to },
                      },
                    },
                    `sl-${issue.id}`,
                  )
                }
              />
              <button
                type="button"
                className="desk-text"
                aria-label={about(on, t('seatFromList.leaveOne'), who)}
                onClick={() =>
                  onSettle(
                    {
                      ...choices,
                      out: {
                        ...choices.out,
                        [pid]: { from: offTable(choices, pid, table), given: givenTo(on, pid) },
                      },
                      move: without(choices.move, [pid]),
                    },
                    `sl-${issue.id}`,
                  )
                }
              >
                {t('seatFromList.leaveOne')}
              </button>
            </li>
          );
        })}
      </ul>
    </Frame>
  );
}

function HeadingCard({ on, issue }: { on: Checking; issue: HeadingIssue }) {
  const { t, check, choices, onSettle } = on;
  const { head, kind } = issue;
  const people = peopleUnder(head);
  const n = people.length;
  const title = kind === 'before' ? t('seatFromList.beforeName') : quoted(on, head.written);
  const gone = people.filter((one) => one.pid == null || !check.listed.has(one.pid)).length;
  const out = gone === 0 ? t('seatFromList.outLine') : t('seatFromList.outGroup', { count: gone });
  const mine = (pid: string): boolean =>
    head.names.some(
      (one) => one.pid != null && (one.pid === pid || check.places.get(pid)?.follows === one.pid),
    );
  const pick = (to: string, focus: string | null, words?: string) =>
    onSettle({ ...choices, head: { ...choices.head, [head.key]: to } }, focus, words);
  const drop = (focus: string | null) =>
    onSettle({ ...choices, head: without(choices.head, [head.key]) }, focus);
  const chosen = choices.head[head.key] ?? NONE_CHOSEN;
  const options = tableOptions(on, mine);
  const known = options.some((one) => one.value === chosen) ? chosen : NONE_CHOSEN;

  return (
    <Frame
      on={on}
      issue={issue}
      title={title}
      why={
        kind === 'before'
          ? t('seatFromList.beforeTitle', { count: n })
          : kind === 'same'
            ? t('seatFromList.sameTitle')
            : t('seatFromList.headingTitle')
      }
    >
      {n > 0 && (
        <p className="sl-names">
          {listedApart(
            people.map(({ pid, line }) => {
              const person = pid == null ? null : check.people.get(pid);
              return person == null
                ? line.written
                : person.reply === 'notComing'
                  ? t('seatFromList.nameNotComing', { name: person.name })
                  : person.name;
            }),
          )}
        </p>
      )}
      {chosen === OUT ? (
        <Settled
          on={on}
          issue={issue}
          title={title}
          words={out}
          onUndo={() => drop(`sl-${issue.id}`)}
        />
      ) : (
        <>
          {n === 0 ? (
            <p className="sl-help">{t('seatFromList.headingNobody')}</p>
          ) : kind === 'same' ? (
            <Radios
              name={`sl-${issue.id}`}
              legend={t('seatFromList.sameLine', { count: n })}
              options={head.tables.map((id) => ({
                value: id,
                words: placeName(on, id),
                line: seatsOf(on, id, mine),
              }))}
              chosen={chosen}
              onChoose={(to) => pick(to, null)}
            />
          ) : (
            <>
              <p className="sl-help">
                {kind === 'before'
                  ? t('seatFromList.beforeLine')
                  : t('seatFromList.headingLine', { count: n })}
              </p>
              <div className="desk-field sl-field">
                <label htmlFor={`sl-${issue.id}-table`} className="desk-label">
                  {t('seatFromList.tableFor', { count: n })}
                </label>
                <StationSelect
                  id={`sl-${issue.id}-table`}
                  value={known}
                  shown={
                    options.find((one) => one.value === known)?.label ?? t('seatFromList.choose')
                  }
                  options={[{ value: NONE_CHOSEN, label: t('seatFromList.choose') }, ...options]}
                  onChange={(to) => (to === NONE_CHOSEN ? drop(null) : pick(to, null))}
                />
              </div>
            </>
          )}
          <div className="gi-fixes">
            <Fix
              on={on}
              words={
                n === 0 ? t('seatFromList.leaveOne') : t('seatFromList.leaveAll', { count: n })
              }
              what={title}
              onPress={() => pick(OUT, `sl-${issue.id}-undo`, out)}
            />
            {head.from != null && (
              <Fix
                on={on}
                words={t('seatFromList.undo')}
                what={t('seatFromList.isHeading')}
                onPress={() =>
                  onSettle(
                    {
                      ...choices,
                      head: without(choices.head, [head.key]),
                      asHead: without(choices.asHead, [head.from ?? '']),
                    },
                    `sl-${head.from ?? ''}`,
                  )
                }
              />
            )}
          </div>
        </>
      )}
    </Frame>
  );
}

function GoodToKnow({ on, notes }: { on: Checking; notes: ListNotes }) {
  const { t, check } = on;
  const said = [
    ...check.splits.map((split) => ({
      icon: 'users' as const,
      words: t('seatFromList.split', {
        spots: listedApart(
          split.spots.map((spot) =>
            t('seatFromList.splitAt', { names: listed(spot.names), table: placeName(on, spot.at) }),
          ),
        ),
      }),
    })),
    ...notes.broken.map((words) => ({
      icon: 'warn' as const,
      words,
    })),
    ...(notes.proposalBy == null
      ? []
      : [{ icon: 'info' as const, words: t('seatFromList.proposal', { name: notes.proposalBy }) }]),
  ];

  if (said.length === 0) return null;
  return (
    <section className="sl-sec" aria-labelledby="sl-know">
      <h2 id="sl-know">{t('seatFromList.secKnow')}</h2>
      <ul className="sl-notes">
        {said.map((one) => (
          <li key={one.words} className={one.icon === 'warn' ? 'is-warn' : undefined}>
            <Glyph name={one.icon} size={17} weight={2.2} />
            <p>{one.words}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Tables({ on }: { on: Checking }) {
  const { t, world, check } = on;
  const used = world.tables.filter((table) =>
    [...check.places.values()].some((place) => place.to === table.id),
  );

  if (used.length === 0) return null;
  return (
    <section className="sl-sec" aria-labelledby="sl-tables">
      <h2 id="sl-tables">
        {t('seatFromList.secTables')} <Count n={used.length} />
      </h2>
      {used.map((table) => {
        const here = [...check.places].filter(([, place]) => place.to === table.id);
        const listed = here
          .filter(([, place]) => place.follows == null)
          .flatMap(([pid]) => [
            pid,
            ...here.filter(([, place]) => place.follows === pid).map(([one]) => one),
          ]);
        const { need, cap } = check.room.get(table.id) ?? { need: 0, cap: 0 };
        const others = need - listed.length;

        return (
          <section key={table.id} className="sl-table" aria-labelledby={`sl-t-${table.id}`}>
            <div className="sl-card-head">
              <h3 id={`sl-t-${table.id}`} className="sl-name">
                {table.name}
              </h3>
              {need > cap ? (
                <span className="sl-tag is-open">
                  <Glyph name="warn" size={15} weight={2.2} />
                  {t('seatFromList.overAfter', {
                    people: t('guestSeating.people', { count: need }),
                    count: cap,
                  })}
                </span>
              ) : (
                <span className="sl-where is-end">
                  {t('seatFromList.after', { n: need, count: cap })}
                </span>
              )}
            </div>
            <ul>
              {listed.map((pid) => (
                <SeatedRow key={pid} on={on} pid={pid} />
              ))}
            </ul>
            {others > 0 && <p className="sl-help">{t('seatFromList.stay', { count: others })}</p>}
          </section>
        );
      })}
    </section>
  );
}

function SeatedRow({ on, pid }: { on: Checking; pid: string }) {
  const { t, check, choices, onSettle } = on;
  const person = check.people.get(pid);
  const place = check.places.get(pid);

  if (person == null || place == null) return null;
  const same = person.seat === place.to;
  const moves = !same && person.seat != null;
  const icon = same ? 'tick' : moves ? 'arrow' : place.follows != null ? 'users' : 'plus';
  const line = same
    ? t('seatFromList.already')
    : person.seat != null
      ? t('seatFromList.moves', { table: placeName(on, person.seat) })
      : place.follows != null
        ? t(person.reply === 'held' ? 'seatFromList.followsHeld' : 'seatFromList.follows', {
            name: personOf(on, place.follows),
          })
        : t('seatFromList.isNew');

  return (
    <li>
      <span className="sl-mark">
        <Glyph name={icon} size={16} weight={2.2} />
      </span>
      <div className="sl-who">
        <b>{person.name}</b>
        <span>{line}</span>
      </div>
      {moves && (
        <button
          id={`sl-move-${pid}`}
          type="button"
          className="desk-text"
          aria-label={about(on, t('seatFromList.leaveOne'), person.name)}
          onClick={() =>
            onSettle(
              {
                ...choices,
                out: { ...choices.out, [pid]: { from: [], given: givenTo(on, pid) } },
              },
              `sl-left-out-${pid}`,
              t('seatFromList.outLine'),
            )
          }
        >
          {t('seatFromList.leaveOne')}
        </button>
      )}
    </li>
  );
}

function Left({ on }: { on: Checking }) {
  const { t, check } = on;

  if (check.left.length === 0) return null;
  return (
    <section className="sl-sec" aria-labelledby="sl-left">
      <h2 id="sl-left">
        {t('seatFromList.secLeft')} <Count n={check.left.length} />
      </h2>
      <div className="sl-table">
        <ul>
          {check.left.map((one) => (
            <LeftRow key={one.key} on={on} one={one} />
          ))}
        </ul>
      </div>
    </section>
  );
}

function LeftRow({ on, one }: { on: Checking; one: LeftOut }) {
  const { t, check, choices, onSettle } = on;
  const { pid } = one;
  const why = {
    notComing: t('seatFromList.whyNotComing'),
    line: t('seatFromList.whyLine'),
    twice: t('seatFromList.whyTwice'),
    header: t('seatFromList.whyHeader'),
    person:
      one.stays == null
        ? t('seatFromList.whyPerson')
        : t('seatFromList.whyStays', { table: placeName(on, one.stays) }),
    group:
      one.head === BEFORE
        ? t('seatFromList.whyGroupBefore')
        : t('seatFromList.whyGroup', {
            table: check.heads.get(one.head ?? '')?.written ?? '',
          }),
  }[one.why];

  function bringBack() {
    if (one.why === 'line')
      onSettle(
        { ...choices, person: without(choices.person, one.lines) },
        `sl-${one.lines[0] ?? ''}`,
      );
    else if (one.why === 'header') onSettle({ ...choices, header: null }, 'sl-header');
    else if (pid != null && one.why === 'twice')
      onSettle({ ...choices, twice: without(choices.twice, [pid]) }, `sl-two${pid}`);
    else if (pid != null) {
      const last = choices.out[pid]?.from.at(-1);
      if (last == null)
        onSettle({ ...choices, out: without(choices.out, [pid]) }, `sl-move-${pid}`);
      else onSettle(putBack(choices, [pid], last), `sl-over${last}`);
    }
  }

  return (
    <li>
      <span className="sl-mark">
        <Glyph name="minus" size={16} weight={2.2} />
      </span>
      <div className="sl-who">
        <b>{one.name}</b>
        <span>{why}</span>
      </div>
      {one.why !== 'group' && one.why !== 'notComing' && (
        <button
          id={`sl-left-${one.key}`}
          type="button"
          className="desk-text"
          aria-label={about(on, t('seatFromList.undo'), one.name)}
          onClick={bringBack}
        >
          {t('seatFromList.undo')}
        </button>
      )}
    </li>
  );
}
