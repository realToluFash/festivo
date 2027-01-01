import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { dateLocale } from '../i18n/index.ts';
import { wholeMoney } from '../routes/app/events/budgetArea.ts';
import { figureGroups } from '../routes/app/events/exactMoney.ts';
import type { CostRow, CostsTable as Costs } from '../routes/app/events/reportsCosts.ts';
import { CURRENCY } from './budget.ts';
import { DashedMark, MarkWord, OpenMark } from './BudgetParts.tsx';
import { isLongTable } from './costsTable.ts';
import './whatItCosts.css';

type Money = (amount: string) => string;

/** The table under What it costs (sc-106), stacked where its columns cannot hold a figure whole (sc-220651). */
export function CostsTable({ table, name }: { table: Costs; name: string }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const money: Money = (amount) => wholeMoney(amount, CURRENCY, locale);

  return (
    <div className={isLongTable(table, money) ? 'wic-table is-long' : 'wic-table'}>
      <div className="wic-head" aria-hidden="true">
        <span />
        <span>{t('againstPlan.planned')}</span>
        <span>{t('againstPlan.committed')}</span>
        <span>{t('againstPlan.paid')}</span>
      </div>
      <Rows rows={table.categories} label={t('reportsCosts.title')} money={money} />
      {table.quotes.length > 0 && (
        <>
          <h3 className="wic-sub">{t('againstPlan.across')}</h3>
          <Rows rows={table.quotes} label={t('againstPlan.across')} money={money} />
        </>
      )}
      <div className="wic-row is-total">
        <span className="wic-name">{name}</span>
        <Planned
          planned={table.event.planned}
          notPriced={table.event.notPriced}
          unpriced={false}
          excludes={table.event.excludes}
          money={money}
        />
        <Cell label={t('againstPlan.committed')}>
          <Figure>{money(table.event.committed)}</Figure>
        </Cell>
        <Cell label={t('againstPlan.paid')}>
          <Figure>{money(table.event.paid)}</Figure>
        </Cell>
      </div>
    </div>
  );
}

function Rows({ rows, label, money }: { rows: readonly CostRow[]; label: string; money: Money }) {
  return (
    <ul className="wic-rows" aria-label={label}>
      {rows.map((row) => (
        <li key={row.key}>
          <Row row={row} money={money} />
        </li>
      ))}
    </ul>
  );
}

function Row({ row, money }: { row: CostRow; money: Money }) {
  const { t } = useTranslation();

  return (
    <Link className="wic-row" to={row.to}>
      <span className="wic-name">
        <span>{row.name}</span>
        {row.line != null && <span className="wic-name-line">{row.line}</span>}
      </span>
      {row.planned == null && !row.unpriced && !row.notCounted ? (
        <Cell label={t('againstPlan.planned')}>
          <span className="wic-quiet">{t('againstPlan.nothingPlannedShort')}</span>
        </Cell>
      ) : (
        <Planned
          planned={row.planned}
          notPriced={row.notPriced}
          unpriced={row.unpriced}
          money={money}
        />
      )}
      {row.committed == null || row.paid == null ? (
        <span className="wic-cell is-span">
          <span className="wic-quiet">{t('reportsCosts.plannedOnly')}</span>
        </span>
      ) : (
        <>
          <Cell label={t('againstPlan.committed')}>
            <Figure>{money(row.committed)}</Figure>
          </Cell>
          <Cell label={t('againstPlan.paid')}>
            <Figure>{money(row.paid)}</Figure>
          </Cell>
        </>
      )}
      <Glyph name="chevron" size={16} weight={2.4} className="wic-chev" />
    </Link>
  );
}

function Planned({
  planned,
  notPriced,
  unpriced,
  excludes = false,
  money,
}: Pick<CostRow, 'planned' | 'notPriced' | 'unpriced'> & { excludes?: boolean; money: Money }) {
  const { t } = useTranslation();

  return (
    <Cell label={t('againstPlan.planned')}>
      {unpriced ? (
        <MarkWord mark={<DashedMark />} word={t('budget.notPriced')} />
      ) : planned == null ? (
        <MarkWord mark={<OpenMark />} word={t('budget.notCounted')} />
      ) : (
        <Figure>{money(planned)}</Figure>
      )}
      {notPriced > 0 && !unpriced && (
        <span className="wic-count">{t('budget.notPricedCount', { count: notPriced })}</span>
      )}
      {excludes && <span className="wic-count">{t('budget.excludesStaffPay')}</span>}
    </Cell>
  );
}

/** One figure with its heading: seen beside it when stacked, and always read before it. */
function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="wic-cell">
      <span className="wic-key">{label}</span>
      <span className="wic-value">{children}</span>
    </span>
  );
}

/** Read as one text; drawn in groups of digits, the last one holding the currency. */
function Figure({ children }: { children: string }) {
  return (
    <span className="wic-figure">
      <span className="desk-unseen">{children}</span>
      <span aria-hidden="true">
        {figureGroups(children).map((group, at) => (
          <Fragment key={at}>
            {at > 0 && <wbr />}
            <span className="wic-group">{group}</span>
          </Fragment>
        ))}
      </span>
    </span>
  );
}
