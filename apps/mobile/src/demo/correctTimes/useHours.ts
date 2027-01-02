import type { HoursRow } from '@soirely/api-client';
import { useEffect, useRef, useState } from 'react';

import { type TimesDraft, typedOf } from '../../kit/staffHours.ts';
import {
  type Question,
  type Sheet,
  answered,
  latestRead,
  leavingAsks,
  problemOf,
  saveIsOn,
  sheetFor,
} from './hoursFlow.ts';
import { clockedOut, corrected } from './hoursSample.ts';
import type { Start } from './hoursStates.ts';

const ON_ITS_WAY_MS = 900;

/** The page and its open sheet, over a server that answers as the state has it. */
export function useHours(start: Start) {
  const [seen, setSeen] = useState(start.seen);
  const [hours, setHours] = useState(start.hours);
  const [sheet, setSheet] = useState<Sheet | null>(start.sheet);
  const [question, setQuestion] = useState<Question | null>(start.question);
  const [saved, setSaved] = useState<HoursRow | null>(start.saved);
  const [failures, setFailures] = useState(0);
  const answers = useRef(
    new Map(Object.entries(start.answers).map(([key, all]) => [key, [...all]])),
  );
  const reads = useRef([...start.reads]);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const row = sheet && hours.rows.find((one) => one.shiftId === sheet.key);

  useEffect(() => () => clearTimeout(waiting.current), []);

  const later = (then: () => void) => {
    waiting.current = setTimeout(() => {
      waiting.current = undefined;
      then();
    }, ON_ITS_WAY_MS);
  };
  const waits = () => waiting.current !== undefined;
  const getsThrough = () => reads.current.shift() ?? true;
  /** A clock-out of theirs that this page has not read. */
  const overtaken = (one: HoursRow) => start.leaves.includes(one.shiftId) && one.stillOn;

  const close = () => {
    clearTimeout(waiting.current);
    waiting.current = undefined;
    setQuestion(null);
    setSheet(null);
  };

  return {
    seen,
    hours,
    sheet,
    row: row ?? null,
    question,
    saved,
    failures,
    open: (one: HoursRow) => {
      setSaved(null);
      setSheet(sheetFor(one.shiftId, one));
    },
    type: (draft: Partial<TimesDraft>) =>
      setSheet((now) => now && { ...now, draft: { ...now.draft, ...draft } }),
    save: () => {
      if (sheet == null || row == null || waits() || !saveIsOn(sheet, row)) return;
      if (problemOf(sheet, row) != null) {
        setSheet({ ...sheet, tried: true });
        return;
      }
      setSheet({ ...sheet, save: 'onItsWay' });
      later(() => {
        const answer = overtaken(row)
          ? 'clockedOut'
          : (answers.current.get(row.shiftId)?.shift() ?? 'saved');
        if (answer !== 'saved') {
          setSheet(answered(sheet, answer));
          return;
        }
        setHours(corrected(hours, row, typedOf(sheet.draft)));
        setSheet(null);
        setSaved(row);
      });
    },
    /** `landing` runs as the latest times arrive, before they are shown. */
    showLatest: (landing: () => void) => {
      if (sheet == null || row == null || waits()) return;
      setSheet({ ...sheet, reading: true });
      later(() => {
        if (!getsThrough()) {
          setSheet((now) => now && { ...now, latest: 'notRead', reading: false });
          setFailures((count) => count + 1);
          return;
        }
        const next = clockedOut(hours, row);
        const read = next.rows.find(({ shiftId }) => shiftId === row.shiftId);
        landing();
        setHours(next);
        setSheet((now) => (now == null || read == null ? now : latestRead(now, read)));
      });
    },
    /** Cancel, Back, the scrim and a pull down alike: a question open is answered with its way back. */
    leave: () => {
      if (question != null) setQuestion(null);
      else if (sheet != null && sheet.save !== 'onItsWay') {
        const asks = leavingAsks(sheet);
        if (asks == null) close();
        else setQuestion(asks);
      }
    },
    close,
    toastGone: () => setSaved(null),
    tryAgain: () => {
      if (waits()) return;
      setSeen('loading');
      later(() => {
        setSeen(getsThrough() ? 'shown' : 'notLoaded');
      });
    },
  };
}

export type Hours = ReturnType<typeof useHours>;
