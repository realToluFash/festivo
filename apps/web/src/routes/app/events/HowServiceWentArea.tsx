import { ApiError, type OrganisationEvent } from '@soirely/api-client';
import {
  type HowServiceWentRead,
  type WentCard,
  type WentCells,
  type WentWords,
  courseCells,
  declinedTable,
  flagCells,
  formatEventWeekday,
  kitchenCells,
  noFlagsLine,
  nobodyWorked,
  ranOutCells,
  requestCells,
  requestTotal,
  sectionRows,
  sentBackCells,
  wentColumns,
  wentHeader,
} from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { useHandOver } from '../../../layers.ts';
import { wentWords } from './howServiceWentWords.ts';
import { saveSheet } from './kitchenSheet.ts';
import { MovedHere } from './MovedHere.tsx';
import '../../../components/eventPage.css';
import '../../../components/eventsDesk.css';
import './howServiceWent.css';

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; read: HowServiceWentRead };

type Download = { kind: 'idle' | 'working' | 'failed' } | { kind: 'done'; name: string };

const FILES = 8;

/** The night's figures once service has ended (sc-4029); `notYet` stands in until it has. */
export function HowServiceWentArea({
  event,
  notYet,
}: {
  event: OrganisationEvent;
  notYet: ReactNode;
}) {
  const { t } = useTranslation();
  const { bell } = useDeskTop();
  const words = wentWords(t, event.timeZone);
  const [load, setLoad] = useState<Load | { kind: 'notYet' }>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [download, setDownload] = useState<Download>({ kind: 'idle' });
  const heading = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const handOver = useHandOver();

  usePageTitle(pageTitle(t, [t('howServiceWent.title'), event.name]));

  useEffect(() => {
    let current = true;

    api.howServiceWent(event.id).then(
      (read) => current && setLoad({ kind: 'loaded', read }),
      (error: unknown) =>
        current &&
        setLoad({
          kind: error instanceof ApiError && error.is('service_not_ended') ? 'notYet' : 'failed',
        }),
    );

    return () => {
      current = false;
    };
  }, [event.id, attempt]);

  if (load.kind === 'notYet') return notYet;

  const unavailable = load.kind !== 'loaded' || download.kind === 'working';

  async function save(): Promise<void> {
    if (unavailable) return;
    setDownload({ kind: 'working' });

    try {
      const { name, bytes } = await api.howServiceWentCsv(event.id);
      const saved = name ?? 'how-service-went.zip';

      saveSheet(bytes, saved, 'application/zip');
      setDownload({ kind: 'done', name: saved });
    } catch {
      setDownload({ kind: 'failed' });
    }
  }

  return (
    <div className="desk ev desk-page ev-page went">
      <div className="ev-wide went-page">
        <header className="went-head">
          <div className="ev-crumb-row">
            <Link className="went-back" to={`/app/events/${encodeURIComponent(event.id)}`}>
              <Glyph name="back" size={16} weight={2.4} />
              {t('howServiceWent.back')}
            </Link>
            {bell}
          </div>
          <MovedHere />
          <div className="went-head-row">
            <div className="went-head-words">
              <h1 ref={heading} className="went-title" tabIndex={-1}>
                {t('howServiceWent.title')}
              </h1>
              <p className="went-meta">
                {t('howServiceWent.eventLine', {
                  event: event.name,
                  day: formatEventWeekday(event.startsAt, event.timeZone, words.locale),
                })}
              </p>
              {load.kind === 'loaded' && (
                <p className="went-line">{wentHeader(load.read, words)}</p>
              )}
              {load.kind === 'loaded' && load.read.staffErased && (
                <p className="went-gone">{t('howServiceWent.staffErased')}</p>
              )}
            </div>
            <button
              ref={button}
              type="button"
              className="button went-download"
              aria-disabled={unavailable || undefined}
              onClick={() => void save()}
            >
              {t('howServiceWent.download')}
            </button>
          </div>
          <div className="went-said">
            <p role="status" aria-live="polite">
              {download.kind === 'done' &&
                t('howServiceWent.downloaded', { name: download.name, count: FILES })}
              {download.kind === 'failed' && t('howServiceWent.notDownloaded')}
            </p>
            {download.kind === 'failed' && (
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  handOver(() => button.current);
                  void save();
                }}
              >
                {t('howServiceWent.tryAgain')}
              </button>
            )}
          </div>
        </header>
        {load.kind === 'loading' && <Loading line={t('howServiceWent.loading')} />}
        {load.kind === 'failed' && (
          <div className="went-failed" role="alert">
            <p className="went-failed-line">{t('howServiceWent.failed')}</p>
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                handOver(() => heading.current);
                setLoad({ kind: 'loading' });
                setAttempt((n) => n + 1);
              }}
            >
              {t('howServiceWent.tryAgain')}
            </button>
          </div>
        )}
        {load.kind === 'loaded' && <Cards read={load.read} words={words} />}
      </div>
    </div>
  );
}

function Loading({ line }: { line: string }) {
  return (
    <>
      <p className="went-loading" role="status">
        {line}
      </p>
      {[0, 1, 2].map((n) => (
        <div key={n} className="went-card went-bone" aria-hidden="true">
          <span className="went-bone-title" />
          <span className="went-bone-row" />
          <span className="went-bone-row" />
          <span className="went-bone-row" />
        </div>
      ))}
    </>
  );
}

function Card({
  id,
  words,
  noted = true,
  children,
}: {
  id: Exclude<WentCard, 'declined'>;
  words: WentWords;
  noted?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="went-card" aria-labelledby={`went-${id}`}>
      <h2 id={`went-${id}`}>{words.say(`card.${id}`)}</h2>
      {children}
      {noted && <p className="went-note">{words.say(`note.${id}`)}</p>}
    </section>
  );
}

/* eslint-disable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role -- a browser may drop a table's own roles once CSS stacks its rows, and the figures would lose their headings (WCAG 2.2 §1.3.1). */
function Columns({ columns }: { columns: readonly string[] }) {
  return (
    <thead role="rowgroup">
      <tr role="row">
        {columns.map((column) => (
          <th key={column} scope="col" role="columnheader">
            {column}
          </th>
        ))}
      </tr>
    </thead>
  );
}

function Row({
  columns,
  cells,
  inside,
  notFired = false,
}: {
  columns: readonly string[];
  cells: WentCells;
  inside?: string;
  notFired?: boolean;
}) {
  const [first, ...rest] = cells;

  return (
    <tr role="row" className={inside == null ? undefined : 'went-person'}>
      <th scope="row" role="rowheader">
        {inside != null && <span className="visually-hidden">{inside} · </span>}
        {first}
      </th>
      {rest.map((cell, at) => (
        <Figure
          key={at}
          column={columns[at + 1] ?? ''}
          cell={cell}
          notFired={at === 0 && notFired}
        />
      ))}
    </tr>
  );
}

/** A blank cell stays in the row, so the figures after it keep their own column headings. */
function Figure({
  column,
  cell,
  notFired,
}: {
  column: string;
  cell: WentCells[number];
  notFired: boolean;
}) {
  if (cell === '') return <td role="cell" />;

  return (
    <td role="cell">
      <span className="went-label" aria-hidden="true">
        {column}
      </span>
      <span className="went-figure">
        {notFired ? (
          <span className="went-not-fired">
            <span className="went-ring" aria-hidden="true" />
            <span>{cell}</span>
          </span>
        ) : typeof cell === 'string' ? (
          cell
        ) : (
          cell.map((line) => (
            <span key={line} className="went-line-of">
              {line}
            </span>
          ))
        )}
      </span>
    </td>
  );
}

/** A card's table, or the line it says with no rows. */
function Table({
  card,
  rows,
  words,
  columns = wentColumns(card, words),
  empty = words.say(`empty.${card}`),
  total,
}: {
  card: WentCard;
  rows: readonly WentCells[];
  words: WentWords;
  columns?: readonly string[];
  empty?: string;
  total?: WentCells;
}) {
  if (rows.length === 0) return <p className="went-empty">{empty}</p>;

  return (
    <table className="went-table" role="table">
      <Columns columns={columns} />
      <tbody role="rowgroup">
        {rows.map((cells, at) => (
          <Row key={at} columns={columns} cells={cells} />
        ))}
      </tbody>
      {total != null && (
        <tfoot role="rowgroup">
          <Row columns={columns} cells={total} />
        </tfoot>
      )}
    </table>
  );
}

function Cards({ read, words }: { read: HowServiceWentRead; words: WentWords }) {
  const declined = declinedTable(read, words);
  const courseColumns = wentColumns('courses', words);

  return (
    <>
      <Card id="courses" words={words}>
        <table className="went-table" role="table">
          <Columns columns={courseColumns} />
          <tbody role="rowgroup">
            {read.courses.map((course) => (
              <Row
                key={course.id}
                columns={courseColumns}
                cells={courseCells(course, words)}
                notFired={course.firedAt == null}
              />
            ))}
          </tbody>
        </table>
      </Card>
      <Card id="sentBack" words={words}>
        <Table card="sentBack" rows={read.sentBack.map(sentBackCells)} words={words} />
      </Card>
      <Card id="kitchen" words={words}>
        {read.kitchen.map(({ course, items }) => (
          <div key={course.id} className="went-course">
            <h3>{course.name}</h3>
            <Table
              card="kitchen"
              rows={items.map((item) => kitchenCells(item, words))}
              words={words}
            />
          </div>
        ))}
      </Card>
      <Card id="ranOut" words={words}>
        <Table
          card="ranOut"
          rows={read.ranOut.map((row) => ranOutCells(row, words))}
          words={words}
        />
      </Card>
      <Card id="flags" words={words} noted={!read.guestsErased}>
        <Table
          card="flags"
          rows={read.flags.map((flag) => flagCells(flag, words))}
          words={words}
          empty={noFlagsLine(read, words)}
        />
      </Card>
      <Card id="sections" words={words} noted={!read.staffErased}>
        <Sections read={read} words={words} />
      </Card>
      <Card id="requests" words={words}>
        <Table
          card="requests"
          rows={read.requests.map((row) => requestCells(row, words))}
          total={requestTotal(read.requests, words)}
          words={words}
        />
        {read.requests.length > 0 && (
          <div className="went-course">
            <h3>{words.say('card.declined')}</h3>
            <Table card="declined" columns={declined.columns} rows={declined.rows} words={words} />
          </div>
        )}
      </Card>
    </>
  );
}

function Sections({ read, words }: { read: HowServiceWentRead; words: WentWords }) {
  if (read.sections.length === 0)
    return <p className="went-empty">{words.say('empty.sections')}</p>;

  const columns = wentColumns('sections', words);

  return (
    <table className="went-table" role="table">
      <Columns columns={columns} />
      {read.sections.map((section) => {
        const { id, row, people } = sectionRows(section, words);

        return (
          <tbody key={id} role="rowgroup">
            <Row columns={columns} cells={row} />
            {nobodyWorked(read, section) && (
              <tr role="row" className="went-person">
                <td role="cell" colSpan={row.length}>
                  {words.say('empty.nobodyOnSection')}
                </td>
              </tr>
            )}
            {people.map((cells, at) => (
              <Row key={at} columns={columns} cells={cells} inside={String(row[0])} />
            ))}
          </tbody>
        );
      })}
    </table>
  );
}
/* eslint-enable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role */
