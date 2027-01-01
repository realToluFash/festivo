import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Glyph } from '../../../components/Glyph.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { NotCounted } from './BudgetArea.tsx';
import { wholeMoney } from './budgetArea.ts';
import { figureGroups } from './exactMoney.ts';
import { type CostRow, type CostsTable as Costs, isLongTable } from './reportsCosts.ts';
import './budget.css';
import './costsTable.css';

type Money = (amount: string) => string;

/** The table under What it costs (sc-106), stacked where its columns cannot hold a figure whole (sc-220651). */
export function CostsTable({
  table,
  name,
  currency,
}: {
  table: Costs;
  name: string;
  currency: string;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const money: Money = (amount) => wholeMoney(amount, currency, locale);

  return (
    <div className={isLongTable(table, money) ? 'rc-table is-long' : 'rc-table'}>
      <div className="rc-head" aria-hidden="true">
        <span />
        <span>{t('againstPlan.planned')}</span>
        <span>{t('againstPlan.committed')}</span>
        <span>{t('againstPlan.paid')}</span>
      </div>
      <Rows rows={table.categories} label={t('reportsCosts.title')} money={money} />
      {table.quotes.length > 0 && (
        <>
          <h3 className="rc-sub">{t('againstPlan.across')}</h3>
          <Rows rows={table.quotes} label={t('againstPlan.across')} money={money} />
        </>
      )}
      <div className="rc-row is-total">
        <span className="rc-name">{name}</span>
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
    <ul className="rc-rows" aria-label={label}>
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
    <Link className="rc-row" to={row.to}>
      <span className="rc-name">
        <span>{row.name}</span>
        {row.line != null && <span className="rc-name-line">{row.line}</span>}
      </span>
      {row.planned == null && !row.unpriced && !row.notCounted ? (
        <Cell label={t('againstPlan.planned')}>
          <span className="rc-quiet">{t('againstPlan.nothingPlannedShort')}</span>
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
        <span className="rc-cell is-span">
          <span className="rc-quiet">{t('reportsCosts.plannedOnly')}</span>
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
      <Glyph name="chevron" size={16} weight={2.4} className="rc-chev" />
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
        <span className="bt-mark-word">
          <span className="bt-dashed" aria-hidden="true" />
          {t('budget.notPriced')}
        </span>
      ) : planned == null ? (
        <NotCounted />
      ) : (
        <Figure>{money(planned)}</Figure>
      )}
      {notPriced > 0 && !unpriced && (
        <span className="rc-count">{t('budget.notPricedCount', { count: notPriced })}</span>
      )}
      {excludes && <span className="rc-count">{t('budget.excludesStaffPay')}</span>}
    </Cell>
  );
}

/** One figure with its heading: seen beside it when stacked, and always read before it. */
function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="rc-cell">
      <span className="rc-key">{label}</span>
      <span className="rc-value">{children}</span>
    </span>
  );
}

/** Read as one text; drawn in groups of digits, the last one holding the currency. */
function Figure({ children }: { children: string }) {
  return (
    <span className="rc-figure">
      <span className="desk-unseen">{children}</span>
      <span aria-hidden="true">
        {figureGroups(children).map((group, at) => (
          <Fragment key={at}>
            {at > 0 && <wbr />}
            <span className="rc-group">{group}</span>
          </Fragment>
        ))}
      </span>
    </span>
  );
}
