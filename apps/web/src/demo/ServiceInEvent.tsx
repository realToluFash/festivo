import { useState } from 'react';
import { Navigate, useParams } from 'react-router';

import { Crumb } from '../components/EventPageParts.tsx';
import { DemoBell } from './DemoBell.tsx';
import { AREA_NAMES } from './assistantPanel.ts';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { EVENT_WORDS, clockOf, sampleEvent } from './events.ts';
import { FloorLayers, FloorMain } from './ServiceFire.tsx';
import { useFloor } from './useFloor.ts';
import './howItsGoing.css';
import './serviceFire.css';
import './serviceInEvent.css';

/** /demo/events/:id/service (sc-174312): sc-4009's floor lead page before Start service, inside the event as the product's /app/events/:id/service. */
export function ServiceInEventPage() {
  const { id } = useParams();
  const [event] = useState(() => sampleEvent(id));
  const { s, act } = useFloor('notStarted');

  if (event == null) return <Navigate to="/demo/events" replace />;

  return (
    <EventsShell
      renderSide={(tell, covered) => (
        <EventSidebar
          event={event}
          area="service"
          now={clockOf(null)}
          tell={tell}
          inert={covered}
        />
      )}
    >
      {(tell) => (
        <div className="hig-main sie">
          <div className="sie-top">
            <Crumb
              to="/demo/events"
              back={EVENT_WORDS.back}
              name={event.name}
              area={{ label: AREA_NAMES.service, event: `/demo/events/${event.id}` }}
            >
              <DemoBell tell={tell} />
            </Crumb>
          </div>
          <FloorMain s={s} act={act} event={event.name} />
          <FloorLayers s={s} act={act} />
        </div>
      )}
    </EventsShell>
  );
}
