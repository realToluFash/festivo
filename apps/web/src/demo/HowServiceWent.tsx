import { type ReactNode, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { Chevron, RowWords } from '../components/SettingsParts.tsx';

import { IconLead } from './GuestsParts.tsx';
import './howItsGoing.css';
import './howServiceWent.css';
import {
  CARD,
  COLS,
  DOWNLOAD,
  EMPTY,
  FAILED_LINE,
  type HswState,
  type SectionRow,
  KIND_WORD,
  LOADING_LINE,
  NOTE,
  NOT_BUILT,
  NOT_DOWNLOADED,
  NOT_FIRED,
  STAFF_GONE,
  type Summary,
  TITLE,
  TRY_AGAIN,
  courseCells,
  declinedTable,
  downloadedLine,
  eventLine,
  flagCells,
  flagsNote,
  headerLine,
  hswStateOf,
  insteadWords,
  kitchenCells,
  markWord,
  noFlagsLine,
  nobodyLine,
  overviewLine,
  personCells,
  requestCells,
  requestTotal,
  sectionCells,
  sectionsNote,
  sentBackCells,
  summaryOf,
} from './howServiceWent.ts';

const AREAS = ['Overview', 'Guests', 'Seating', 'Menu', 'Service', 'Messages', 'Reports'];
const OVERVIEW = '/demo/events/evt-wed-4';
const RETRY_MS = 1200;
const DOWNLOAD_MS = 600;

type Load = 'loading' | 'failed' | 'ready';
type Download = 'idle' | 'working' | 'done' | 'failed';

/** /demo/how-service-went (sc-4029): the night's figures once service has ended, at 1280 × 800. */
export function HowServiceWentPage() {
  const [params] = useSearchParams();
  const name = hswStateOf(params.get('state'));

  return <HowServiceWent key={name} name={name} />;
}

function loadOf(name: HswState): Load {
  if (name === 'loading') return 'loading';
  if (name === 'failed') return 'failed';
  return 'ready';
}

function HowServiceWent({ name }: { name: HswState }) {
  const [load, setLoad] = useState<Load>(() => loadOf(name));
  const [retried, setRetried] = useState(false);
  const [download, setDownload] = useState<Download>(name === 'downloaded' ? 'done' : 'idle');
  const [failsNext, setFailsNext] = useState(name === 'downloadFailed');
  const s = summaryOf(name === 'failed' || name === 'loading' ? 'populated' : name);

  useEffect(() => {
    if (load !== 'loading' || !retried) return undefined;
    const later = window.setTimeout(() => setLoad('ready'), RETRY_MS);

    return () => window.clearTimeout(later);
  }, [load, retried]);

  useEffect(() => {
    if (download !== 'working') return undefined;
    const later = window.setTimeout(() => {
      setDownload(failsNext ? 'failed' : 'done');
      setFailsNext(false);
    }, DOWNLOAD_MS);

    return () => window.clearTimeout(later);
  }, [download, failsNext]);

  function startDownload(): void {
    if (load !== 'ready' || download === 'working') return;
    setDownload('working');
  }

  const unavailable = load !== 'ready';

  return (
    <div className="hig-page">
      <div className="hig-desk">
        <nav className="hig-side" aria-label="Event">
          <div className="hig-org">
            <span className="hig-org-mark" aria-hidden="true">
              IE
            </span>
            <span>Ire Events</span>
          </div>
          <Link className="hig-side-link" to="/demo">
            ‹ All states in the demo
          </Link>
          <div className="hig-event">
            <strong>{s.event}</strong>
            {s.staffErased || s.guestsErased ? (
              <span className="hsw-finished-pill">Finished</span>
            ) : (
              <span className="hig-live-pill">Live · today</span>
            )}
          </div>
          <ul className="hig-areas">
            {AREAS.map((area) => (
              <li
                key={area}
                className="hig-area"
                aria-current={area === 'Overview' ? 'page' : undefined}
              >
                {area}
              </li>
            ))}
          </ul>
        </nav>
        <main id="content" className="hig-main hsw-main">
          <header className="hig-header hsw-header">
            <div className="hsw-head-row">
              <div className="hsw-head-words">
                <Link className="hsw-back" to={OVERVIEW}>
                  <Glyph name="back" size={16} weight={2.4} />
                  Overview
                </Link>
                <h1>{TITLE}</h1>
                <p className="hig-meta">{eventLine(s)}</p>
                {load === 'ready' && <p className="hsw-line">{headerLine(s)}</p>}
                {load === 'ready' && s.staffErased && <p className="hsw-gone">{STAFF_GONE}</p>}
              </div>
              <button
                type="button"
                className="button hsw-download"
                aria-disabled={unavailable || download === 'working' || undefined}
                onClick={startDownload}
              >
                {DOWNLOAD}
              </button>
            </div>
            <div className="hsw-said">
              <p role="status" aria-live="polite">
                {download === 'done'
                  ? downloadedLine(s)
                  : download === 'failed'
                    ? NOT_DOWNLOADED
                    : ''}
              </p>
              {download === 'failed' && (
                <button type="button" className="link-button" onClick={startDownload}>
                  {TRY_AGAIN}
                </button>
              )}
            </div>
          </header>
          <div className="hig-scroll hsw-scroll">
            {load === 'loading' && <Loading />}
            {load === 'failed' && (
              <div className="hsw-failed" role="alert">
                <p className="hsw-failed-line">{FAILED_LINE}</p>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => {
                    setRetried(true);
                    setLoad('loading');
                  }}
                >
                  {TRY_AGAIN}
                </button>
              </div>
            )}
            {load === 'ready' && <Cards s={s} />}
          </div>
        </main>
      </div>
    </div>
  );
}

function Loading() {
  return (
    <>
      <p className="hsw-loading" role="status">
        {LOADING_LINE}
      </p>
      {[0, 1, 2].map((n) => (
        <div key={n} className="hsw-card hsw-bone" aria-hidden="true">
          <span className="hsw-bone-title" />
          <span className="hsw-bone-row" />
          <span className="hsw-bone-row" />
          <span className="hsw-bone-row" />
        </div>
      ))}
    </>
  );
}

function Card({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note: string | null;
  children: ReactNode;
}) {
  return (
    <section className="hsw-card" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
      {note != null && <p className="hsw-note">{note}</p>}
    </section>
  );
}

/* eslint-disable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role -- a browser may drop a table's own roles once CSS stacks its rows, and the figures would lose their headings (WCAG 2.2 §1.3.1). */
function Table({
  cols,
  children,
  foot,
}: {
  cols: readonly string[];
  children: ReactNode;
  foot?: ReactNode;
}) {
  return (
    <TableOf cols={cols}>
      <tbody role="rowgroup">{children}</tbody>
      {foot != null && <tfoot role="rowgroup">{foot}</tfoot>}
    </TableOf>
  );
}

function TableOf({ cols, children }: { cols: readonly string[]; children: ReactNode }) {
  return (
    <table className="hsw-table" role="table">
      <thead role="rowgroup">
        <tr role="row">
          {cols.map((col) => (
            <th key={col} scope="col" role="columnheader">
              {col}
            </th>
          ))}
        </tr>
      </thead>
      {children}
    </table>
  );
}

function Row({
  cols,
  cells,
  head,
  person = false,
}: {
  cols: readonly string[];
  cells: readonly ReactNode[];
  head?: ReactNode;
  person?: boolean;
}) {
  const [first, ...rest] = cells;

  return (
    <tr role="row" className={person ? 'hsw-person' : undefined}>
      <th scope="row" role="rowheader">
        {head ?? first}
      </th>
      {rest.map((cell, i) => (
        <Figure key={i} label={cols[i + 1] ?? ''}>
          {cell}
        </Figure>
      ))}
    </tr>
  );
}

/** A blank cell stays in the row, so the figures after it keep their own column headings. */
function Figure({ label, children }: { label: string; children: ReactNode }) {
  if (children === '') return <td role="cell" />;

  return (
    <td role="cell">
      <span className="hsw-label" aria-hidden="true">
        {label}
      </span>
      <span className="hsw-figure">{children}</span>
    </td>
  );
}

function SectionRows({ s, x }: { s: Summary; x: SectionRow }) {
  const nobody = nobodyLine(s, x);

  return (
    <tbody role="rowgroup" className="hsw-section">
      <Row cols={COLS.sections} cells={sectionCells(x)} />
      {nobody != null && (
        <tr role="row" className="hsw-person">
          <td role="cell" colSpan={COLS.sections.length}>
            {nobody}
          </td>
        </tr>
      )}
      {x.people.map((p) => (
        <Row
          key={p.name}
          person
          cols={COLS.sections}
          cells={personCells(p)}
          head={
            <>
              <span className="visually-hidden">{x.section} · </span>
              {p.name}
            </>
          }
        />
      ))}
    </tbody>
  );
}
/* eslint-enable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role */

function Empty({ line }: { line: string }) {
  return <p className="hsw-empty">{line}</p>;
}

function NotFired() {
  return (
    <span className="hsw-not-fired">
      <span className="hsw-ring" aria-hidden="true" />
      {NOT_FIRED}
    </span>
  );
}

function Cards({ s }: { s: Summary }) {
  const declined = declinedTable(s);

  return (
    <>
      <Card id="hsw-courses" title={CARD.courses} note={NOTE.courses}>
        <Table cols={COLS.courses}>
          {s.courses.map((c) => (
            <Row
              key={c.course}
              cols={COLS.courses}
              cells={courseCells(c).map((cell) =>
                cell === NOT_FIRED ? <NotFired key={cell} /> : cell,
              )}
            />
          ))}
        </Table>
      </Card>

      <Card id="hsw-sent-back" title={CARD.sentBack} note={NOTE.sentBack}>
        {s.sentBack.length === 0 ? (
          <Empty line={EMPTY.sentBack} />
        ) : (
          <Table cols={COLS.sentBack}>
            {s.sentBack.map((r) => (
              <Row key={r.course} cols={COLS.sentBack} cells={sentBackCells(r)} />
            ))}
          </Table>
        )}
      </Card>

      <Card id="hsw-kitchen" title={CARD.kitchen} note={NOTE.kitchen}>
        {s.kitchen.map((k) => (
          <div key={k.course} className="hsw-course">
            <h3>{k.course}</h3>
            {k.items.length === 0 ? (
              <Empty line={EMPTY.kitchen} />
            ) : (
              <Table cols={COLS.kitchen}>
                {k.items.map((i) => (
                  <Row key={i.item} cols={COLS.kitchen} cells={kitchenCells(i)} />
                ))}
              </Table>
            )}
          </div>
        ))}
      </Card>

      <Card id="hsw-ran-out" title={CARD.ranOut} note={NOTE.ranOut}>
        {s.ranOut.length === 0 ? (
          <Empty line={EMPTY.ranOut} />
        ) : (
          <Table cols={COLS.ranOut}>
            {s.ranOut.map((r) => (
              <Row
                key={`${r.item}-${r.ranOut.at}`}
                cols={COLS.ranOut}
                cells={[
                  r.item,
                  r.course,
                  r.station,
                  markWord(r.ranOut),
                  markWord(r.again),
                  insteadWords(r).map((line) => (
                    <span key={line} className="hsw-line-of">
                      {line}
                    </span>
                  )),
                  r.chosen,
                ]}
              />
            ))}
          </Table>
        )}
      </Card>

      <Card id="hsw-flags" title={CARD.flags} note={flagsNote(s)}>
        {s.flags.length === 0 ? (
          <Empty line={noFlagsLine(s)} />
        ) : (
          <Table cols={COLS.flags}>
            {s.flags.map((f) => (
              <Row key={f.flag} cols={COLS.flags} cells={flagCells(f)} />
            ))}
          </Table>
        )}
      </Card>

      <Card id="hsw-sections" title={CARD.sections} note={sectionsNote(s)}>
        {s.sections.length === 0 ? (
          <Empty line={EMPTY.sections} />
        ) : (
          <TableOf cols={COLS.sections}>
            {s.sections.map((x) => (
              <SectionRows key={x.section} s={s} x={x} />
            ))}
          </TableOf>
        )}
      </Card>

      <Card id="hsw-requests" title={CARD.requests} note={NOTE.requests}>
        {s.requests.length === 0 ? (
          <Empty line={EMPTY.requests} />
        ) : (
          <>
            <Table
              cols={COLS.requests}
              foot={<Row cols={COLS.requests} cells={requestTotal(s.requests)} />}
            >
              {s.requests.map((r) => (
                <Row
                  key={r.kind}
                  cols={COLS.requests}
                  cells={requestCells(r)}
                  head={
                    NOT_BUILT.includes(r.kind) ? (
                      <span className="hsw-kind">
                        {KIND_WORD[r.kind]}
                        <span className="hsw-pill">AC, not yet built</span>
                      </span>
                    ) : undefined
                  }
                />
              ))}
            </Table>
            <div className="hsw-course">
              <h3>{CARD.declined}</h3>
              {s.declined.length === 0 ? (
                <Empty line={EMPTY.declined} />
              ) : (
                <Table cols={declined.cols}>
                  {declined.rows.map((cells) => (
                    <Row key={cells.join()} cols={declined.cols} cells={cells} />
                  ))}
                </Table>
              )}
            </div>
          </>
        )}
      </Card>
    </>
  );
}

/** The row on the event's Overview, once service has ended (`?state=serviceEnded` on the wedding). */
export function HowServiceWentRow() {
  return (
    <section className="desk-block hsw-row" aria-label={TITLE}>
      <ul className="desk-rows">
        <li>
          <Link className="desk-row" to="/demo/how-service-went">
            <IconLead name="reports" />
            <RowWords title={TITLE} lines={[overviewLine(summaryOf('populated'), false)]} />
            <Chevron />
          </Link>
        </li>
      </ul>
    </section>
  );
}
