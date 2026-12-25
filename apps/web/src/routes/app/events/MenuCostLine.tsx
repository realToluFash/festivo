import type {
  BudgetLine,
  BudgetMenu,
  BudgetMenuAtAverage,
  BudgetMenuCourse,
} from '@soirely/api-client';
import { numberFormat } from '@soirely/domain';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Glyph } from '../../../components/Glyph.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { minorMoney } from './budgetArea.ts';
import {
  averageSentence,
  captionWhy,
  courseGuests,
  leftOutSentence,
  menuPath,
} from './menuCostLine.ts';
import { MenuTableMoney } from './MenuTableMoney.tsx';
import { Amount } from './QuoteParts.tsx';
import './menuCostLine.css';
import './menuCostTable.css';

/** sc-163895: the From the menu row, as the Staff row is built. Not a button: its name opens it, and Open the menu and How it is costed are their own controls. */
export function MenuCostLine({
  eventId,
  line,
  menu,
  currency,
  lit,
  canSet,
  onOpen,
}: {
  eventId: string;
  line: BudgetLine;
  menu: BudgetMenu;
  currency: string;
  lit: boolean;
  canSet: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const noMenu = !menu.hasMenu;
  const coming = line.quantity.count;
  const nobody = !noMenu && coming === 0;
  const [open, setOpen] = useState(false);
  const tablesId = useId();
  const average = noMenu || nobody ? null : averageSentence(t, menu, locale);
  const leftOut = noMenu || nobody ? null : leftOutSentence(t, menu, locale);

  return (
    <div className={lit ? 'bt-named is-on' : 'bt-named'}>
      <div className="desk-row bt-row bt-named-row">
        <span className="desk-row-words">
          <span className="desk-row-title">
            <button type="button" className="bt-named-name" aria-expanded={false} onClick={onOpen}>
              {line.label}
            </button>
          </span>
          <span className="desk-row-line">
            {noMenu
              ? t('budgetMenu.basis')
              : t('budgetMenu.rateLine', {
                  count: coming,
                  shown: numberFormat(locale).format(coming),
                })}
          </span>
          {nobody && <span className="desk-row-line">{t('budget.reason.none_accepted')}</span>}
        </span>
        {noMenu ? (
          <span className="mcl-end">
            <span className="bt-mark-word">
              <span className="bt-open" aria-hidden="true" />
              {t('budgetMenu.noMenu')}
            </span>
            <Amount value={minorMoney('0', currency, locale)} />
          </span>
        ) : (
          <Amount value={minorMoney(line.cost?.confirmed ?? '0', currency, locale)} />
        )}
      </div>
      {average != null && (
        <p className="mcl-said">
          <Glyph name="info" size={16} weight={2.2} />
          <span>{average}</span>
        </p>
      )}
      {leftOut != null && (
        <p className="mcl-left-out">
          <Glyph name="alert" size={16} weight={2.3} />
          <span>{leftOut}</span>
        </p>
      )}
      <div className="bt-named-actions">
        <Link className="desk-text bt-named-action" to={menuPath(eventId)}>
          {t('budgetMenu.openMenu')}
          <Glyph name="chevron" size={16} weight={2.4} />
        </Link>
        {!noMenu && !nobody && (
          <button
            type="button"
            className="desk-text bt-named-action"
            aria-expanded={open}
            aria-controls={tablesId}
            onClick={() => setOpen((now) => !now)}
          >
            {t('budgetMenu.howCosted')}
            <Glyph
              name="chevron"
              size={16}
              weight={2.4}
              className={open ? 'mcl-turn is-open' : 'mcl-turn'}
            />
          </button>
        )}
      </div>
      {!noMenu && !nobody && (
        <div id={tablesId} className="mcl-tables" hidden={!open}>
          {open && (
            <>
              {menu.courses.map((course) => (
                <CourseTable
                  key={course.id}
                  eventId={eventId}
                  course={course}
                  currency={currency}
                  canSet={canSet}
                />
              ))}
              {menu.notCounted.waiting > 0 && (
                <p className="desk-note">
                  {t('budgetMenu.waitingLine', { count: menu.notCounted.waiting })}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function CourseTable({
  eventId,
  course,
  currency,
  canSet,
}: {
  eventId: string;
  course: BudgetMenuCourse;
  currency: string;
  canSet: boolean;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const why = captionWhy(t, course, locale);
  const money = (amount: string) => minorMoney(amount, currency, locale);
  const count = (n: number) => numberFormat(locale).format(n);
  const priced = course.average != null;
  const four = (
    [
      ['budgetMenu.notChosen', course.notChosen],
      ['budgetMenu.needsHost', course.needsHost],
      ['budgetMenu.menuChanged', course.menuChanged],
      ['budgetMenu.notNamed', course.notNamed],
    ] as const
  ).filter(([, one]) => one.guests > 0);
  const atAverage = (name: string, one: BudgetMenuAtAverage) => (
    <tr key={name}>
      <th scope="row">{name}</th>
      <td>{count(one.guests)}</td>
      {priced && one.subtotal != null ? (
        <>
          <td>
            <MenuTableMoney value={money(course.average ?? '0')} />
            <span className="mcl-under">{t('budgetMenu.theAverage')}</span>
          </td>
          <td>
            <MenuTableMoney value={money(one.subtotal)} />
          </td>
        </>
      ) : (
        <td colSpan={2} className="mcl-quiet">
          {t('budgetMenu.noAverage')}
        </td>
      )}
    </tr>
  );

  return (
    <table className="mcl-table">
      <caption>
        <span className="mcl-course">{course.name}</span>
        {why != null && (
          <span className="mcl-why">
            {why}
            {course.noneForEveryone && (
              <>
                {' '}
                <Link className="desk-text bt-named-action" to={menuPath(eventId)}>
                  {t('budgetMenu.openMenu')}
                  <Glyph name="chevron" size={16} weight={2.4} />
                </Link>
              </>
            )}
          </span>
        )}
      </caption>
      <thead>
        <tr>
          <th scope="col">{t('budgetMenu.dish')}</th>
          <th scope="col">{t('budgetMenu.guests')}</th>
          <th scope="col">{t('budgetMenu.cost')}</th>
          <th scope="col">{t('budgetMenu.subtotal')}</th>
        </tr>
      </thead>
      <tbody>
        {course.rows.map((row) =>
          row.guests == null ? (
            <tr key={row.id} className="mcl-head">
              <th scope="row">{row.name}</th>
              <td />
              <td />
              <td />
            </tr>
          ) : (
            <tr key={row.id} className={row.kind === 'variant' ? 'mcl-variant' : undefined}>
              <th scope="row">{row.name}</th>
              <td>{count(row.guests)}</td>
              {row.cost == null || row.subtotal == null ? (
                <td colSpan={2} className="mcl-quiet">
                  {t('budgetMenu.noCostYet')}{' '}
                  {canSet && (
                    <Link
                      className="desk-text bt-named-action"
                      to={menuPath(eventId)}
                      state={{
                        costOf: row.dishId,
                        variantOf: row.kind === 'variant' ? row.id : undefined,
                      }}
                    >
                      {t('budgetMenu.setCost')}
                    </Link>
                  )}
                </td>
              ) : (
                <>
                  <td>
                    <MenuTableMoney value={money(row.cost)} />
                  </td>
                  <td>
                    <MenuTableMoney value={money(row.subtotal)} />
                  </td>
                </>
              )}
            </tr>
          ),
        )}
        {course.kitchen.guests > 0 && atAverage(t('seePicks.kitchen'), course.kitchen)}
        {course.skipped > 0 && (
          <tr>
            <th scope="row">{t('budgetMenu.skipped')}</th>
            <td>{count(course.skipped)}</td>
            <td colSpan={2} className="mcl-quiet">
              {t('budgetMenu.noCost')}
            </td>
          </tr>
        )}
        {four.length > 0 && priced && (
          <tr className="mcl-group">
            <th colSpan={4} scope="colgroup">
              {t('budgetMenu.atAverage')}
            </th>
          </tr>
        )}
        {four.map(([key, one]) => atAverage(t(key), one))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{t('budgetMenu.subtotalFor', { course: course.name })}</th>
          <td>{count(courseGuests(course))}</td>
          <td />
          <td>
            <MenuTableMoney value={money(course.subtotal)} />
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
