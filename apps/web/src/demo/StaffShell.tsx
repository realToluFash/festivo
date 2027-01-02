import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import type { Tell } from '../components/SettingsParts.tsx';
import { AssistantAside, AssistantButton, AssistantProvider } from './AssistantPanel.tsx';
import { AREA_NAMES, AW, panelStateOf, startOf } from './assistantPanel.ts';
import { DemoBell } from './DemoBell.tsx';
import { EventsShell } from './EventParts.tsx';
import type { SampleEvent } from './events.ts';
import { useToRowWords } from './useToRowWords.ts';

/** An event's Staff page with sc-3982's Assistant, closed unless `?assistant=` names one of its states (sc-213934 #221015). */
export function StaffShell({
  event,
  renderSide,
  children,
}: {
  event: SampleEvent;
  renderSide: (tell: Tell, covered: boolean) => ReactNode;
  children: (tell: Tell) => ReactNode;
}) {
  const [params] = useSearchParams();
  const start = startOf(panelStateOf(params.get('assistant')));

  return (
    <AssistantProvider start={start}>
      <EventsShell
        renderSide={renderSide}
        renderAside={(tell, covered) => (
          <AssistantAside
            start={start}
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

/** The crumb row's end on every Staff tab: Assistant, then the bell, as the product's `AssistantTop`. */
export function StaffTopEnd({ tell }: { tell: Tell }) {
  const words = useToRowWords().assistant ?? AW;

  return (
    <div className="ap-top">
      <AssistantButton words={words} />
      <DemoBell tell={tell} />
    </div>
  );
}
