import type { ReactNode } from 'react';

import type { Tell } from '../components/SettingsParts.tsx';
import { AssistantAside, AssistantButton, AssistantProvider } from './AssistantPanel.tsx';
import { AREA_NAMES, AW, startOf } from './assistantPanel.ts';
import { DemoBell } from './DemoBell.tsx';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import type { SampleEvent } from './events.ts';
import { keptInbox, waitingLine } from './messages.ts';
import { useToRowWords } from './useToRowWords.ts';

const CLOSED = startOf('closed');

/** The shell every page of the event's Staff area stands in, with the assistant's panel beside it, as the product's shell has (sc-3982). */
export function StaffShell({
  event,
  now,
  children,
}: {
  event: SampleEvent;
  now: Date;
  children: (tell: Tell) => ReactNode;
}) {
  return (
    <AssistantProvider start={CLOSED}>
      <EventsShell
        renderSide={(tell, covered) => (
          <EventSidebar
            event={event}
            area="staff"
            now={now}
            tell={tell}
            inert={covered}
            waiting={waitingLine(keptInbox())}
          />
        )}
        renderAside={(tell, covered) => (
          <AssistantAside
            start={CLOSED}
            eventId={event.id}
            eventName={event.name}
            areaName={AREA_NAMES.staff}
            tell={tell}
            inert={covered}
          />
        )}
      >
        {children}
      </EventsShell>
    </AssistantProvider>
  );
}

/** The end of a Staff page's top row: Assistant, then the bell. */
export function StaffTop({ tell }: { tell: Tell }) {
  const words = useToRowWords().assistant ?? AW;

  return (
    <>
      <AssistantButton words={words} />
      <DemoBell tell={tell} />
    </>
  );
}
