import { useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useMemo, useRef, useState } from 'react';

import { AREAS } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { EventsShell } from '../events/Route.tsx';
import { AreaOfEvent } from '../overviewStages/AreaOfEvent.tsx';
import { VIEWER, VIEWER_LOOKING } from '../overviewStages/overviewStagesSample.ts';
import {
  type Seen,
  arrive,
  guestsIn,
  keepVisit,
  planIn,
  seatedAs,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { useEventWays, useToGuests } from '../overviewStages/useEventWays.ts';
import { eventFloor } from './eventFloor.ts';
import type { Floor } from './seatingRoomFlow.ts';
import type { Desk } from './seatingRoomRules.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { SeatingInEvent } from './seatingInEvent.ts';

function openIn(id: string): { seen: Seen; floor: Floor | null } {
  const { seen } = arrive('planning', id);

  return { seen, floor: eventFloor(visitNow(), id) };
}

const leftOf = (id: string) => ({ desk: planIn(visitNow(), id), guests: guestsIn(visitNow(), id) });

/** An event's own plan as the visit has it, opened again when it or the guest list was changed on another page. */
export function SeatingOfEvent({ id, children }: { id: string; children: ReactNode }) {
  const [{ opened, times }, setOpened] = useState(() => ({ opened: openIn(id), times: 0 }));
  const left = useRef<ReturnType<typeof leftOf> | null>(null);
  const { seen, floor } = opened;
  const { language } = useSpeech();

  useFocusEffect(
    useCallback(() => {
      const was = left.current;
      const now = leftOf(id);
      left.current = now;
      if (was != null && (was.desk !== now.desk || was.guests !== now.guests))
        setOpened((before) => ({ opened: openIn(id), times: before.times + 1 }));
    }, [id]),
  );
  const keep = useCallback(
    (desk: Desk | null) => {
      keepVisit(seatedAs(visitNow(), id, desk));
      left.current = leftOf(id);
    },
    [id],
  );

  if (floor == null) return <AreaOfEvent id={id} area="seating" language={language} />;
  const page = (
    <Within key={times} seen={seen} floor={floor} keep={keep}>
      {children}
    </Within>
  );

  return seen.told.reader === VIEWER ? (
    <EventsShell uplifted looking={VIEWER_LOOKING}>
      {page}
    </EventsShell>
  ) : (
    <EventsShell uplifted>{page}</EventsShell>
  );
}

function Within({
  seen,
  floor,
  keep,
  children,
}: {
  seen: Seen;
  floor: Floor;
  keep: (desk: Desk | null) => void;
  children: ReactNode;
}) {
  const { told } = seen;
  const byWord = useEventWays(seen, useSpeech().language);
  const toGuests = useToGuests(told);
  const inEvent = useMemo(
    () => ({
      told,
      floor,
      keep,
      ways: {
        guests: () => toGuests(),
        ...Object.fromEntries(
          AREAS.filter((area) => area !== 'guests' && area !== 'seating').map((area) => [
            area,
            byWord[AREA_WORDS[area]],
          ]),
        ),
      },
    }),
    [told, floor, keep, byWord, toGuests],
  );

  return <SeatingInEvent.Provider value={inEvent}>{children}</SeatingInEvent.Provider>;
}
