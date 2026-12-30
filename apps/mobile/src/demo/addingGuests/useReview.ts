import type { PickedPerson } from '@soirely/domain';
import { useEffect, useMemo, useRef, useState } from 'react';

import { useShellLayout } from '../../components/settingsShell.ts';
import { type Part, peopleOf } from './addingGuestsRest.ts';
import {
  type Batch,
  type Gone,
  type Listed,
  type Reading,
  type Reply,
  REVIEWING,
  type Row,
  type Saving,
  answered,
  batchOf,
  changed,
  goneFrom,
  judged,
  locked,
  numberChosen,
  putBack,
  readContacts,
  readPasted,
  removed,
  sent,
  summaryOf,
} from './addingGuestsRules.ts';
import { PLACES, SIX_FIXED } from './addingGuestsSample.ts';
import { REVIEW_OF_SIX, type ReviewStart, type Source } from './addingGuestsStates.ts';

/** Long enough here for Adding to be seen, and longer where the link opens on it. */
const ANSWERS_MS = 1600;
const ADDING_SHOWS_MS = 12000;

export interface InReview {
  /** One for each time a review opens, so that the next one starts at its own top. */
  id: number;
  source: Source;
  reading: Reading;
  /** Which of a pick it holds; a pasted list is read whole. */
  part: Part | null;
  /** Until it is put back, another row is removed or a save is sent. */
  gone: Gone | null;
  startAt: number | null;
  tried: boolean;
  numbersOf: string | null;
  ticked: number | null;
}

function read(start: ReviewStart, listed: Listed): Reading {
  const reading =
    start.source === 'pasted'
      ? readPasted(start.text, listed)
      : readContacts(peopleOf(start), listed, PLACES);

  return {
    ...reading,
    rows: reading.rows.map((row, at) => ({ ...row, ...start.rows[at] })),
  };
}

/** As the link opens it: the row it removes has gone, and can be put back. */
function openedOn(start: ReviewStart, listed: Listed): Pick<InReview, 'reading' | 'gone'> {
  const reading = read(start, listed);
  const { key } = (start.removes == null ? null : reading.rows[start.removes]) ?? {};
  if (key == null) return { reading, gone: null };

  return {
    reading: { ...reading, rows: removed(reading.rows, key, listed) },
    gone: goneFrom(reading.rows, key, listed),
  };
}

/** A review as it stood when its save was sent, its rows as they were read. */
export function draftOf(
  source: Source,
  text: string,
  listed: Listed,
  people: readonly PickedPerson[] = SIX_FIXED,
): InReview {
  const start = { ...REVIEW_OF_SIX, source, text, people };

  return {
    id: 0,
    source,
    reading: read(start, listed),
    part: null,
    ...AS_OPENED,
  };
}

const AS_OPENED = {
  gone: null,
  startAt: null,
  tried: false,
  numbersOf: null,
  ticked: null,
} as const;

function savingAt(start: ReviewStart, batch: () => Batch): Saving {
  if (start.saving === 'adding') return { at: 'adding', batch: batch(), again: false };
  if (start.saving != null)
    return { at: 'unconfirmed', batch: batch(), replay: start.saving === 'retry' };

  return { at: 'review', trouble: start.trouble };
}

/** Counted for as long as the app runs: a list is kept between visits, and a save it has seen adds nobody. */
let sends = 0;

function partOf({ source, people, from }: ReviewStart): Part | null {
  return source === 'pasted' ? null : { people, from };
}

/** The review in hand and its save. What the save makes is given back once, when it is confirmed. */
export function useReview(
  start: ReviewStart | null,
  listed: Listed,
  /** What a save is answered where the link that opened the review names no answer. */
  unasked: (batch: Batch) => Reply,
  onSaved: (batch: Batch, part: Part | null) => void,
) {
  const phone = useShellLayout() === 'phone';
  const [review, setReview] = useState<InReview | null>(() => {
    if (start == null) return null;
    const { reading, gone } = openedOn(start, listed);

    return {
      id: 0,
      source: start.source,
      reading,
      part: partOf(start),
      gone,
      startAt: phone ? start.phoneAt : start.padAt,
      tried: start.tried,
      numbersOf: start.over === 'number' ? (reading.rows[KOFI_AT]?.key ?? null) : null,
      ticked: start.ticked,
    };
  });
  const rows = useMemo(() => review?.reading.rows ?? [], [review]);
  const all = useMemo(() => judged(rows, listed), [rows, listed]);
  const summary = useMemo(() => summaryOf(all), [all]);
  const opened = useRef(0);
  const [saving, setSaving] = useState<Saving>(() =>
    start == null ? REVIEWING : savingAt(start, () => batchOf(all, 'save.0')),
  );
  const replies = useRef<Reply[]>([...(start?.replies ?? [])]);
  const [startsAdding] = useState(start?.saving === 'adding');
  const saved = useRef<(batch: Batch) => void>(() => {});
  const [finish] = useState(() => (batch: Batch) => {
    setSaving(REVIEWING);
    setReview(null);
    saved.current(batch);
  });

  useEffect(() => {
    saved.current = (batch) => onSaved(batch, review?.part ?? null);
  }, [onSaved, review]);

  useEffect(() => {
    if (saving.at !== 'adding') return undefined;
    const first = startsAdding && saving.batch.key === 'save.0';
    const answer = setTimeout(
      () => {
        const reply = replies.current.shift() ?? unasked(saving.batch);
        if (reply === 'saved') finish(saving.batch);
        else setSaving(answered(saving, reply));
      },
      first ? ADDING_SHOWS_MS : ANSWERS_MS,
    );

    return () => clearTimeout(answer);
  }, [saving, startsAdding, unasked, finish]);

  const open = (review: Pick<InReview, 'source' | 'reading' | 'part'>) => {
    opened.current += 1;
    setSaving(REVIEWING);
    setReview({
      ...review,
      id: opened.current,
      ...AS_OPENED,
    });
  };
  const begin = (from: Partial<ReviewStart>) => {
    const start = { ...REVIEW_OF_SIX, ...from };
    open({ source: start.source, reading: read(start, listed), part: partOf(start) });
  };
  const change = (
    next: (rows: readonly Row[], was: InReview) => Row[],
    gone: (was: InReview) => Gone | null = (was) => was.gone,
  ) => {
    if (locked(saving)) return;
    setReview((was) =>
      was == null
        ? was
        : {
            ...was,
            gone: gone(was),
            reading: { ...was.reading, rows: next(was.reading.rows, was) },
          },
    );
  };
  const alter = (next: Partial<InReview>) =>
    setReview((was) => (was == null ? was : { ...was, ...next }));

  return {
    review,
    all,
    summary,
    saving,
    openPicked: (people: readonly PickedPerson[], from = 0) => begin({ people, from }),
    openPasted: (text: string) => begin({ source: 'pasted', text }),
    /** The rows of a save that was never made, as they were sent. */
    openAgain: ({ source, reading }: InReview) => open({ source, reading, part: null }),
    close: () => {
      setSaving(REVIEWING);
      setReview(null);
    },
    /** The save in hand was made after all. */
    onConfirmed: () => {
      if (saving.at !== 'review') finish(saving.batch);
    },
    onRow: (key: string, next: Partial<Omit<Row, 'key'>>) =>
      change((was) => changed(was, key, next, listed)),
    onRemove: (key: string) =>
      change(
        (rows) => removed(rows, key, listed),
        ({ reading }) => goneFrom(reading.rows, key, listed),
      ),
    onUndo: () =>
      change(
        (rows, { gone }) => (gone == null ? [...rows] : putBack(rows, gone, listed)),
        () => null,
      ),
    onTried: () => alter({ tried: true }),
    /** Back from what was not added, the rows as they were left. */
    onBack: () => setSaving(REVIEWING),
    onNumbers: (key: string | null) => {
      if (key == null || !locked(saving)) alter({ numbersOf: key, ticked: null });
    },
    onUse: (row: Row, at: number) => {
      alter({ numbersOf: null, ticked: null });
      change((was) => changed(was, row.key, numberChosen(row, at), listed));
    },
    onAdd: () => {
      sends += 1;
      alter({ gone: null });
      setSaving(sent(saving, () => batchOf(all, `save.${sends}`)));
    },
  };
}

const KOFI_AT = 1;
