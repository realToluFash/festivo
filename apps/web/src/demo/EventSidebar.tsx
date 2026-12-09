import { Link } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { AREAS, type Area, type Card, type SampleEvent, cardOf } from './events.ts';
import { EventSideCard } from '../components/EventSideCard.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { type NavArea, SIDE_AREA_GLYPHS } from '../components/eventSideAreas.ts';
import { areaPath } from './handoff.ts';
import { OrgSwitcher } from './OrgSwitcher.tsx';
import { SAMPLE } from './rules.ts';
import type { Tell } from '../components/SettingsParts.tsx';
import { SearchRow } from './Search.tsx';
import './narrowDesk.css';
import './wideDesk.css';
import './deskReflow.css';

interface Reader {
  name: string;
  initials: string;
  role: string;
}

const OWNER: Reader = { name: SAMPLE.name, initials: 'FA', role: 'Owner' };

function whenOf(card: Card): string {
  return card.tags.map((tag) => tag.word).join(' · ');
}

/** Inside an event the sidebar is the event's, as on the web's People branch (sc-29915): ‹ Events and the event, its areas, Settings and you. The lit area is Ink, as the shell's. */
export function EventSidebar({
  event,
  area,
  now,
  tell,
  inert,
  waiting = null,
  menuLine = null,
  without = [],
  reader = OWNER,
  places = null,
}: {
  event: SampleEvent;
  area: Area;
  now: Date;
  tell: Tell;
  inert: boolean;
  waiting?: { line: string; name: string } | null;
  /** The Menu link's line while a course isn't ready (sc-3902). */
  menuLine?: string | null;
  without?: readonly Area[];
  reader?: Reader | undefined;
  /** sc-3982's demo: every area the product's sidebar can show, Service included, each kept on one page so the assistant stays open. */
  places?: { areas: readonly NavArea[]; on: NavArea; pathOf: (area: NavArea) => string } | null;
}) {
  return (
    <nav className="today-side ev-side" aria-label={event.name} inert={inert}>
      <div className="today-logo">
        <Brand lockup />
      </div>
      <OrgSwitcher tell={tell} toast />
      <SearchRow />
      <div className="ev-side-event">
        <Link className="today-place ev-side-back" to="/demo/events">
          <Glyph name="back" size={17} weight={2.4} />
          Events
        </Link>
        <EventSideCard
          event={{ name: event.name, mesh: event.mesh, photo: event.photo ? 'standIn' : null }}
          when={whenOf(cardOf(event, now))}
        />
      </div>
      <ul className="today-places">
        {places != null &&
          places.areas.map((one) => (
            <li key={one}>
              <Link
                className={one === places.on ? 'today-place is-on' : 'today-place'}
                to={places.pathOf(one)}
                aria-current={one === places.on ? 'page' : undefined}
              >
                <Glyph name={one === 'service' ? 'flame' : SIDE_AREA_GLYPHS[one]} />
                {one === 'service' ? 'Service' : AREAS.find((each) => each.area === one)?.name}
              </Link>
            </li>
          ))}
        {places == null &&
          AREAS.filter((one) => !without.includes(one.area)).map((one) => {
            const sub =
              one.area === 'messages'
                ? (waiting?.line ?? null)
                : one.area === 'menu'
                  ? menuLine
                  : null;

            return (
              <li key={one.area}>
                <Link
                  className={[
                    'today-place',
                    one.area === area && 'is-on',
                    sub != null && 'has-line',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  to={areaPath(event.id, one.area)}
                  aria-current={one.area === area ? 'page' : undefined}
                  aria-label={one.area === 'messages' && waiting != null ? waiting.name : undefined}
                >
                  <Glyph name={SIDE_AREA_GLYPHS[one.area]} />
                  {sub != null ? (
                    <span className="ev-side-two">
                      <span>{one.name}</span>
                      <span className="ev-side-sub">{sub}</span>
                    </span>
                  ) : (
                    one.name
                  )}
                </Link>
              </li>
            );
          })}
      </ul>
      <div className="today-grow" />
      <div className="today-places">
        <Link className="today-place" to="/demo/settings">
          <Glyph name="settings" />
          Settings
        </Link>
        <button
          type="button"
          className="today-person"
          aria-label={`${reader.name}, ${reader.role}`}
          onClick={() => tell('Your account has its own design.')}
        >
          <span className="today-avatar today-cover is-draft" aria-hidden="true">
            {reader.initials}
          </span>
          <span className="today-grow today-person-words" aria-hidden="true">
            <span className="today-person-name">{reader.name}</span>
            <span className="today-person-role">{reader.role}</span>
          </span>
          <Glyph name="updown" size={15} />
        </button>
      </div>
    </nav>
  );
}
