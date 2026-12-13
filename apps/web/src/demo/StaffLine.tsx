import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { TextAction } from '../components/SettingsParts.tsx';
import { type CostLine, money } from './budget.ts';
import { Amount, Opened } from './BudgetParts.tsx';
import { budgetAt } from './budgetSample.ts';
import { BUDGET_WORDS as W } from './budgetWords.ts';
import { headlineOf, hoursWords, ratesSample, unratedLine } from './staffRates.ts';
import { STAFF_RATES_WORDS as SW } from './staffRatesWords.ts';
import './staffLine.css';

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
    <div className={lit ? 'stl is-on' : 'stl'}>
      <div className="desk-row bud-row stl-row">
        <span className="desk-row-words">
          <span className="desk-row-title">
            <button
              ref={name}
              type="button"
              className="stl-name"
              aria-expanded={false}
              onClick={onOpen}
            >
              {line.name}
            </button>
          </span>
          <span className="desk-row-line">
            {SW.staffHours(hoursWords(head.counted), hoursWords(head.scheduled))}
          </span>
          {unrated != null && <span className="desk-row-line">{unrated}</span>}
        </span>
        <Amount value={money(head.total)} />
      </div>
      <div className="stl-actions">
        <Link className="desk-text stl-action" to={budgetAt('staff_rates')}>
          {SW.staffRatesLink}
          <Glyph name="chevron" size={16} weight={2.4} />
        </Link>
      </div>
    </div>
  );
}

/** Opened by its name: no rate, no Save; Cancel and Remove, Remove in ink as the board draws it. */
export function OpenedStaffLine({
  line,
  onCancel,
  onRemove,
}: {
  line: CostLine;
  onCancel: () => void;
  onRemove: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const escape = useRef(onCancel);

  useEffect(() => {
    escape.current = onCancel;
  });

  useEffect(() => {
    cancel.current?.focus();
    const node = box.current;
    if (node == null) return;
    const keys = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      escape.current();
    };
    node.addEventListener('keydown', keys);

    return () => node.removeEventListener('keydown', keys);
  }, []);

  return (
    <Opened>
      <div ref={box} className="bud-opened-cost" role="group" aria-label={line.name}>
        <p className="bud-opened-name">{line.name}</p>
        <p className="desk-note">{STAFF_OPENED}</p>
        <div className="bud-opened-actions">
          <TextAction ref={cancel} label={W.cancel} onClick={onCancel} />
          <TextAction label={W.remove} onClick={onRemove} />
        </div>
      </div>
    </Opened>
  );
}
