import {
  type ApiError,
  type MeasurementSystem,
  type OrganisationEvent,
  type RoomFeature,
  type Seating,
  type SeatingArrangement,
  type SeatingPlan,
  type SeatingRow,
  type SeatingSection,
  type SectionColour,
  type SeatingTable,
  type SeatingWithRow,
  type SeatingWithSeat,
  type SeatingWithTable,
  type SingleSeat,
} from '@soirely/api-client';
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { type RoomStep, type Spot } from './floorHistory.ts';
import { type Placement, type Placing } from './seatingItems.ts';

export type Panel =
  | { kind: 'start' }
  | { kind: 'fromLayout' }
  | { kind: 'room' }
  | { kind: 'layouts' }
  | { kind: 'sectionAdd' }
  | { kind: 'sectionEdit'; id: string }
  | { kind: 'table'; id: string; said?: string }
  | { kind: 'chair'; id: string; seat: number }
  | { kind: 'row'; id: string; said?: string; seat?: number }
  | { kind: 'seat'; id: string; said?: string }
  | { kind: 'feature'; id: string; said?: string };

export type Asking =
  | { kind: 'deletePlan' }
  | { kind: 'deleteSection'; id: string }
  | { kind: 'deleteTable'; id: string }
  | { kind: 'deleteRow'; id: string }
  | { kind: 'deleteSeat'; id: string }
  | { kind: 'deleteItems'; ids: string[] };

/** A room size refused because these tables would sit outside it (sc-4000): they are outlined, the new wall dashed. */
export interface Outside {
  ids: string[];
  side: 'width' | 'length';
  cm: number;
}

export type Placed = SeatingWithTable | SeatingWithRow | SeatingWithSeat;

export interface TableNote {
  id: string;
  line: string;
}

export interface PlanApi {
  event: OrganisationEvent;
  system: MeasurementSystem;
  plan: SeatingPlan | null;
  readOnly: boolean;
  /** The organisation's layouts: seating.manage, and not from outside it (sc-4718). */
  layouts: boolean;
  /** Sends one change once the ones before it have answered; a 412 reloads the plan and says who changed it first. Returns the field's refusal, if any. */
  send: (
    change: () => Promise<Seating | Placed>,
    field?: string,
    refusal?: (error: ApiError) => string | null,
  ) => Promise<string | null>;
  /** The item as the newest answer has it, so a change sent after another carries its version. */
  newest: <
    T extends SeatingPlan | SeatingSection | SeatingTable | SeatingRow | SingleSeat | RoomFeature,
  >(
    item: T,
  ) => T;
  /** Adds or copies a table, a row or a seat: the one saved (a row named by its label), or null with the notice saying why. */
  place: (
    change: () => Promise<Placed>,
  ) => Promise<{ id: string; name: string; seats: number } | null>;
  /** True once deleted; otherwise the notice says why, on the panel the ask was opened from. */
  remove: (change: () => Promise<Seating>, id?: string) => Promise<boolean>;
  adopt: (seating: Seating) => void;
  /** Counts the 412s: a form keyed on it reloads what a colleague saved. */
  reloads: number;
  notice: string | null;
  /** A table's line after a shape change, until the next change saved to that table, a move or a turn among them. */
  note: TableNote | null;
  keepNote: (note: TableNote | null) => void;
  open: (panel: Panel | null) => void;
  ask: (asking: Asking) => void;
  showOutside: (outside: Outside | null) => void;
  /** Moves, turns or resizes as one step, kept on screen until it is saved (sc-5028). */
  arrange: (items: Placement[]) => void;
  /** A size or turn the panel saves on its own path: the step, taken just before it is sent, and recorded once it is saved (sc-5029). */
  panelStep: (kind: SeatingArrangement['kind'], id: string, to: Partial<Spot>) => RoomStep | null;
  record: (step: RoomStep | null) => void;
  /** Add, then a click on the floor places it. */
  startPlacing: (placing: Placing) => void;
}

export function Line({
  children,
  tone = 'quiet',
}: {
  children: ReactNode;
  tone?: 'quiet' | 'ink' | 'big';
}) {
  return <p className={tone === 'quiet' ? 'st-line' : `st-line is-${tone}`}>{children}</p>;
}

export function Said({ children }: { children: ReactNode }) {
  return (
    <p className="st-alert is-amber" role="status">
      <Glyph name="alert" size={15} weight={2.2} />
      <span>{children}</span>
    </p>
  );
}

export function Refused({ children }: { children: ReactNode }) {
  return (
    <p className="st-alert is-red" role="alert">
      <Glyph name="alert" size={15} weight={2.2} />
      <span>{children}</span>
    </p>
  );
}

export function BackHead({
  title,
  line,
  onClose,
}: {
  title: string;
  line?: string;
  onClose?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="st-back-head">
      <div className="st-back-row">
        <h2 data-focus="title" tabIndex={-1}>
          {title}
        </h2>
        {onClose != null && (
          <button
            type="button"
            className="st-icon-button"
            aria-label={t('seating.close')}
            onClick={onClose}
          >
            <Glyph name="clear" size={19} weight={2.2} />
          </button>
        )}
      </div>
      {line != null && <p className="st-line">{line}</p>}
    </div>
  );
}

/** A labelled field that applies on Enter or on leaving it (pm, 7 Nov 2026): a refusal is said beside it and nothing is saved. Esc undoes first, then calls `onLeave` (sc-55937). */
export function Field({
  fieldKey,
  label,
  value,
  unit,
  optional = false,
  hint,
  inputMode = 'text',
  onCommit,
  onLeave,
}: {
  fieldKey: string;
  label: string;
  value: string;
  unit?: string | undefined;
  optional?: boolean;
  hint?: string | undefined;
  inputMode?: 'text' | 'decimal';
  onCommit: (text: string) => Promise<string | null> | string | null;
  onLeave?: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const editing = useRef(false);
  const was = useRef(value);

  useEffect(() => {
    if (was.current === value) return;
    was.current = value;
    if (!editing.current) {
      setDraft(value);
      setError(null);
    }
  }, [value]);

  async function commit(): Promise<void> {
    editing.current = false;
    if (draft === value) {
      setError(null);
      return;
    }
    setError(await onCommit(draft));
  }

  function keys(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      void commit();
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      editing.current = false;
      if (onLeave != null && draft === value && error == null) {
        onLeave();
        return;
      }
      setDraft(value);
      setError(null);
    }
  }

  const told = [error != null && `${id}-error`, hint != null && `${id}-hint`]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="st-field">
      <label htmlFor={id} className="st-label">
        {label}
        {optional && <span className="st-optional">{t('seating.optional')}</span>}
      </label>
      <div className={error == null ? 'st-box' : 'st-box is-wrong'}>
        <input
          id={id}
          data-focus={fieldKey}
          type="text"
          inputMode={inputMode}
          value={draft}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={error != null}
          aria-describedby={told === '' ? undefined : told}
          onChange={(event) => {
            editing.current = true;
            setDraft(event.target.value);
          }}
          onBlur={() => void commit()}
          onKeyDown={keys}
        />
        {unit != null && (
          <span className="st-unit" aria-hidden="true">
            {unit}
          </span>
        )}
      </div>
      {error != null && (
        <p id={`${id}-error`} className="st-field-error">
          <Glyph name="alert" size={15} weight={2.2} />
          <span>{error}</span>
        </p>
      )}
      {hint != null && (
        <p id={`${id}-hint`} className="st-field-hint">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Select({
  fieldKey,
  label,
  value,
  options,
  onPick,
}: {
  fieldKey: string;
  label: string;
  value: string;
  options: readonly { value: string; word: string }[];
  onPick: (value: string) => void;
}) {
  const id = useId();

  return (
    <div className="st-field">
      <label htmlFor={id} className="st-label">
        {label}
      </label>
      <div className="st-box is-select">
        <select
          id={id}
          data-focus={fieldKey}
          value={value}
          onChange={(event) => onPick(event.target.value)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.word}
            </option>
          ))}
        </select>
        <Glyph name="chevdown" size={16} weight={2.3} />
      </div>
    </div>
  );
}

export function Added({ children }: { children: ReactNode }) {
  return (
    <p className="st-added" role="status">
      <Glyph name="tick" size={16} weight={2.4} />
      <span>{children}</span>
    </p>
  );
}

export type ShapeGlyph = 'round' | 'rect' | 'head' | 'cocktail' | 'row' | 'seat1';

export function ShapeTile({ glyph, size = 36 }: { glyph: ShapeGlyph; size?: 32 | 36 }) {
  return (
    <span className={`st-shape-tile is-${size}`} aria-hidden="true">
      <Glyph name={glyph} size={22} weight={1.9} />
    </span>
  );
}

export function Swatch({
  colour,
  size = 20,
}: {
  colour: SectionColour | null;
  size?: 12 | 16 | 20;
}) {
  return (
    <span
      className={
        colour == null ? `st-swatch is-none is-${size}` : `st-swatch is-${colour} is-${size}`
      }
      aria-hidden="true"
    />
  );
}
