import { Fragment, type RefObject, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import type { Pair } from './budgetArea.ts';
import { figureGroups } from './exactMoney.ts';
import { figureBand, figurePieces } from './figurePieces.ts';
import './cardFigure.css';

export function MoneyField({
  label,
  value,
  onChange,
  sign,
  unit,
  help,
  error,
  inputRef,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  sign: string;
  unit?: string;
  help?: string;
  error?: string | null;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const told = [
    unit == null ? null : `${id}-unit`,
    help == null ? null : `${id}-help`,
    error == null ? null : `${id}-error`,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="desk-field bt-money">
      <label htmlFor={id} className="desk-label">
        {label}
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <span className="bt-symbol" aria-hidden="true">
          {sign}
        </span>
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="decimal"
          value={value}
          spellCheck={false}
          aria-invalid={error != null}
          aria-describedby={told === '' ? undefined : told}
          onChange={(event) => onChange(event.target.value)}
        />
        {unit != null && (
          <span id={`${id}-unit`} className="bt-unit">
            {unit}
          </span>
        )}
      </div>
      {help != null && (
        <p id={`${id}-help`} className="desk-help">
          {help}
        </p>
      )}
      {error != null && (
        <p id={`${id}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}

/** A card's large amount (sc-215667): a range breaks between its two amounts, and a figure only between groups of digits, once it is at its smallest. */
export function CardFigure({ figure, washed = false }: { figure: string; washed?: boolean }) {
  const { t } = useTranslation();
  const pieces = figurePieces(t, figure);

  return (
    <p className={washed ? 'bt-figure is-washed' : 'bt-figure'}>
      <span className="desk-unseen">{figure}</span>
      <span className={`bt-figure-size ${figureBand(pieces)}`} aria-hidden="true">
        {pieces.map((piece, index) => (
          <Fragment key={index}>
            {index > 0 && ' '}
            <span className="bt-figure-piece">
              {figureGroups(piece).map((group, at) => (
                <Fragment key={at}>
                  {at > 0 && <wbr />}
                  <span className="bt-figure-group">{group}</span>
                </Fragment>
              ))}
            </span>
          </Fragment>
        ))}
      </span>
    </p>
  );
}

/** Budget's figure pairs under a card's figure, as Budget, Against plan and Reports draw them. */
export function Pairs({ pairs, washed = false }: { pairs: readonly Pair[]; washed?: boolean }) {
  return (
    <dl className={washed ? 'bt-pairs is-washed' : 'bt-pairs'}>
      {pairs.map((one) => (
        <div key={one.label} className="bt-pair">
          <dt>{one.label}</dt>
          <dd className="bt-pair-figure">{one.figure}</dd>
          {one.sub !== '' && <dd className="bt-pair-sub">{one.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}
