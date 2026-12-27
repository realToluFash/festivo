import { Link, useParams, useSearchParams } from 'react-router';

import { NAV_AREAS, type NavArea } from '../components/eventSideAreas.ts';
import { Glyph } from '../components/Glyph.tsx';
import { AssistantAside, AssistantButton, AssistantProvider } from './AssistantPanel.tsx';
import { DemoBell } from './DemoBell.tsx';
import { DraftAside } from './DraftMessage.tsx';
import { DRAFT_STATES, DRAFT_STATE_NAMES, draftStartOf, draftStateOf } from './draftMessage.ts';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import { AREA_NAMES, PANEL_STATES, STATE_NAMES, panelStateOf, startOf } from './assistantPanel.ts';
import { WEDDING, guestsAt } from './guests.ts';
import { CLOCKS, sampleEvent } from './events.ts';

const AT = (id: string) => `/demo/events/${id}/assistant`;

function areaOf(value: string | null): NavArea {
  return NAV_AREAS.find((one) => one === value) ?? 'guests';
}

/** sc-3982: every area's header with its Assistant button, the panel kept open and its conversation kept as the person moves between areas; the area's own page is its own story's. */
export function AssistantAreas() {
  const { id = WEDDING } = useParams();
  const [params] = useSearchParams();
  const event = sampleEvent(id) ?? sampleEvent(WEDDING);
  const area = areaOf(params.get('area'));
  const drafting = area === 'overview' ? draftStateOf(params.get('draft')) : null;
  const [first] = [startOf(panelStateOf(drafting == null ? params.get('state') : 'empty'))];

  if (event == null) return null;

  return (
    <AssistantProvider start={first}>
      <EventsShell
        renderSide={(tell, covered) => (
          <EventSidebar
            event={event}
            area="guests"
            now={CLOCKS.rest}
            tell={tell}
            inert={covered}
            places={{
              areas: NAV_AREAS,
              on: area,
              pathOf: (one) => `${AT(event.id)}?area=${one}`,
            }}
          />
        )}
        renderAside={(tell, covered) =>
          drafting != null ? (
            <DraftAside
              start={draftStartOf(drafting)}
              area="overview"
              eventId={event.id}
              eventName={event.name}
              tell={tell}
              inert={covered}
              composer={null}
            />
          ) : (
            <AssistantAside
              start={first}
              eventId={event.id}
              eventName={event.name}
              areaName={AREA_NAMES[area]}
              tell={tell}
              inert={covered}
            />
          )
        }
      >
        {(tell) => (
          <div className="desk-page ev-page">
            <div className="ev-wide">
              <div className="ev-crumb-row">
                <nav className="ev-crumb" aria-label="Breadcrumb">
                  <ol>
                    <li className="ev-crumb-part">
                      <Link to="/demo/events">Events</Link>
                    </li>
                    <li className="ev-crumb-part">
                      <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                      <Link className="ev-crumb-name" to={`/demo/events/${event.id}`}>
                        {event.name}
                      </Link>
                    </li>
                    {area !== 'overview' && (
                      <li className="ev-crumb-part" aria-current="page">
                        <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                        <span className="ev-crumb-name">{AREA_NAMES[area]}</span>
                      </li>
                    )}
                  </ol>
                </nav>
                <AssistantButton />
                <DemoBell tell={tell} />
              </div>
              <header className="gs-top ap-area-top">
                <h1 className="gs-title">{area === 'overview' ? event.name : AREA_NAMES[area]}</h1>
              </header>
              <div className="ap-stand-in">
                <p>
                  {AREA_NAMES[area]}’s own page is its own story’s design. This story adds the
                  header’s Assistant button and the panel beside the page.
                </p>
                {area === 'guests' && (
                  <Link className="ap-link" to={guestsAt(event.id, { assistant: 'empty' })}>
                    Guests, with the panel beside it
                  </Link>
                )}
              </div>
            </div>
          </div>
        )}
      </EventsShell>
    </AssistantProvider>
  );
}

export const ASSISTANT_PAGES: readonly {
  name: string;
  states: readonly { to: string; name: string }[];
}[] = [
  {
    name: 'The panel beside Guests (sc-3982) · 1280 × 800',
    states: PANEL_STATES.map((state) => ({
      to: guestsAt(WEDDING, { assistant: state }),
      name: STATE_NAMES[state],
    })),
  },
  {
    name: 'Each area’s header with its Assistant button, closed and open (sc-3982)',
    states: NAV_AREAS.flatMap((area) => [
      { to: `${AT(WEDDING)}?area=${area}`, name: `${AREA_NAMES[area]}, closed` },
      { to: `${AT(WEDDING)}?area=${area}&state=empty`, name: `${AREA_NAMES[area]}, open` },
    ]),
  },
  {
    name: 'The assistant drafts a message, used in Messages (sc-3994) · 1280 × 800',
    states: [
      ...DRAFT_STATES.map((state) => ({
        to: `/demo/events/${WEDDING}/messages?assistant=${state}`,
        name: DRAFT_STATE_NAMES[state],
      })),
      {
        to: `/demo/events/${WEDDING}/messages?assistant=beside&state=countPending`,
        name: 'beside, then Use this draft: Hasn’t replied is counted, then 25 guests (sc-203614)',
      },
      {
        to: `/demo/events/${WEDDING}/messages?assistant=beside&state=countPendingNobody`,
        name: 'beside, then Use this draft: Hasn’t replied is counted, then nobody (sc-203614)',
      },
      {
        to: `${AT(WEDDING)}?area=overview&draft=chipsReminder`,
        name: 'overview: Overview’s three chips, sc-3992’s two first, the reminder third',
      },
    ],
  },
];
