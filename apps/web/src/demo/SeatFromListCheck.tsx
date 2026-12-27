import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import {
  BEFORE,
  type Check,
  type Choices,
  type HeadingIssue,
  type Issue,
  type LeftOut,
  type ListPerson,
  type ListWorld,
  type NameIssue,
  OUT,
  type OverIssue,
  type TwiceIssue,
  peopleUnder,
  plain,
  without,
} from './seatList.ts';
import { brokenByList, seatedFromList } from './seatListPlan.ts';
import type { ListWords } from './seatListWords.ts';
import type { Ui } from './seatingSeed.ts';
import { Select } from './Stations.tsx';

export type SettleChoice = (next: Choices, focus: string | null, words?: string) => void;

interface Checking {
  L: ListWords;
  world: ListWorld;
  header: string | null;
  check: Check;
  choices: Choices;
  onSettle: SettleChoice;
}

const MOST_HITS = 6;
const NONE_CHOSEN = '';

const placeName = ({ world }: Checking, id: string): string => world.places[id] ?? '';
const quoted = (words: string): string => `“${words}”`;
const personOf = ({ check }: Checking, pid: string): string => check.people.get(pid)?.name ?? '';

const givenTo = ({ check }: Checking, pid: string): string | null => check.given.get(pid) ?? null;

function aboutPerson(on: Checking, person: ListPerson): string {
  const { L, world } = on;
  const W = L.words;
  const companions = world.people.filter((one) => one.host === person.id);
  const [first] = companions;
  const party =
    person.host != null
      ? L.say(W.companionOf, { name: personOf(on, person.host) })
      : first == null
        ? W.alone
        : companions.length === 1
          ? L.say(W.withOne, { name: first.name })
          : L.many('withMore', companions.length - 1, { name: first.name });
  const reply = {
    coming: W.coming,
    notSure: W.notSure,
    noReply: W.noReply,
    notComing: W.notComing,
    held: W.heldReply,
  }[person.reply];
  const seat =
    person.seat == null ? W.noSeat : L.say(W.atNow, { table: placeName(on, person.seat) });

  return [party, reply, seat].join(' · ');
}

/** A table's chairs as they will be after the save, counting `mine` as not yet placed. */
function seatsOf({ L, check }: Checking, id: string, mine?: (pid: string) => boolean): string {
  const W = L.words;
  const table = check.tables.get(id);
  const room = check.room.get(id);

  if (table == null || room == null) return '';
  const back =
    mine == null
      ? 0
      : [...check.places].filter(([pid, place]) => place.to === id && mine(pid)).length;

  return [
    L.say(W.tableSeats, {
      chairs: table.chairs,
      free: Math.max(0, room.cap - room.need + back),
    }),
    ...(room.held > 0 ? [L.say(W.held, { n: room.held })] : []),
    ...(table.unusable > 0 ? [L.say(W.unusable, { n: table.unusable })] : []),
  ].join(' · ');
}

function tableOptions(on: Checking, mine?: (pid: string) => boolean) {
  return on.world.tables.map((table) => ({
    value: table.id,
    label: on.L.say(on.L.words.tableOption, {
      table: table.name,
      seats: seatsOf(on, table.id, mine),
    }),
  }));
}

export function CheckList({
  ui,
  typed,
  changes,
  failed,
  busy,
  onBack,
  onSeat,
  ...on
}: Checking & {
  ui: Ui;
  typed: { line: string; words: string } | null;
  changes: readonly string[];
  failed: boolean;
  busy: boolean;
  onBack: () => void;
  onSeat: () => void;
}) {
  const { L, check } = on;
  const W = L.words;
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
          {blocked ? L.many('look', check.open) : W.checkTitle}
        </h1>
        <p className="desk-line">{blocked ? W.lookSub : W.checkSub}</p>
      </header>
      {changes.length > 0 && (
        <Refused title={W.changedT} line={W.changedP}>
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
              {W.secLook} <Count n={check.open} />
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
        <GoodToKnow on={on} ui={ui} />
        <Tables on={on} />
        <Left on={on} />
      </div>
      <div className="rp-dock">
        {ui.share.shared != null && (
          <p className="sl-tell">
            <Glyph name="users" size={17} weight={2.2} />
            {W.shared}
          </p>
        )}
        {failed && <Refused title={W.failedT} line={W.failedP} />}
        <div className="sl-foot">
          <div className="sl-waits">
            {blocked && (
              <>
                <p id="sl-waits" className="sl-tell is-warn">
                  <Glyph name="warn" size={16} weight={2.2} />
                  {L.many('left', check.open)}
                </p>
                <button type="button" className="desk-text" onClick={goToNext}>
                  {W.next}
                </button>
              </>
            )}
            {!blocked && n === 0 && (
              <p id="sl-waits" className="sl-tell">
                {W.nobody}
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
              {W.back}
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
                ? L.many('seatingNow', n)
                : failed
                  ? W.again
                  : n === 0
                    ? W.seatNobody
                    : L.many('seat', n)}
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
        <p>{line}</p>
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
  const W = on.L.words;
  const where =
    issue.no === 0
      ? null
      : under == null
        ? on.L.say(W.line, { n: issue.no })
        : on.L.say(W.lineUnder, { n: issue.no, table: under });

  return (
    <>
      <div className="sl-card-head">
        <h3 id={`sl-${issue.id}`} className="sl-name" tabIndex={-1}>
          {title}
        </h3>
        {where != null && <span className="sl-where">{where}</span>}
        <span className={issue.open ? 'sl-tag is-open' : 'sl-tag'}>
          <Glyph name={issue.open ? 'warn' : 'tick'} size={15} weight={2.2} />
          {issue.open ? W.open : W.settled}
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
  const { undo } = on.L.words;

  return (
    <div className="gi-done">
      <Glyph name="tick" size={16} weight={2.6} />
      <span>{words}</span>
      <button
        id={`sl-${issue.id}-undo`}
        type="button"
        className="desk-text"
        aria-label={`${undo}: ${title}`}
        onClick={onUndo}
      >
        {undo}
      </button>
    </div>
  );
}

function Fix({
  id,
  words,
  about,
  onPress,
}: {
  id?: string;
  words: string;
  about: string;
  onPress: () => void;
}) {
  return (
    <button
      id={id}
      type="button"
      className="gs-pill is-secondary gi-pill"
      aria-label={`${words}: ${about}`}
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

function HeaderCard({ on, issue }: { on: Checking; issue: Issue }) {
  const { L, choices, onSettle } = on;
  const W = L.words;
  const title = quoted(on.header ?? '');

  return (
    <Frame on={on} issue={issue} title={title} why={W.headerT}>
      {choices.header === OUT ? (
        <Settled
          on={on}
          issue={issue}
          title={title}
          words={W.outHeader}
          onUndo={() => onSettle({ ...choices, header: null }, 'sl-header')}
        />
      ) : (
        <>
          <p className="sl-help">{W.headerP}</p>
          <div className="gi-fixes">
            <Fix
              words={W.headerOut}
              about={title}
              onPress={() => onSettle({ ...choices, header: OUT }, 'sl-header-undo', W.outHeader)}
            />
            <Fix
              words={W.headerPerson}
              about={title}
              onPress={() => onSettle({ ...choices, header: 'person' }, 'sl-title')}
            />
          </div>
        </>
      )}
    </Frame>
  );
}

function NameCard({ on, issue, typed }: { on: Checking; issue: NameIssue; typed: string | null }) {
  const { L, check, choices, onSettle } = on;
  const W = L.words;
  const { line, key, pid } = issue.name;
  const title = quoted(line.written);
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
      why={issue.kind === 'nobody' ? W.nobodyT : L.say(W.sharedT, { count: line.people.length })}
      under={under == null || key === BEFORE ? undefined : quoted(under.written)}
    >
      {choices.person[line.id] === OUT ? (
        <Settled
          on={on}
          issue={issue}
          title={title}
          words={W.outLine}
          onUndo={() => drop(`sl-${issue.id}`)}
        />
      ) : (
        <>
          {issue.kind === 'nobody' ? (
            <>
              <p className="sl-help">{W.nobodyP}</p>
              <WhoIsIt
                on={on}
                id={`sl-${issue.id}-who`}
                pid={pid}
                typed={typed}
                onPick={(person) =>
                  pick(person.id, null, `${person.name}. ${aboutPerson(on, person)}.`)
                }
                onDrop={() => drop(null)}
              />
            </>
          ) : (
            <Radios
              name={`sl-${issue.id}`}
              legend={W.sharedP}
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
              words={W.leaveOne}
              about={line.written}
              onPress={() => pick(OUT, `sl-${issue.id}-undo`, W.outLine)}
            />
            {issue.kind === 'nobody' && (
              <Fix
                words={W.isHead}
                about={line.written}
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
  const { L, world, check } = on;
  const W = L.words;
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
        {W.who}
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
      <ul id={`${id}-list`} className="sl-hits" role="listbox" aria-label={W.who} hidden={!open}>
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
            {W.noMatch}
          </li>
        )}
      </ul>
      {got != null && (
        <p id={`${id}-got`} className="sl-help">
          {aboutPerson(on, got)}
        </p>
      )}
      <p id={`${id}-hint`} className="desk-help">
        {W.whoHint}
      </p>
    </div>
  );
}

function TwiceCard({ on, issue }: { on: Checking; issue: TwiceIssue }) {
  const { L, choices, onSettle } = on;
  const W = L.words;
  const name = personOf(on, issue.pid);
  const pick = (to: string, focus: string | null, words?: string) =>
    onSettle({ ...choices, twice: { ...choices.twice, [issue.pid]: to } }, focus, words);

  return (
    <Frame on={on} issue={issue} title={name} why={W.twiceT}>
      {choices.twice[issue.pid] === OUT ? (
        <Settled
          on={on}
          issue={issue}
          title={name}
          words={W.outLine}
          onUndo={() =>
            onSettle({ ...choices, twice: without(choices.twice, [issue.pid]) }, `sl-${issue.id}`)
          }
        />
      ) : (
        <>
          <Radios
            name={`sl-${issue.id}`}
            legend={L.say(W.twiceP, { name })}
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
              words={W.leaveOne}
              about={name}
              onPress={() => pick(OUT, `sl-${issue.id}-undo`, W.outLine)}
            />
          </div>
        </>
      )}
    </Frame>
  );
}

function OverCard({ on, issue }: { on: Checking; issue: OverIssue }) {
  const { L, check, choices, onSettle } = on;
  const W = L.words;
  const { table } = issue;
  const room = check.room.get(table);
  const name = placeName(on, table);
  const added = check.changed.filter((pid) => check.places.get(pid)?.to === table);
  const rows = added.filter((pid) => !added.includes(check.places.get(pid)?.follows ?? ''));
  const mine = (part: Readonly<Record<string, { from: string }>>) =>
    Object.keys(part).filter((pid) => part[pid]?.from === table);
  const fixed = mine(choices.out).length + mine(choices.move).length;

  if (!issue.open)
    return (
      <Frame on={on} issue={issue} title={name} why={W.overOk}>
        <Settled
          on={on}
          issue={issue}
          title={name}
          words={L.many('overFixed', fixed)}
          onUndo={() =>
            onSettle(
              {
                ...choices,
                out: without(choices.out, mine(choices.out)),
                move: without(choices.move, mine(choices.move)),
              },
              `sl-${issue.id}`,
            )
          }
        />
      </Frame>
    );

  return (
    <Frame on={on} issue={issue} title={name} why={L.many('overT', issue.over)}>
      <p className="sl-help">
        {L.say(W.overP, { cap: room?.cap ?? 0, stay: room?.stay ?? 0, add: added.length })}
      </p>
      <ul className="sl-over">
        {rows.map((pid) => {
          const person = check.people.get(pid);
          const who = personOf(on, pid);
          const more = added.filter((one) => check.places.get(one)?.follows === pid).length;

          return (
            <li key={pid}>
              <div className="sl-who">
                <b>{more > 0 ? `${who} + ${more}` : who}</b>
                <span>
                  {person?.seat != null
                    ? L.say(W.moves, { table: placeName(on, person.seat) })
                    : person == null
                      ? ''
                      : aboutPerson(on, person)}
                </span>
              </div>
              <Select
                id={`sl-over-${pid}`}
                label={L.say(W.tableOf, { name: who })}
                value={table}
                shown={name}
                options={tableOptions(on)}
                onChange={(to) =>
                  onSettle(
                    {
                      ...choices,
                      move: {
                        ...choices.move,
                        [pid]: { from: table, given: givenTo(on, pid), to },
                      },
                    },
                    `sl-${issue.id}`,
                  )
                }
              />
              <button
                type="button"
                className="desk-text"
                aria-label={`${W.leaveOne}: ${who}`}
                onClick={() =>
                  onSettle(
                    {
                      ...choices,
                      out: { ...choices.out, [pid]: { from: table, given: givenTo(on, pid) } },
                      move: without(choices.move, [pid]),
                    },
                    `sl-${issue.id}`,
                  )
                }
              >
                {W.leaveOne}
              </button>
            </li>
          );
        })}
      </ul>
    </Frame>
  );
}

function HeadingCard({ on, issue }: { on: Checking; issue: HeadingIssue }) {
  const { L, check, choices, onSettle } = on;
  const W = L.words;
  const { head, kind } = issue;
  const people = peopleUnder(head);
  const n = people.length;
  const title = kind === 'before' ? W.beforeName : quoted(head.written);
  const gone = people.filter((one) => one.pid == null || !check.listed.has(one.pid)).length;
  const out = gone === 0 ? W.outLine : L.many('outGroup', gone);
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
      why={kind === 'before' ? L.many('beforeT', n) : kind === 'same' ? W.sameT : W.headT}
    >
      {n > 0 && (
        <p className="sl-names">
          {people
            .map(({ pid, line }) => {
              const person = pid == null ? null : check.people.get(pid);
              return person == null
                ? line.written
                : person.reply === 'notComing'
                  ? `${person.name} (${W.notComing.toLowerCase()})`
                  : person.name;
            })
            .join(', ')}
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
            <p className="sl-help">{W.headNobody}</p>
          ) : kind === 'same' ? (
            <Radios
              name={`sl-${issue.id}`}
              legend={L.many('sameP', n)}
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
              <p className="sl-help">{kind === 'before' ? W.beforeP : L.many('headP', n)}</p>
              <div className="desk-field sl-field">
                <label htmlFor={`sl-${issue.id}-table`} className="desk-label">
                  {L.many('tableFor', n)}
                </label>
                <Select
                  id={`sl-${issue.id}-table`}
                  value={known}
                  shown={options.find((one) => one.value === known)?.label ?? W.choose}
                  options={[{ value: NONE_CHOSEN, label: W.choose }, ...options]}
                  onChange={(to) => (to === NONE_CHOSEN ? drop(null) : pick(to, null))}
                />
              </div>
            </>
          )}
          <div className="gi-fixes">
            <Fix
              words={n === 0 ? W.leaveOne : L.many('leaveAll', n)}
              about={title}
              onPress={() => pick(OUT, `sl-${issue.id}-undo`, out)}
            />
            {head.from != null && (
              <Fix
                words={W.undo}
                about={W.isHead}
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

function GoodToKnow({ on, ui }: { on: Checking; ui: Ui }) {
  const { L, check } = on;
  const W = L.words;
  const after = seatedFromList(ui.plan, ui.tray, check).plan;
  const said = [
    ...check.splits.map((split) => ({
      icon: 'users' as const,
      words: L.say(W.split, {
        spots: split.spots
          .map((spot) =>
            L.say(W.splitAt, { names: L.listed(spot.names), table: placeName(on, spot.at) }),
          )
          .join(', '),
      }),
    })),
    ...brokenByList(after, check, ui.notes.list, ui.needs).map((words) => ({
      icon: 'warn' as const,
      words,
    })),
    ...(ui.auto.by == null
      ? []
      : [{ icon: 'info' as const, words: L.say(W.proposal, { name: ui.auto.by }) }]),
  ];

  if (said.length === 0) return null;
  return (
    <section className="sl-sec" aria-labelledby="sl-know">
      <h2 id="sl-know">{W.secKnow}</h2>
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
  const { L, world, check } = on;
  const W = L.words;
  const used = world.tables.filter((table) =>
    [...check.places.values()].some((place) => place.to === table.id),
  );

  if (used.length === 0) return null;
  return (
    <section className="sl-sec" aria-labelledby="sl-tables">
      <h2 id="sl-tables">
        {W.secTables} <Count n={used.length} />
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
                  {L.say(W.overAfter, { n: need, cap })}
                </span>
              ) : (
                <span className="sl-where is-end">{L.say(W.after, { n: need, cap })}</span>
              )}
            </div>
            <ul>
              {listed.map((pid) => (
                <SeatedRow key={pid} on={on} pid={pid} />
              ))}
            </ul>
            {others > 0 && <p className="sl-help">{L.many('stay', others)}</p>}
          </section>
        );
      })}
    </section>
  );
}

function SeatedRow({ on, pid }: { on: Checking; pid: string }) {
  const { L, check, choices, onSettle } = on;
  const W = L.words;
  const person = check.people.get(pid);
  const place = check.places.get(pid);

  if (person == null || place == null) return null;
  const same = person.seat === place.to;
  const moves = !same && person.seat != null;
  const icon = same ? 'tick' : moves ? 'arrow' : place.follows != null ? 'users' : 'plus';
  const line = same
    ? W.already
    : person.seat != null
      ? L.say(W.moves, { table: placeName(on, person.seat) })
      : place.follows != null
        ? L.say(person.reply === 'held' ? W.followsHeld : W.follows, {
            name: personOf(on, place.follows),
          })
        : W.isNew;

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
          aria-label={`${W.leaveOne}: ${person.name}`}
          onClick={() =>
            onSettle(
              {
                ...choices,
                out: { ...choices.out, [pid]: { from: '', given: givenTo(on, pid) } },
              },
              `sl-left-out-${pid}`,
              W.outLine,
            )
          }
        >
          {W.leaveOne}
        </button>
      )}
    </li>
  );
}

function Left({ on }: { on: Checking }) {
  const { L, check } = on;
  const W = L.words;

  if (check.left.length === 0) return null;
  return (
    <section className="sl-sec" aria-labelledby="sl-left">
      <h2 id="sl-left">
        {W.secLeft} <Count n={check.left.length} />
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
  const { L, check, choices, onSettle } = on;
  const W = L.words;
  const { pid } = one;
  const why = {
    notComing: W.whyNotComing,
    line: W.whyLine,
    twice: W.whyTwice,
    header: W.whyHeader,
    person:
      one.stays == null ? W.whyPerson : L.say(W.whyStays, { table: placeName(on, one.stays) }),
    group:
      one.head === BEFORE
        ? W.whyGroupBefore
        : L.say(W.whyGroup, {
            table: quoted(check.heads.get(one.head ?? '')?.written ?? ''),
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
      const from = choices.out[pid]?.from ?? '';
      onSettle(
        { ...choices, out: without(choices.out, [pid]) },
        from === '' ? `sl-move-${pid}` : `sl-over${from}`,
      );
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
          aria-label={`${W.undo}: ${one.name}`}
          onClick={bringBack}
        >
          {W.undo}
        </button>
      )}
    </li>
  );
}
