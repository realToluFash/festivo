import { EventsShell } from '../events/Route.tsx';
import type { Language } from '../replyBy/replyByWords.ts';
import { NewEvent } from './NewEvent.tsx';
import { type CardKey, type Opener, type StateKey, startOf } from './newEventStates.ts';

/** New event over nothing but the demo's shell, as each opener has it. */
export function NewEventDemo({
  state,
  language,
  from,
  at,
}: {
  state: StateKey;
  language: Language;
  /** Where Cancel goes back to: an enquiry's own state goes back to the enquiry. */
  from: Opener | null;
  /** Another card in sight than the state's own. */
  at: CardKey | undefined;
}) {
  const start = startOf(state);
  const opens = at == null ? start.opens : { ...start.opens, at };

  return (
    <EventsShell>
      <NewEvent
        start={{ ...start, opens }}
        language={language}
        opener={from ?? (start.enquiry ? 'enquiry' : 'today')}
      />
    </EventsShell>
  );
}
