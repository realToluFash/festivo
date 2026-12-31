import { useContext, useEffect, useMemo, useReducer, useState } from 'react';

import { SeatingInEvent, useKept } from './seatingInEvent.ts';
import { type Act, type Floor, type Named, acted, answered } from './seatingRoomFlow.ts';
import { type StateKey, startIn, startOf } from './seatingRoomStates.ts';
import { type Language, tableNamed } from './seatingRoomWords.ts';

export const ANSWERS_MS = 600;
export const LOADS_MS = 900;
export const LIVE_MS = 5000;

type Step = Act | { act: 'answered'; named: Named };

function stepped(floor: Floor, step: Step): Floor {
  return step.act === 'answered' ? answered(floor, step.named) : acted(floor, step);
}

/** One live plan for the whole visit: what is pressed is saved by a server that takes a moment, as the real one does. */
export function useSeatingDesk(state: StateKey, language: Language) {
  const own = useContext(SeatingInEvent)?.floor;
  const [start] = useState(() => (own == null ? startOf(state, language) : startIn(own)));
  const [floor, step] = useReducer(stepped, start.floor);
  const named = useMemo(() => tableNamed(language), [language]);
  const { sending, reading } = floor;
  const { returnsAfterMs, live } = start;
  useKept(floor.server, () => answered(floor, named).server);

  useEffect(() => {
    if (sending == null) return undefined;
    const wait = setTimeout(() => step({ act: 'answered', named }), ANSWERS_MS);

    return () => clearTimeout(wait);
  }, [sending, named]);
  useEffect(() => {
    if (reading !== 'loading' || state === 'loading') return undefined;
    const wait = setTimeout(() => step({ act: 'loaded' }), LOADS_MS);

    return () => clearTimeout(wait);
  }, [reading, state]);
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

  return { start, floor, act: step as (act: Act) => void };
}
