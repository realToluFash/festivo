import { type ReactNode, useEffect, useState } from 'react';

import { AUTO_KEYS, AW } from './automaticMessages.ts';
import { DemoBell } from './DemoBell.tsx';
import { EventUnavailable } from './EventLinkStates.tsx';
import { EventsShell } from './EventParts.tsx';
import { TODAY_IDS, sampleEvent } from './events.ts';
import { EventNotLoaded } from './KeptOffline.tsx';
import {
  type EventLoad,
  type EventLoadState,
  EVENT_LOAD_MS,
  eventAnswerOf,
} from './messagesEventLoad.ts';
import { MESSAGES_WORD } from './messagesWords.ts';
import { SIDEBAR_EVENTS } from './settings.ts';
import { TodaySidebar } from './TodaySidebar.tsx';
import './messages.css';
import '../routes/app/events/automaticMessages.css';

const LOADING = 'Loading the event…';

/** sc-130910: Messages' address is known before the event is, so the frame stands where Messages will, and the bell never moves. */
export function MessagesEventLoad({
  id,
  state,
  automatic,
  children,
}: {
  id: string;
  state: EventLoadState;
  automatic: boolean;
  children: ReactNode;
}) {
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<EventLoad>('loading');

  useEffect(() => {
    if (load !== 'loading') return undefined;
    const later = window.setTimeout(() => setLoad(eventAnswerOf(state, attempt)), EVENT_LOAD_MS);

    return () => window.clearTimeout(later);
  }, [load, state, attempt]);

  if (load === 'loaded') return children;
  if (load === 'unavailable') return <EventUnavailable id={id} />;
  if (load === 'failed')
    return (
      <EventNotLoaded
        id={id}
        onRetry={() => {
          setAttempt((count) => count + 1);
          setLoad('loading');
        }}
      />
    );

  return <MessagesWaiting id={id} automatic={automatic} />;
}

function MessagesWaiting({ id, automatic }: { id: string; automatic: boolean }) {
  return (
    <EventsShell
      renderSide={(tell, covered) => (
        <TodaySidebar
          events={SIDEBAR_EVENTS.filter(
            (key) => TODAY_IDS[key] !== id && sampleEvent(TODAY_IDS[key]) != null,
          )}
          tell={tell}
          listing
          inert={covered}
        />
      )}
    >
      {(tell) => (
        <div className="mg" aria-busy="true">
          <section className="mg-list" aria-label={MESSAGES_WORD}>
            <div className="mg-list-top">
              <h1 className="mg-title">{MESSAGES_WORD}</h1>
            </div>
            <div className="mg-list-body">
              <ul className="mg-rows" aria-hidden="true">
                <li className="mg-bones b0" data-bone="automatic">
                  <span className="mg-bone-face" />
                  <span className="mg-bone-words">
                    <span className="mg-bone-title" />
                    <span className="mg-bone-line" />
                  </span>
                </li>
              </ul>
              <div className="mg-loading" role="status">
                <p>{LOADING}</p>
                <ul aria-hidden="true">
                  {[1, 2, 3, 4, 5, 6].map((one) => (
                    <li key={one} className={`mg-bones b${one}`}>
                      <span className="mg-bone-face" />
                      <span className="mg-bone-words">
                        <span className="mg-bone-title" />
                        <span className="mg-bone-line" />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
          {automatic ? (
            <section className="mg-pane">
              <div className="am-pane">
                <div className="mg-bell-row">
                  <h2 className="am-heading">{AW.heading}</h2>
                  <div className="mg-bell-at">
                    <DemoBell tell={tell} />
                  </div>
                </div>
                <div className="am-card" aria-hidden="true">
                  <ul className="am-rows">
                    {AUTO_KEYS.map((key) => (
                      <li key={key} className="am-row am-bones">
                        <span className="am-bone am-bone-title" />
                        <span className="am-bone am-bone-line" />
                        <span className="am-bone am-bone-inset" />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          ) : (
            <section className="mg-pane is-loading">
              <div className="mg-bell-row">
                <div className="mg-bell-at">
                  <DemoBell tell={tell} />
                </div>
              </div>
              <span className="mg-bone-bubble is-right b1" aria-hidden="true" />
              <span className="mg-bone-bubble b2" aria-hidden="true" />
              <span className="mg-bone-bubble is-right b3" aria-hidden="true" />
              <span className="mg-bone-bubble b4" aria-hidden="true" />
            </section>
          )}
        </div>
      )}
    </EventsShell>
  );
}
