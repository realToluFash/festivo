import { type ComponentProps, useEffect, useEffectEvent, useReducer, useRef } from 'react';

import { useShell } from '../../components/settingsShell.ts';
import type { Shown } from '../events/EventsModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import type { SampleGuest } from '../guests/GuestsSample.ts';
import { type Action, reduce } from './SeatingActs.ts';
import type { SeatingState } from './SeatingModel.ts';
import { SeatingGuest } from './SeatingGuest.tsx';
import { SeatingPhone } from './SeatingPhone.tsx';
import { AssistantProvider, useAssistant } from '../assistant/AssistantState.tsx';
import { type Seated, useSeatAssist } from '../assistant/SeatProposal.tsx';
import { startOf as assistantStartOf } from '../assistant/assistantModel.ts';
import { marksKey } from '../assistant/seatProposal.ts';
import { planningOf, startOf } from './SeatingStart.ts';
import { SeatingTablet } from './SeatingTablet.tsx';

const SAVE_MS = 700;
const PRINT_MS = 1500;
const LOAD_MS = 1200;
const REFRESH_MS = 1000;
/** How long after the state opens the connection comes back, or a colleague's change lands: long enough to see the moment before. */
const LIVE_MS = 2500;

/** Each wait is its own timer, so a save landing never restarts a document being prepared. */
function useWait(
  off: boolean,
  ms: number,
  go: (action: Action) => void,
  type: 'saved' | 'printed' | 'loaded' | 'refreshed' | 'online' | 'offline' | 'arrive',
) {
  useEffect(() => {
    if (off) return undefined;
    const timer = setTimeout(() => go({ type }), ms);
    return () => clearTimeout(timer);
  }, [off, ms, go, type]);
}

const CLOSED = { ...assistantStartOf('closed'), area: 'seating' as const };

/** sc-177723 #185312: companionsLeft's top carries the Assistant before the bell, closed, as the product's Seating does. */
export function SeatingScreen(props: ComponentProps<typeof SeatingArea>) {
  const screen = <SeatingArea {...props} />;
  const held = useAssistant();

  return props.state === 'companionsLeft' && held == null ? (
    <AssistantProvider start={CLOSED}>{screen}</AssistantProvider>
  ) : (
    screen
  );
}

/** Seating A in the event's frame, on sample data: nothing reaches the API, and each wait is a timer. */
function SeatingArea({
  state,
  event,
  now,
  more,
  onMore,
  onArea,
  onRemind,
}: {
  state: SeatingState | null;
  event: Shown;
  now: Date;
  more: boolean;
  onMore: (open: boolean) => void;
  onArea: (area: AreaKey) => void;
  /** sc-155983: Send reminder on a seated guest's details opens New message with them chosen, as in Guests. */
  onRemind: (guest: SampleGuest) => void;
}) {
  const { layout } = useShell();
  const assist = useSeatAssist();
  const [m, go] = useReducer(reduce, null, () =>
    assist == null ? startOf(state, layout) : planningOf(assist.start.seating, layout),
  );
  const applied = useRef<ReadonlyMap<string, Seated>>(new Map());
  const seated = assist?.seated;
  const marks = assist?.marks;
  const report = assist?.report;

  // sc-147449: the seats the card accepted (or a colleague took) land as a live seat does, and go again on Undo; replayed whenever Seating opens.
  useEffect(() => {
    if (seated == null) return;
    const now = new Map(seated.map((one) => [one.key, one]));
    for (const [key, one] of applied.current)
      if (!now.has(key)) go({ type: 'assistUnseat', marks: one.marks, parties: one.parties });
    for (const [key, one] of now)
      if (!applied.current.has(key)) go({ type: 'assistSeat', marks: one.marks });
    applied.current = now;
  }, [seated]);

  const marked = useEffectEvent(() => {
    if (marks != null) go({ type: 'assistMarks', marks });
  });
  const marksAt = marksKey(marks ?? []);
  useEffect(() => marked(), [marksAt]);

  useEffect(() => {
    report?.({ items: m.items, tray: m.tray }, m.offline);
  }, [report, m.items, m.tray, m.offline]);

  useWait(m.held || m.save !== 'saving', SAVE_MS, go, 'saved');
  useWait(m.held || m.preparing == null, PRINT_MS, go, 'printed');
  useWait(m.held || m.load !== 'loading', LOAD_MS, go, 'loaded');
  useWait(m.held || !m.refreshing, REFRESH_MS, go, 'refreshed');
  useWait(!m.comingBack, LIVE_MS, go, 'online');
  useWait(!m.goingOff, LIVE_MS, go, 'offline');
  useWait(m.incoming == null, LIVE_MS, go, 'arrive');

  const props = { m, go, event, now, more, onMore, onArea };
  if (layout === 'phone') return <SeatingPhone {...props} />;
  return m.guest == null ? (
    <SeatingTablet {...props} />
  ) : (
    <SeatingGuest {...props} onRemind={onRemind} />
  );
}
