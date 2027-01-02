import type { RefObject } from 'react';

import './SettingsParts.css';
import './EventsList.css';
import './desk.css';
import './OutsideCard.css';

const PIECES = [1, 2, 3, 4, 5];

/** The event's card on Overview for someone from outside its organisation (sc-71). */
export function OutsideCard({
  name,
  cover,
  when,
  venue,
  level,
  heading,
}: {
  name: string;
  cover: string;
  when: string;
  venue: string | null;
  level: string;
  heading?: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <section
      className={`ev-card outside-card today-cover is-${cover}`}
      aria-labelledby="outside-event-name"
    >
      <span className="ev-scrim" aria-hidden="true" />
      {PIECES.map((piece) => (
        <span key={piece} className={`desk-piece p${piece}`} aria-hidden="true" />
      ))}
      <div className="ev-card-inner">
        <p className="desk-on-card">{when}</p>
        <h1 id="outside-event-name" ref={heading} className="ev-card-name" tabIndex={-1}>
          {name}
        </h1>
        <p className="desk-on-card">{venue}</p>
        <p className="desk-on-card">{level}</p>
      </div>
    </section>
  );
}
