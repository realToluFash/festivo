import { createContext, useContext, useEffect, useRef } from 'react';

import { useFrameWord } from '../events/EventFrame.tsx';
import type { AreaKey } from '../events/EventsSample.ts';
import { TOLD, type Told } from '../overviewStages/overviewStagesSample.ts';
import type { Floor } from './seatingRoomFlow.ts';
import type { Desk } from './seatingRoomRules.ts';

export interface InEvent {
  told: Told;
  floor: Floor;
  keep: (desk: Desk | null) => void;
  ways: Partial<Record<AreaKey, () => void>>;
}

/** Null for a state of the boards, whose plan belongs to no event. */
export const SeatingInEvent = createContext<InEvent | null>(null);

/** What the Overview tells of the plan's event: the wedding's, for a state of the boards. */
export function useTold(): Told {
  return useContext(SeatingInEvent)?.told ?? TOLD.planning;
}

export function useToArea(onElse: (what: string) => void): (next: AreaKey) => void {
  const ways = useContext(SeatingInEvent)?.ways;
  const word = useFrameWord();

  return (next) => {
    if (next === 'seating') return;
    const way = ways?.[next];
    if (way == null) onElse(word(next));
    else way();
  };
}

/** Gives the event each change its plan's server has taken, and answers a save still on its way when the page is left. */
export function useKept(server: Desk | null, answered: () => Desk | null): void {
  const keep = useContext(SeatingInEvent)?.keep;
  const last = useRef(server);
  const leaves = useRef(() => undefined as void);

  useEffect(() => {
    const give = (desk: Desk | null) => {
      if (desk === last.current) return;
      last.current = desk;
      keep?.(desk);
    };
    give(server);
    leaves.current = () => give(answered());
  });
  useEffect(() => () => leaves.current(), []);
}
