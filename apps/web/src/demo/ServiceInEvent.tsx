import { useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router';

import { Crumb } from '../components/EventPageParts.tsx';
import { DemoBell } from './DemoBell.tsx';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { clockOf, sampleEvent } from './events.ts';
import { FloorLayers, FloorMain } from './ServiceFire.tsx';
import { serviceCrumb, serviceEvent } from './serviceInEvent.ts';
import { useFloor } from './useFloor.ts';
import './howItsGoing.css';
import './serviceFire.css';
import './serviceInEvent.css';

/** /demo/events/:id/service (sc-174312): sc-4009's floor lead page before Start service, inside the event as the product's /app/events/:id/service. Its breadcrumb is read by ?locale= and ?state=longName (sc-219607). */
export function ServiceInEventPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const [sample] = useState(() => sampleEvent(id));
  const { s, act } = useFloor('notStarted');

  if (sample == null) return <Navigate to="/demo/events" replace />;

  const event = serviceEvent(sample, params.get('state'));
  const words = serviceCrumb(params.get('locale'));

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
              back={words.events}
              name={event.name}
              area={{ label: words.service, event: `/demo/events/${event.id}` }}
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
