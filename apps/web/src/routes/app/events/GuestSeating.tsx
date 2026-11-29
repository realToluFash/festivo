import { ApiError, type Guest, type SeatingMove, type SeatingPlan } from '@soirely/api-client';
import { listFormat } from '@soirely/domain';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Dialog, TextAction } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import {
  type SeatedResult,
  chairOfGuest,
  goingLine,
  preview,
  seatLong,
  tableOptions,
} from './guestSeating.ts';
import './guestGroups.css';
import './guestSeating.css';

const BLUR_MS = 150;

/** The Unseated chip, last in the filter row, and the sort. */
export function SeatTools({
  unseated,
  on,
  onUnseated,
  sort,
  onSort,
}: {
  unseated: number;
  on: boolean;
  onUnseated: () => void;
  sort: 'name' | 'table';
  onSort: (sort: 'name' | 'table') => void;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <div className="gst-tools">
      <div className="gs-chips gs-filters">
        <button
          type="button"
          className={on ? 'gs-chip is-on' : 'gs-chip'}
          aria-pressed={on}
          aria-label={t('guestSeating.unseatedCount', { count: unseated })}
          data-focus="unseated"
          onClick={onUnseated}
        >
          {on && <Glyph name="tick" size={16} weight={2.6} />}
          <span className="gs-chip-word">{t('guestSeating.unseated')}</span>
          <span className="gst-badge" aria-hidden="true">
            {t('seating.trayCount', { n: unseated })}
          </span>
        </button>
      </div>
      <div className="gst-sort">
        <label htmlFor={id} className="desk-label">
          {t('guestSeating.sortBy')}
        </label>
        <div className="desk-box">
          <select
            id={id}
            className="gst-select"
            value={sort}
            onChange={(change) => onSort(change.target.value === 'table' ? 'table' : 'name')}
          >
            <option value="name">{t('guestSeating.sortName')}</option>
            <option value="table">{t('guestSeating.column')}</option>
          </select>
        </div>
      </div>
    </div>
  );
}

/** Assign table's one line, a shape and words, with Close and its one Undo. */
export function SeatResultLine({
  result,
  undo,
  onUndo,
  onClose,
}: {
  result: SeatedResult;
  undo: boolean;
  onUndo: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className={`gm-line gst-line is-${result.tone}`}>
      <span className={result.tone === 'done' ? 'gst-dot' : 'gst-square'} aria-hidden="true" />
      <p>
        {result.words.map((words) => (
          <span key={words}>{words}</span>
        ))}
      </p>
      <div className="gst-line-actions">
        <TextAction label={t('guestSeating.close')} onClick={onClose} />
        {undo && (
          <button type="button" className="gs-pill is-secondary" onClick={onUndo}>
            {t('toast.undo')}
          </button>
        )}
      </div>
    </div>
  );
}

/** Assign a table: an APG combobox over the plan as it is now, so a table that fills or goes leaves the list. */
export function SeatChooser({
  guests,
  plan,
  order,
  onCancel,
  onAssign,
}: {
  guests: readonly Guest[];
  plan: SeatingPlan;
  /** The selected guests, in the order they were selected. */
  order: readonly string[];
  onCancel: () => void;
  onAssign: (table: { id: string; name: string }, freeWhenChosen: number) => Promise<void>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const blurred = useRef<number | undefined>(undefined);
  const sending = useRef(false);
  const [typed, setTyped] = useState('');
  const [chosen, setChosen] = useState<{ id: string; name: string; free: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const options = tableOptions(plan, chosen == null ? typed : '');
  const at = Math.min(active, Math.max(0, options.length - 1));
  const full = tableOptions(plan, '').length === 0;
  const emptyWords = full
    ? t('guestSeating.everyFull')
    : t('guestSeating.noMatch', { typed: typed.trim() });
  const now =
    chosen == null ? null : (tableOptions(plan, '').find((one) => one.id === chosen.id)?.free ?? 0);
  const before = chosen == null ? null : preview(t, guests, plan, order, chosen.id);

  useEffect(() => () => window.clearTimeout(blurred.current), []);

  function choose(one: (typeof options)[number] | undefined): void {
    if (one == null) return;
    setTyped(one.name);
    setChosen(one);
    setOpen(false);
    setError(null);
  }

  function keys(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;

      setActive(open ? Math.min(Math.max(0, at + step), Math.max(0, options.length - 1)) : at);
      setOpen(true);
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      choose(options[at]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  }

  function refused(words: string): void {
    setError(words);
    field.current?.focus();
  }

  function confirm(): void {
    if (chosen == null) {
      refused(t(full ? 'guestSeating.everyFull' : 'guestSeating.chooseTable'));
      return;
    }
    if (sending.current) return;
    sending.current = true;
    onAssign(chosen, chosen.free).then(
      () => undefined,
      (failed: unknown) => {
        sending.current = false;
        if (failed instanceof ApiError && failed.is('seating_table_gone')) {
          setTyped('');
          setChosen(null);
          refused(t('guestSeating.gone', { table: chosen.name }));
          return;
        }
        refused(t('guestSelect.failed'));
      },
    );
  }

  return (
    <Dialog
      title={t('guestSeating.title')}
      verb={t('guestSeating.assignTable')}
      first={field}
      onDismiss={onCancel}
      onConfirm={confirm}
    >
      <p className="desk-line gb-sheet-line">{goingLine(t, guests, plan, order)}</p>
      <div className="desk-field gg-field gst-field">
        <label htmlFor={id} className="desk-label gs-label">
          {t('guestSeating.column')}
        </label>
        <div className={error == null ? 'desk-box gg-combo' : 'desk-box gg-combo is-wrong'}>
          <input
            ref={field}
            id={id}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={`${id}-list`}
            aria-activedescendant={open && options.length > 0 ? `${id}-option-${at}` : undefined}
            aria-invalid={error != null}
            aria-describedby={error == null ? undefined : `${id}-error`}
            autoComplete="off"
            spellCheck={false}
            placeholder={t('guestSeating.placeholder')}
            value={typed}
            onFocus={() => window.clearTimeout(blurred.current)}
            onClick={() => setOpen(true)}
            onBlur={() => {
              blurred.current = window.setTimeout(() => setOpen(false), BLUR_MS);
            }}
            onChange={(change) => {
              setTyped(change.target.value);
              setChosen(null);
              setOpen(true);
              setActive(0);
              setError(null);
            }}
            onKeyDown={keys}
          />
        </div>
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label={t('guestSeating.options')}
          className="gg-options"
          hidden={!open}
        >
          {open &&
            options.map((one, index) => (
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- focus stays in the input, which picks with Enter
              <li
                key={one.id}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={index === at}
                className={index === at ? 'gg-option gst-option is-active' : 'gg-option gst-option'}
                onPointerDown={(pointer) => pointer.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(one)}
              >
                <span>
                  {one.name}
                  {one.section != null && <span className="gst-section"> · {one.section}</span>}
                </span>
                <span className="gst-free">{t('guestSeating.free', { count: one.free })}</span>
              </li>
            ))}
        </ul>
        {open && options.length === 0 && <p className="desk-help gst-empty">{emptyWords}</p>}
        <p role="status" className="visually-hidden">
          {!open
            ? ''
            : options.length === 0
              ? emptyWords
              : t('guestSeating.optionsSaid', { count: options.length })}
        </p>
        {error != null && (
          <p id={`${id}-error`} className="desk-error gst-error" role="alert">
            <Glyph name="alert" size={15} weight={2.2} />
            {error}
          </p>
        )}
      </div>
      {before != null && before.moving.length > 0 && (
        <p className="desk-line gst-moving">
          {t('guestSeating.willMove', {
            names: listFormat(currentLocale(), { style: 'long', type: 'conjunction' }).format(
              before.moving,
            ),
          })}
        </p>
      )}
      {before != null && now != null && before.need > now && (
        <p className="gst-short">
          <span className="gst-square" aria-hidden="true" />
          {t('guestSeating.short', {
            people: t('guestSeating.people', { count: before.need }),
            seats: t('guestSeating.freeSeats', { count: now }),
          })}
        </p>
      )}
    </Dialog>
  );
}

/** The details' Seat section: where they sit, Change or Choose a seat on the plan, and Unseat with its Undo. */
export function SeatSection({
  eventId,
  guestId,
  plan,
  manages,
  onSeating,
  onUnseated,
}: {
  eventId: string;
  guestId: string;
  plan: SeatingPlan;
  manages: boolean;
  onSeating: (plan: SeatingPlan | null) => void;
  /** Another action: Assign table's Undo ends. */
  onUnseated: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const root = useRef<HTMLElement>(null);
  const [done, setDone] = useState<{ from: string; moves: SeatingMove[] } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const owed = useRef(false);
  const chair = chairOfGuest(plan, guestId);
  const seating = `/app/events/${encodeURIComponent(eventId)}/seating?guest=${encodeURIComponent(guestId)}`;

  useEffect(() => {
    if (!owed.current) return;
    const at = root.current?.querySelector<HTMLElement>('[data-seat-focus]');

    if (at == null) return;
    owed.current = false;
    at.focus();
  });

  function said(error: unknown): void {
    setFailed(
      error instanceof ApiError && error.problem.detail != null
        ? error.problem.detail
        : t('guestSelect.failed'),
    );
  }

  function unseat(from: string): void {
    setFailed(null);
    api.unseatGuests(eventId, { guestIds: [guestId] }).then((moved) => {
      owed.current = true;
      setDone({ from, moves: moved.moves });
      onSeating(moved.seating.plan);
      onUnseated();
    }, said);
  }

  function undo(moves: SeatingMove[]): void {
    setFailed(null);
    api.undoSeating(eventId, moves).then(
      (moved) => {
        owed.current = true;
        setDone(null);
        onSeating(moved.seating.plan);
      },
      (error: unknown) => {
        setDone(null);
        said(error);
      },
    );
  }

  return (
    <section ref={root} className="desk-block gst-seat" aria-labelledby={id}>
      <h3 id={id} className="gs-inset-title">
        {t('guestSeating.seat')}
      </h3>
      <div role="status">
        {done != null && chair == null && (
          <div className="gst-band">
            <p>{t('guestSeating.unseatedFrom', { place: done.from })}</p>
            <button
              type="button"
              className="gs-pill is-secondary"
              data-seat-focus=""
              onClick={() => undo(done.moves)}
            >
              {t('toast.undo')}
            </button>
          </div>
        )}
        {failed != null && (
          <p className="desk-error">
            <Glyph name="alert" size={15} weight={2.2} />
            {failed}
          </p>
        )}
      </div>
      <p className="gst-place">
        {chair == null ? t('guestSeating.noSeatYet') : seatLong(t, plan, chair)}
      </p>
      {manages && (
        <div className="gst-seat-actions">
          {chair == null ? (
            <Link className="gs-pill is-secondary" to={seating}>
              {t('guestSeating.chooseSeat')}
            </Link>
          ) : (
            <>
              <Link
                className="gs-pill is-secondary"
                to={seating}
                {...(done == null ? { 'data-seat-focus': '' } : {})}
              >
                {t('guestSeating.change')}
              </Link>
              <button
                type="button"
                className="gs-pill is-secondary"
                onClick={() => unseat(seatLong(t, plan, chair))}
              >
                {t('guestSeating.unseat')}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
