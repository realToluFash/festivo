import { useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { MenuTableMoney } from '../routes/app/events/MenuTableMoney.tsx';
import { type CostLine, money } from './budget.ts';
import { Amount, MarkWord, OpenMark } from './BudgetParts.tsx';
import { coursesAt } from './menuCourses.ts';
import {
  type CourseTable,
  type TableRow,
  MW,
  averageSentence,
  captionWhy,
  figuresOf,
  leftOutSentence,
  sampleOf,
  waitingLine,
} from './menuLine.ts';
import '../routes/app/events/menuCostTable.css';
import './menuLine.css';

const MENU = coursesAt('menu');

/** sc-163895: the From the menu row. Not a button: its name opens it, and Open the menu and How it is costed are their own controls. */
export function MenuLine({
  line,
  lit,
  canSet,
  focusName,
  onOpen,
}: {
  line: CostLine;
  lit: boolean;
  canSet: boolean;
  focusName: boolean;
  onOpen: () => void;
}) {
  const [params] = useSearchParams();
  const sample = sampleOf(line);
  const figures = figuresOf(sample);
  const noMenu = figures.tables.length === 0;
  const nobody = figures.coming === 0;
  const [open, setOpen] = useState(params.get('costed') === 'open' && !noMenu && !nobody);
  const name = useRef<HTMLButtonElement>(null);
  const tablesId = useId();
  const average = noMenu || nobody ? null : averageSentence(sample);
  const leftOut = noMenu || nobody ? null : leftOutSentence(sample, figures);

  useEffect(() => {
    if (focusName) name.current?.focus();
  }, [focusName]);

  return (
    <div className={lit ? 'bud-named is-on' : 'bud-named'}>
      <div className="desk-row bud-row bud-named-row">
        <span className="desk-row-words">
          <span className="desk-row-title">
            <button ref={name} type="button" className="bud-named-name" onClick={onOpen}>
              {line.name}
            </button>
          </span>
          <span className="desk-row-line">
            {noMenu ? MW.basis : `${MW.rate} × ${MW.coming(figures.coming)}`}
          </span>
          {nobody && <span className="desk-row-line">{MW.nobody}</span>}
        </span>
        {noMenu ? (
          <span className="mnl-end">
            <MarkWord mark={<OpenMark />} word={MW.noMenu} />
            <Amount value={money(0, sample.currency)} />
          </span>
        ) : (
          <Amount value={money(figures.confirmed, sample.currency)} />
        )}
      </div>
      {average != null && (
        <p className="bud-info mnl-said">
          <Glyph name="info" size={16} weight={2.2} />
          <span>{average}</span>
        </p>
      )}
      {leftOut != null && (
        <p className="mnl-left-out">
          <Glyph name="alert" size={16} weight={2.3} />
          <span>{leftOut}</span>
        </p>
      )}
      <div className="bud-named-actions">
        <Link className="desk-text bud-named-action" to={MENU}>
          {MW.openMenu}
          <Glyph name="chevron" size={16} weight={2.4} />
        </Link>
        {!noMenu && !nobody && (
          <button
            type="button"
            className="desk-text bud-named-action"
            aria-expanded={open}
            aria-controls={tablesId}
            onClick={() => setOpen((now) => !now)}
          >
            {MW.howCosted}
            <Glyph
              name="chevron"
              size={16}
              weight={2.4}
              className={open ? 'mnl-turn is-open' : 'mnl-turn'}
            />
          </button>
        )}
      </div>
      {!noMenu && !nobody && (
        <div id={tablesId} className="mcl-tables" hidden={!open}>
          {open && (
            <>
              {figures.tables.map((table) => (
                <CourseTableView
                  key={table.name}
                  table={table}
                  canSet={canSet}
                  currency={sample.currency}
                />
              ))}
              {waitingLine(sample.waiting) != null && (
                <p className="desk-note">{waitingLine(sample.waiting)}</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function CourseTableView({
  table,
  canSet,
  currency,
}: {
  table: CourseTable;
  canSet: boolean;
  currency: string | undefined;
}) {
  const why = captionWhy(table);
  const children = !table.average.priced && table.average.why === 'children';

  return (
    <table className="mcl-table">
      <caption>
        <span className="mcl-course">{table.name}</span>
        {why != null && (
          <span className="mcl-why">
            {why}
            {children && (
              <>
                {' '}
                <Link className="desk-text bud-named-action" to={MENU}>
                  {MW.openMenu}
                  <Glyph name="chevron" size={16} weight={2.4} />
                </Link>
              </>
            )}
          </span>
        )}
      </caption>
      <thead>
        <tr>
          <th scope="col">{MW.dish}</th>
          <th scope="col">{MW.guests}</th>
          <th scope="col">{MW.cost}</th>
          <th scope="col">{MW.subtotal}</th>
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, index) => (
          <Row
            key={`${row.kind}-${row.name}-${index}`}
            row={row}
            canSet={canSet}
            currency={currency}
          />
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{MW.subtotalFor(table.name)}</th>
          <td>{table.guests}</td>
          <td />
          <td>
            <MenuTableMoney value={money(table.subtotal, currency)} />
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

function Row({
  row,
  canSet,
  currency,
}: {
  row: TableRow;
  canSet: boolean;
  currency: string | undefined;
}) {
  if (row.kind === 'group')
    return (
      <tr className="mcl-group">
        <th colSpan={4} scope="colgroup">
          {row.name}
        </th>
      </tr>
    );
  if (row.kind === 'head')
    return (
      <tr className="mcl-head">
        <th scope="row">{row.name}</th>
        <td />
        <td />
        <td />
      </tr>
    );
  const atAverage = row.kind === 'kitchen' || row.kind === 'average';

  return (
    <tr className={row.kind === 'variant' ? 'mcl-variant' : undefined}>
      <th scope="row">{row.name}</th>
      <td>{row.guests}</td>
      {row.kind === 'skipped' ? (
        <td colSpan={2} className="mcl-quiet">
          {MW.noCost}
        </td>
      ) : row.unpriced === true ? (
        <td colSpan={2} className="mcl-quiet">
          {atAverage ? MW.noAverage : MW.noCostYet}{' '}
          {!atAverage && canSet && (
            <Link className="desk-text bud-named-action" to={MENU}>
              {MW.setCost}
            </Link>
          )}
        </td>
      ) : (
        <>
          <td>
            <MenuTableMoney value={money(Math.round(row.cost ?? 0), currency)} />
            {atAverage && <span className="mcl-under">{MW.theAverage}</span>}
          </td>
          <td>
            <MenuTableMoney value={money(row.subtotal ?? 0, currency)} />
          </td>
        </>
      )}
    </tr>
  );
}
