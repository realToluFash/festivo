import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { type CostLine, money } from './budget.ts';
import { Amount, MarkWord, OpenMark } from './BudgetParts.tsx';
import { budgetAt } from './budgetSample.ts';
import { headlineOf, hoursWords, ratesSample, unratedLine } from './staffRates.ts';
import { STAFF_RATES_WORDS as SW } from './staffRatesWords.ts';
import { STAFF_ERASED } from './staffingErased.ts';

export const STAFF_OPENED = 'Its cost comes from Staff rates, so it takes no rate here.';

/** sc-164881: the Staff row. Not a link: its name opens it, and Staff rates is its own link. */
export function StaffLine({
  line,
  lit,
  focusName,
  onOpen,
}: {
  line: CostLine;
  lit: boolean;
  focusName: boolean;
  onOpen: () => void;
}) {
  const sample = ratesSample();
  const head = headlineOf(sample);
  const unrated = unratedLine(sample, head);
  const name = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (focusName) name.current?.focus();
  }, [focusName]);

  return (
    <div className={lit ? 'bud-named is-on' : 'bud-named'}>
      <div className="desk-row bud-row bud-named-row">
        <span className="desk-row-words">
          <span className="desk-row-title">
            <button
              ref={name}
              type="button"
              className="bud-named-name"
              aria-expanded={false}
              onClick={onOpen}
            >
              {line.name}
            </button>
          </span>
          <span className="desk-row-line">
            {line.erased
              ? STAFF_ERASED.pay
              : SW.staffHours(hoursWords(head.counted), hoursWords(head.scheduled))}
          </span>
          {!line.erased && unrated != null && <span className="desk-row-line">{unrated}</span>}
        </span>
        {line.erased ? (
          <MarkWord mark={<OpenMark />} word={SW.notCountedEnd} />
        ) : (
          <Amount value={money(head.total)} />
        )}
      </div>
      <div className="bud-named-actions">
        <Link
          className="desk-text bud-named-action"
          to={budgetAt(line.erased ? 'staff_rates_erased' : 'staff_rates')}
        >
          {SW.staffRatesLink}
          <Glyph name="chevron" size={16} weight={2.4} />
        </Link>
      </div>
    </div>
  );
}
