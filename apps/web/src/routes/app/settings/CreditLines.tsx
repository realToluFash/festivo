import type { CreditLine } from '@soirely/api-client';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Glyph } from '../../../components/Glyph.tsx';
import { CARD_LINES, lineDate, lineWords, signedCredits } from './creditLines.ts';
import './creditLines.css';

export const CREDIT_ENTRIES_PATH = '/app/settings/plan-and-billing/credits';

/** Date, what it is, and the amount aligned to the end (sc-99054), as the web demo's Credits.tsx draws a ledger line. */
export function LedgerRows({
  lines,
  timeZone,
  locale,
  dropped,
  firstAdded,
}: {
  lines: readonly CreditLine[];
  timeZone: string;
  locale: string;
  dropped?: string | null;
  firstAdded?: number | null;
}) {
  const { t } = useTranslation();

  return (
    <ul className="desk-rows cl-ledger">
      {lines.map((line, index) => (
        <li
          key={line.key}
          className={line.key === dropped ? 'cl-entry is-new' : 'cl-entry'}
          tabIndex={index === firstAdded ? -1 : undefined}
        >
          <span className="cl-entry-day">{lineDate(line.at, timeZone, locale)}</span>
          <span className="cl-entry-words">{lineWords(line, t)}</span>
          <span className="cl-entry-amount">{signedCredits(line.credits, locale)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Under the balance: the last 10 lines, and All credit entries only when there are more. No entry at all draws nothing. */
export function CardLedger({
  lines,
  more,
  timeZone,
  locale,
  dropped,
}: {
  lines: readonly CreditLine[];
  more: boolean;
  timeZone: string;
  locale: string;
  dropped: string | null;
}) {
  const { t } = useTranslation();
  if (lines.length === 0) return null;

  return (
    <>
      <h3 className="cl-sub">{t('planAndBilling.entries.recent')}</h3>
      <LedgerRows
        lines={lines.slice(0, CARD_LINES)}
        timeZone={timeZone}
        locale={locale}
        dropped={dropped}
      />
      {more && (
        <Link className="desk-text cl-all" to={CREDIT_ENTRIES_PATH} state={{ fromBilling: true }}>
          {t('planAndBilling.entries.all')}
          <Glyph name="chevron" size={16} weight={2.4} />
        </Link>
      )}
    </>
  );
}

export function LedgerBones({ rows }: { rows: number }) {
  return (
    <ul className="desk-rows cl-ledger" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className="cl-entry is-bones">
          <span className="desk-sunk is-line b1" />
          <span className={`desk-sunk is-line b${String((index % 3) + 1)}`} />
          <span className="desk-sunk is-line cl-bone-amount" />
        </li>
      ))}
    </ul>
  );
}
