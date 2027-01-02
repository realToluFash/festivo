import { useEffect, useRef, useState } from 'react';

import type { Tell } from '../components/SettingsParts.tsx';
import {
  ME,
  OTHER,
  RW,
  type ReverseEnds,
  type Run,
  type RunsStart,
  reverseRun,
  toRemove,
  undoReverse,
} from './importRuns.ts';

const REVERSING_MS = 900;

export interface Runs {
  runs: readonly Run[];
  now: Date;
  timeZone: string;
  startsAt: string;
  asking: Run | null;
  reversing: boolean;
  ends: ReverseEnds;
  refused: RunsStart['refused'];
  undo: Run | null;
  onAsk: (id: string) => void;
  onKeep: () => void;
  onReverse: () => void;
  onUndo: () => void;
  onGone: () => void;
  onEnds: (ends: ReverseEnds) => void;
}

/** sc-3783: the runs and their dialog, kept by the page so a trip to the sheets and back keeps them. */
export function useRuns(
  start: RunsStart,
  event: { startsAt: string; timeZone: string },
  rest: Date,
  tell: Tell,
): Runs {
  const [runs, setRuns] = useState(start.runs);
  const [started, setStarted] = useState(start.started);
  const [asking, setAsking] = useState(start.asking);
  const [reversing, setReversing] = useState(false);
  const [ends, setEnds] = useState(start.ends);
  const [refused, setRefused] = useState(start.refused);
  const [undo, setUndo] = useState(start.undo);
  const timer = useRef<number | undefined>(undefined);
  const said = useRef(start.said);
  const now = started ? new Date(event.startsAt) : rest;

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (said.current !== '') tell(said.current);
    said.current = '';
  }, [tell]);

  function focusRun(id: string): void {
    window.setTimeout(() => {
      document.querySelector<HTMLElement>(`[data-run="${id}"]`)?.focus();
    }, 0);
  }

  function change(id: string, to: (run: Run) => Run): void {
    setRuns((was) => was.map((run) => (run.id === id ? to(run) : run)));
  }

  function reverse(): void {
    const id = asking;
    if (id == null || reversing) return;
    setReversing(true);
    timer.current = window.setTimeout(() => {
      setReversing(false);
      setAsking(null);
      if (ends === 'notReversible') {
        setStarted(true);
        setRefused('notReversible');
      } else if (ends === 'reversed') {
        change(id, (run) => reverseRun(run, new Date(now.getTime() - 60000), OTHER));
        setRefused('reversed');
      } else {
        setRefused(null);
        change(id, (run) => reverseRun(run, now, ME));
        setUndo(id);
      }
      setEnds('removes');
    }, REVERSING_MS);
  }

  return {
    runs,
    now,
    timeZone: event.timeZone,
    startsAt: event.startsAt,
    asking: runs.find((run) => run.id === asking) ?? null,
    reversing,
    ends,
    refused,
    undo: runs.find((run) => run.id === undo) ?? null,
    onAsk: (id) => {
      setRefused(null);
      setAsking(id);
    },
    onKeep: () => {
      if (asking != null) focusRun(asking);
      setAsking(null);
    },
    onReverse: reverse,
    onUndo: () => {
      const run = runs.find((one) => one.id === undo);
      if (run == null) return;
      change(run.id, undoReverse);
      setUndo(null);
      tell(RW.undone(run.reversed?.removed ?? toRemove(run)));
      focusRun(run.id);
    },
    onGone: () => setUndo(null),
    onEnds: setEnds,
  };
}
