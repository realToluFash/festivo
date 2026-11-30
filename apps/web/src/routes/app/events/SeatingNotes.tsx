import type { SeatingNote, SeatingNoteKind, SeatingNotes, SeatingPlan } from '@soirely/api-client';
import { createContext, use, useEffect, useId, useRef, useState } from 'react';
import { type TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Glyph } from '../../../components/Glyph.tsx';
import { Mark, TextAction } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { f } from './seatingDraw.ts';
import { wordsWide } from './seatingFreeTags.ts';
import { initialsOf } from './seatingGuests.ts';
import { itemName } from './seatingItems.ts';
import {
  type Broken,
  type NeedsReading,
  brokenNotes,
  brokenWords,
  canHoldNote,
  joining,
  kindWords,
  nameIn,
  notesOf,
  noteWith,
  offered,
  otherIn,
  placeOf,
  shortWords,
  stateOf,
  tagWords,
} from './seatingNotes.ts';
import { checkNeed, needWords, needsOf } from './roomFeatures.ts';
import { BackHead } from './SeatingParts.tsx';
import './seatingNotes.css';

const SHOWN_GUESTS = 6;

/** `replaces` carries the note of the other kind that someone else added first. */
export type NoteAdded =
  | { kind: 'added' }
  | { kind: 'same' }
  | { kind: 'replaces'; held: SeatingNote }
  | { kind: 'failed' };

/** What the notes need from the plan, for someone with Manage seating; null for anyone else, so nothing about notes is drawn (sc-1364). */
export interface NotesApi {
  book: SeatingNotes;
  plan: SeatingPlan;
  reading: NeedsReading;
  byPlace: ReadonlyMap<string, Broken[]>;
  shown: 'without' | 'notes';
  onShown: (shown: 'without' | 'notes') => void;
  guest: string | null;
  onGuest: (guestId: string | null) => void;
  add: (
    guestId: string,
    otherGuestId: string,
    kind: SeatingNoteKind,
    replace: boolean,
  ) => Promise<NoteAdded>;
  remove: (note: SeatingNote) => Promise<boolean>;
  onShow: (broken: Broken) => void;
  /** The note of the entry last chosen in Notes: one is pressed at a time, even when two share a table. */
  entry: string | null;
}

export const NotesContext = createContext<NotesApi | null>(null);

export function useNotes(): NotesApi | null {
  return use(NotesContext);
}

/** The notched tag no seat state uses: red for broken, and always with words, so colour never carries it alone. */
export function TagMark({ size = 16 }: { size?: 14 | 16 }) {
  return (
    <svg
      className="snote-tag-mark"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      <path d="M1 8 5.5 2.5H15v11H5.5Z" />
      <circle cx="6.5" cy="8" r="1.6" />
    </svg>
  );
}

export function NotesButton({ guestId }: { guestId: string }) {
  const { t } = useTranslation();
  const notes = useNotes();

  if (notes == null || !canHoldNote(notes.book, guestId)) return null;
  const n = notesOf(notes.book, guestId).length + needsOf(notes.book, guestId).length;

  return (
    <button
      type="button"
      className="snote-open"
      aria-label={t('seating.notesFor', { count: n, name: nameIn(notes.book, guestId) })}
      onClick={() => notes.onGuest(guestId)}
    >
      {t('seating.notesOpen')}
      {n > 0 && <span className="snote-open-n">{n}</span>}
    </button>
  );
}

export function TraySwitch({ without }: { without: number }) {
  const { t } = useTranslation();
  const notes = useNotes();

  if (notes == null) return null;
  const broken = brokenNotes(t, notes.plan, notes.book, notes.reading).length;
  const tabs: ['without' | 'notes', string, number][] = [
    ['without', t('seating.withoutSeat'), without],
    ['notes', t('seating.notesTab'), broken],
  ];

  return (
    <div className="st-seg snote-switch" role="group" aria-label={t('seating.notesSwitch')}>
      {tabs.map(([key, word, n]) => (
        <button
          key={key}
          type="button"
          aria-pressed={notes.shown === key}
          className={notes.shown === key ? 'st-seg-one is-on' : 'st-seg-one'}
          onClick={() => notes.onShown(key)}
        >
          <span>{word}</span>
          <span className={key === 'notes' && n > 0 ? 'snote-count is-broken' : 'snote-count'}>
            {key === 'notes' && n > 0 && <TagMark size={14} />}
            {t('seating.trayCount', { n })}
          </span>
        </button>
      ))}
    </div>
  );
}

export function NotesList({ chosen }: { chosen: readonly string[] }) {
  const { t } = useTranslation();
  const headId = useId();
  const notes = useNotes();

  if (notes == null) return null;
  const broken = brokenNotes(t, notes.plan, notes.book, notes.reading);
  const places = (one: Broken) => one.places.map((item) => itemName(t, item)).join(' · ');
  const held = notes.book.notes.length + notes.book.guests.flatMap((guest) => guest.access).length;

  if (held === 0)
    return (
      <div className="snote-none">
        <p className="st-strong">{t('seating.notesNone')}</p>
        <p className="st-line">{t('seating.notesNoneLine')}</p>
      </div>
    );
  return (
    <div className="st-stack is-tight">
      <div className="st-tray-head">
        <h2 id={headId}>{t('seating.notesBroken', { count: broken.length })}</h2>
      </div>
      {broken.length === 0 ? (
        <div className="snote-none">
          <p className="snote-ok">
            <Mark kind="yes" />
            {t('seating.notesNothingBroken')}
          </p>
          <p className="st-line">{t('seating.notesNothingBrokenLine')}</p>
        </div>
      ) : (
        <ul className="st-rows" aria-labelledby={headId}>
          {broken.map((one) => {
            const on =
              notes.entry === one.id && one.places.every((item) => chosen.includes(item.one.id));

            return (
              <li key={one.id} className="st-party-line">
                <button
                  type="button"
                  className={on ? 'snote-entry is-on' : 'snote-entry'}
                  aria-pressed={on}
                  aria-label={`${one.words} ${t('seating.noteShow', { table: places(one) })}`}
                  onClick={() => notes.onShow(one)}
                >
                  <span className="snote-entry-tag">
                    <TagMark />
                    {one.kind === 'needs' ? t('seating.noteNeedsBroken') : shortWords(t, one.kind)}
                  </span>
                  {one.need == null ? (
                    <span className="snote-entry-words">{one.words}</span>
                  ) : (
                    <span className="snote-entry-words">
                      <span className="snote-entry-guest">{one.need.name}</span>
                      {one.need.line}
                    </span>
                  )}
                  <span className="st-row-line">{places(one)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="st-line">{t('seating.notesAll', { count: held })}</p>
    </div>
  );
}

function StateWord({ state }: { state: 'kept' | 'broken' | 'waiting' }) {
  const { t } = useTranslation();

  if (state === 'broken')
    return (
      <span className="snote-state is-broken">
        <TagMark size={14} />
        {t('seating.noteBroken')}
      </span>
    );
  if (state === 'kept')
    return (
      <span className="snote-state is-kept">
        <Mark kind="yes" />
        {t('seating.noteKept')}
      </span>
    );
  return (
    <span className="snote-state is-waiting">
      <Mark kind="waiting" />
      {t('seating.noteWaiting')}
    </span>
  );
}

function FieldError({ id, words }: { id: string; words: string | undefined }) {
  if (words == null) return null;
  return (
    <p id={id} className="st-field-error">
      <Glyph name="alert" size={15} weight={2.2} />
      <span>{words}</span>
    </p>
  );
}

interface Draft {
  kind: SeatingNoteKind | null;
  search: string;
  guest: string | null;
  errors: { kind?: string | undefined; guest?: string | undefined };
  asking: SeatingNote | null;
}

const EMPTY_DRAFT: Draft = { kind: null, search: '', guest: null, errors: {}, asking: null };

function Replacing({
  notes,
  self,
  draft,
  onDone,
}: {
  notes: NotesApi;
  self: string;
  draft: Draft;
  onDone: (said: string | null, draft: Draft | null) => void;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const replace = useRef<HTMLButtonElement>(null);
  const old = draft.asking;

  useEffect(() => replace.current?.focus(), []);
  if (old == null || draft.kind == null) return null;
  const kind = draft.kind;
  const other = otherIn(old, self);
  const otherName = nameIn(notes.book, other);

  return (
    <div
      className="snote-ask"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={`${titleId}-line`}
    >
      <p id={titleId} className="st-strong">
        {t('seating.noteReplaceTitle')}
      </p>
      <p id={`${titleId}-line`} className="st-line is-ink">
        {t('seating.noteReplaceLine', {
          name: nameIn(notes.book, self),
          other: otherName,
          old: noteWith(t, old.kind, otherName),
          new: noteWith(t, kind, otherName),
        })}
      </p>
      <div className="st-pair">
        <button
          type="button"
          className="button"
          onClick={() =>
            onDone(t('seating.noteUnchanged', { note: noteWith(t, old.kind, otherName) }), null)
          }
        >
          {t('seating.cancel')}
        </button>
        <button
          ref={replace}
          type="button"
          className="button button-primary"
          onClick={() =>
            void notes.add(self, other, kind, true).then((result) =>
              result.kind === 'added'
                ? onDone(t('seating.noteReplaced', { note: noteWith(t, kind, otherName) }), null)
                : onDone(null, {
                    ...draft,
                    asking: null,
                    errors: { guest: t('seating.noteNotSaved') },
                  }),
            )
          }
        >
          {t('seating.noteReplace')}
        </button>
      </div>
    </div>
  );
}

function AddNote({
  notes,
  self,
  draft,
  onDraft,
  onDone,
}: {
  notes: NotesApi;
  self: string;
  draft: Draft;
  onDraft: (change: (draft: Draft) => Draft) => void;
  onDone: (said: string | null, draft: Draft | null) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const found = offered(notes.book, self, draft.search, currentLocale());
  const shown = found.slice(0, SHOWN_GUESTS);
  const nobody = draft.search.trim() !== '' && found.length === 0;
  const kinds: SeatingNoteKind[] = ['together', 'apart'];
  const kindsField = useRef<HTMLFieldSetElement>(null);
  useEffect(() => kindsField.current?.querySelector('input')?.focus(), []);
  const add = () => {
    const errors = {
      ...(draft.kind == null ? { kind: t('seating.noteChooseKind') } : {}),
      ...(draft.guest == null ? { guest: t('seating.noteChooseGuest') } : {}),
    };

    if (draft.kind == null || draft.guest == null) return onDraft((d) => ({ ...d, errors }));
    const kind = draft.kind;
    const other = draft.guest;
    const otherName = nameIn(notes.book, other);
    const held = joining(notes.book, self, other);

    if (held?.kind === kind)
      return onDraft((d) => ({
        ...d,
        errors: {
          guest: t('seating.noteSame', { name: nameIn(notes.book, self), other: otherName }),
        },
      }));
    if (held != null) return onDraft((d) => ({ ...d, asking: held }));
    void notes.add(self, other, kind, false).then((result) => {
      if (result.kind === 'added')
        onDone(t('seating.noteAdded', { note: noteWith(t, kind, otherName) }), null);
      else if (result.kind === 'same')
        onDraft((d) => ({
          ...d,
          errors: {
            guest: t('seating.noteSame', { name: nameIn(notes.book, self), other: otherName }),
          },
        }));
      else if (result.kind === 'replaces') onDraft((d) => ({ ...d, asking: result.held }));
      else onDraft((d) => ({ ...d, errors: { guest: t('seating.noteNotSaved') } }));
    });
  };

  if (draft.asking != null)
    return <Replacing notes={notes} self={self} draft={draft} onDone={onDone} />;
  return (
    <div className="snote-add">
      <h3 className="snote-h">{t('seating.noteAddTitle')}</h3>
      <fieldset
        ref={kindsField}
        className="snote-kinds"
        aria-describedby={draft.errors.kind == null ? undefined : `${id}-kind`}
      >
        <legend className="st-label">{t('seating.noteKind')}</legend>
        {kinds.map((kind) => (
          <label key={kind} className="snote-radio">
            <input
              type="radio"
              name={`${id}-kinds`}
              checked={draft.kind === kind}
              onChange={() =>
                onDraft((d) => ({ ...d, kind, errors: { ...d.errors, kind: undefined } }))
              }
            />
            {kindWords(t, kind)}
          </label>
        ))}
        <FieldError id={`${id}-kind`} words={draft.errors.kind} />
      </fieldset>
      <div className="snote-guests">
        <label className="st-label" htmlFor={`${id}-search`}>
          {t('seating.noteGuest')}
        </label>
        <div className={draft.errors.guest == null ? 'st-search' : 'st-search snote-wrong'}>
          <Glyph name="search" size={16} weight={2.2} />
          <input
            id={`${id}-search`}
            type="search"
            placeholder={t('seating.noteSearch')}
            value={draft.search}
            aria-invalid={draft.errors.guest != null}
            aria-describedby={draft.errors.guest == null ? undefined : `${id}-guest`}
            onChange={(event) => {
              const search = event.target.value;

              onDraft((d) => ({
                ...d,
                search,
                guest:
                  d.guest != null &&
                  offered(notes.book, self, search, currentLocale()).some(
                    (one) => one.id === d.guest,
                  )
                    ? d.guest
                    : null,
                errors: { ...d.errors, guest: undefined },
              }));
            }}
          />
        </div>
        <FieldError id={`${id}-guest`} words={draft.errors.guest} />
        {nobody ? (
          <div className="snote-none" role="status">
            <p className="st-strong">{t('seating.noteNoMatch', { search: draft.search.trim() })}</p>
            <p className="st-line">{t('seating.noteNoMatchLine')}</p>
          </div>
        ) : (
          <>
            <ul className="snote-picks" aria-label={t('seating.noteGuest')}>
              {shown.map((guest) => {
                const on = draft.guest === guest.id;
                const place = placeOf(notes.plan, guest.id);

                return (
                  <li key={guest.id}>
                    <button
                      type="button"
                      className={on ? 'st-party is-seat is-on' : 'st-party is-seat'}
                      aria-pressed={on}
                      onClick={() =>
                        onDraft((d) => ({
                          ...d,
                          guest: on ? null : guest.id,
                          errors: { ...d.errors, guest: undefined },
                        }))
                      }
                    >
                      <span className="st-avatar snote-avatar" aria-hidden="true">
                        {initialsOf(guest.fullName)}
                      </span>
                      <span className="st-row-words">
                        <span className="st-row-name">{guest.fullName}</span>
                        <span className="st-row-line">
                          {place == null ? t('seating.withoutSeat') : itemName(t, place)}
                        </span>
                      </span>
                      {on && <Mark kind="yes" />}
                    </button>
                  </li>
                );
              })}
            </ul>
            {found.length > shown.length && (
              <p className="st-line">
                {t('seating.noteMore', { count: found.length - shown.length })}
              </p>
            )}
          </>
        )}
      </div>
      <div className="st-pair">
        <button type="button" className="button" onClick={() => onDone(null, null)}>
          {t('seating.cancel')}
        </button>
        <button type="button" className="button button-primary" onClick={add}>
          {t('seating.noteAddGo')}
        </button>
      </div>
    </div>
  );
}

function NoteRow({
  notes,
  note,
  self,
  onSaid,
}: {
  notes: NotesApi;
  note: SeatingNote;
  self: string;
  onSaid: (said: string) => void;
}) {
  const { t } = useTranslation();
  const other = nameIn(notes.book, otherIn(note, self));
  const { state, places } = stateOf(notes.plan, note);

  return (
    <li className="snote-note">
      <div className="snote-note-words">
        <span className="st-row-line">{kindWords(t, note.kind)}</span>
        <span className="st-row-name">{other}</span>
        <StateWord state={state} />
        {state === 'broken' && (
          <span className="snote-note-why">{brokenWords(t, notes.book, note, places)}</span>
        )}
        {state === 'kept' && (
          <span className="st-row-line">{places.map((item) => itemName(t, item)).join(' · ')}</span>
        )}
      </div>
      <button
        type="button"
        className="desk-text is-red"
        aria-label={t('seating.noteRemoveFor', { name: other })}
        onClick={() =>
          void notes
            .remove(note)
            .then((done) =>
              onSaid(
                done
                  ? t('seating.noteRemoved', { note: noteWith(t, note.kind, other) })
                  : t('seating.noteNotSaved'),
              ),
            )
        }
      >
        {t('seating.noteRemove')}
      </button>
    </li>
  );
}

/** A guest's room needs (sc-3777), each against where they sit: changed on the guest's record, never here. */
function AccessNeeds({ notes, guestId }: { notes: NotesApi; guestId: string }) {
  const { t } = useTranslation();
  const headId = useId();
  const needs = needsOf(notes.book, guestId);

  if (needs.length === 0) return null;
  return (
    <>
      <div className="st-tray-head">
        <h3 className="snote-h" id={headId}>
          {t('seating.needsOf')}
        </h3>
      </div>
      <ul className="snote-notes" aria-labelledby={headId}>
        {needs.map((need) => {
          const check = checkNeed(
            t,
            notes.plan,
            guestId,
            need,
            notes.reading.system,
            notes.reading.locale,
          );

          return (
            <li key={need} className="snote-note">
              <div className="snote-note-words">
                <span className="st-row-name">{needWords(t, need)}</span>
                <StateWord state={check.state} />
                {check.state === 'broken' && <span className="snote-note-why">{check.line}</span>}
                {check.state === 'kept' && check.place != null && (
                  <span className="st-row-line">{itemName(t, check.place)}</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function GuestNotes({ guestId }: { guestId: string }) {
  const { t } = useTranslation();
  const notes = useNotes();
  const headId = useId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  if (notes == null) return null;
  const name = nameIn(notes.book, guestId);
  const mine = notesOf(notes.book, guestId);
  const place = placeOf(notes.plan, guestId);
  const done = (words: string | null, next: Draft | null) => {
    setSaid(words);
    setDraft(next);
  };

  return (
    <div className="st-stack">
      <BackHead
        title={name}
        line={
          place == null
            ? t('seating.withoutSeat')
            : t('seating.noteAt', { table: itemName(t, place) })
        }
        onClose={() => notes.onGuest(null)}
      />
      <p className="snote-private">{t('seating.notesPrivate')}</p>
      <AccessNeeds notes={notes} guestId={guestId} />
      {said != null && (
        <p className="st-added" role="status">
          <Mark kind="yes" />
          {said}
        </p>
      )}
      <div className="st-tray-head">
        <h3 className="snote-h" id={headId}>
          {t('seating.notesTab')}
        </h3>
        <span className="st-tray-count">{t('seating.trayCount', { n: mine.length })}</span>
      </div>
      {mine.length === 0 ? (
        <p className="st-line">{t('seating.notesNoneFor', { name })}</p>
      ) : (
        <ul className="snote-notes" aria-labelledby={headId}>
          {mine.map((note) => (
            <NoteRow key={note.id} notes={notes} note={note} self={guestId} onSaid={setSaid} />
          ))}
        </ul>
      )}
      {draft == null ? (
        <div className="st-acts">
          <TextAction
            label={t('seating.noteAddTitle')}
            before="plus"
            onClick={() => {
              setSaid(null);
              setDraft(EMPTY_DRAFT);
            }}
          />
        </div>
      ) : (
        <AddNote
          notes={notes}
          self={guestId}
          draft={draft}
          onDraft={(change) => {
            setSaid(null);
            setDraft((was) => change(was ?? EMPTY_DRAFT));
          }}
          onDone={done}
        />
      )}
    </div>
  );
}

export function CardNotes({ broken }: { broken: readonly Broken[] }) {
  if (broken.length === 0) return null;
  return (
    <ul className="snote-card-notes">
      {broken.map((one) => (
        <li key={one.id} className="snote-card-note">
          <TagMark size={14} />
          <span>{one.words}</span>
        </li>
      ))}
    </ul>
  );
}

export function useBrokenAt(placeId: string): Broken[] {
  return useNotes()?.byPlace.get(placeId) ?? [];
}

export function namedWithNotes(t: TFunction, name: string, broken: readonly Broken[]): string {
  if (broken.length === 0) return name;
  return t('seating.tableNameNotes', { name, notes: broken.map((one) => one.words).join(' ') });
}

export function NoteTag({ x, y, broken }: { x: number; y: number; broken: readonly Broken[] }) {
  const { t } = useTranslation();

  if (broken.length === 0) return null;
  const words = tagWords(t, broken);
  const w = wordsWide(words) + 26;

  return (
    <g className="snote-tag" aria-hidden="true">
      <path
        d={`M${f(x)} ${f(y)} l9 -11 h${f(w - 9)} v22 h${f(-(w - 9))} z`}
        strokeLinejoin="round"
      />
      <circle cx={f(x + 9)} cy={f(y)} r="2.4" />
      <text x={f(x + 15)} y={f(y)} dominantBaseline="central">
        {words}
      </text>
    </g>
  );
}
