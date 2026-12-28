import type { PickedPerson } from '@soirely/domain';
import { useEffect, useMemo, useRef, useState } from 'react';

import { useShellLayout } from '../../components/settingsShell.ts';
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
import { PLACES } from './addingGuestsSample.ts';
import { REVIEW_OF_SIX, type ReviewStart, type Source } from './addingGuestsStates.ts';

/** Long enough here for Adding to be seen, and longer where the link opens on it. */
const ANSWERS_MS = 1600;
const ADDING_SHOWS_MS = 12000;

export interface InReview {
  /** One for each time a review opens, so that the next one starts at its own top. */
  id: number;
  source: Source;
  reading: Reading;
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
      : readContacts(start.people, listed, PLACES);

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

function savingAt(start: ReviewStart, batch: () => Batch): Saving {
  if (start.saving === 'adding') return { at: 'adding', batch: batch(), again: false };
  if (start.saving != null)
    return { at: 'unconfirmed', batch: batch(), replay: start.saving === 'retry' };

  return { at: 'review', trouble: start.trouble };
}

/** The review in hand and its save. What the save makes is given back once, when it is confirmed. */
export function useReview(
  start: ReviewStart | null,
  listed: Listed,
  /** What a save is answered where the link that opened the review names no answer. */
  unasked: () => Reply,
  onSaved: (batch: Batch) => void,
) {
  const phone = useShellLayout() === 'phone';
  const [review, setReview] = useState<InReview | null>(() => {
    if (start == null) return null;
    const { reading, gone } = openedOn(start, listed);

    return {
      id: 0,
      source: start.source,
      reading,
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
  const batches = useRef(0);
  const [saving, setSaving] = useState<Saving>(() =>
    start == null ? REVIEWING : savingAt(start, () => batchOf(all, 'save.0')),
  );
  const replies = useRef<Reply[]>([...(start?.replies ?? [])]);
  const [startsAdding] = useState(start?.saving === 'adding');
  const saved = useRef(onSaved);

  useEffect(() => {
    saved.current = onSaved;
  }, [onSaved]);

  useEffect(() => {
    if (saving.at !== 'adding') return undefined;
    const first = startsAdding && saving.batch.key === 'save.0';
    const answer = setTimeout(
      () => {
        const reply = replies.current.shift() ?? unasked();
        if (reply === 'saved') {
          setSaving(REVIEWING);
          setReview(null);
          saved.current(saving.batch);
        } else setSaving(answered(saving, reply));
      },
      first ? ADDING_SHOWS_MS : ANSWERS_MS,
    );

    return () => clearTimeout(answer);
  }, [saving, startsAdding, unasked]);

  const open = (from: ReviewStart) => {
    batches.current += 1;
    setSaving(REVIEWING);
    setReview({
      id: batches.current,
      source: from.source,
      reading: read(from, listed),
      gone: null,
      startAt: null,
      tried: false,
      numbersOf: null,
      ticked: null,
    });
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
    openPicked: (people: readonly PickedPerson[]) => open({ ...REVIEW_OF_SIX, people }),
    openPasted: (text: string) => open({ ...REVIEW_OF_SIX, source: 'pasted', text }),
    close: () => setReview(null),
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
    onNumbers: (key: string | null) => {
      if (key == null || !locked(saving)) alter({ numbersOf: key, ticked: null });
    },
    onUse: (row: Row, at: number) => {
      alter({ numbersOf: null, ticked: null });
      change((was) => changed(was, row.key, numberChosen(row, at), listed));
    },
    onAdd: () => {
      batches.current += 1;
      alter({ gone: null });
      setSaving(sent(saving, () => batchOf(all, `save.${batches.current}`)));
    },
  };
}

const KOFI_AT = 1;
