import { useContext, useEffect, useMemo, useReducer, useState } from 'react';

import { SeatingInEvent, useKept } from './seatingInEvent.ts';
import { type Pad, type Step, busy, padActed } from './seatingPad.ts';
import { padAnswered } from './seatingPadAnswers.ts';
import { padStartIn, padStartOf } from './seatingPadStates.ts';
import type { Names } from './seatingRoomLayout.ts';
import { type Speech, namesIn } from './seatingRoomWords.ts';
import { ANSWERS_MS, LIVE_MS, LOADS_MS } from './useSeatingDesk.ts';

function stepped(pad: Pad, step: Step | { answer: Names }): Pad {
  return 'answer' in step ? padAnswered(pad, step.answer) : padActed(pad, step);
}

/** One live plan for the whole visit, whichever way up the iPad is held. */
export function useSeatingPad(state: string | undefined, speech: Speech) {
  const own = useContext(SeatingInEvent)?.floor;
  const [start] = useState(() =>
    own == null ? padStartOf(state, speech.language) : padStartIn(own),
  );
  const [pad, step] = useReducer(stepped, start.pad);
  const names = useMemo(() => namesIn(speech), [speech]);
  const waits = busy(pad);
  const loads = pad.floor.reading === 'loading' && state !== 'loading';
  const { returnsAfterMs, live } = start.start;
  useKept(pad.floor.server, () => padAnswered(pad, names).floor.server);

  useEffect(() => {
    if (!waits) return undefined;
    const wait = setTimeout(() => step({ answer: names }), ANSWERS_MS);

    return () => clearTimeout(wait);
  }, [waits, names]);
  useEffect(() => {
    if (!loads) return undefined;
    const wait = setTimeout(() => step({ act: 'loaded' }), LOADS_MS);

    return () => clearTimeout(wait);
  }, [loads]);
  useEffect(() => {
    if (returnsAfterMs == null) return undefined;
    const wait = setTimeout(() => step({ act: 'online', online: true }), returnsAfterMs);

    return () => clearTimeout(wait);
  }, [returnsAfterMs]);
  useEffect(() => {
    if (live == null) return undefined;
    const wait = setTimeout(() => step({ act: 'live', change: live }), LIVE_MS);

    return () => clearTimeout(wait);
  }, [live]);

  return { start, pad, act: step as (step: Step) => void };
}
