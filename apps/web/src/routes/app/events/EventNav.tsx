import type { OrganisationEvent } from '@soirely/api-client';
import { isPlaceholderEventArea, shownPhase } from '@soirely/domain';
import { type MouseEvent, type ReactNode, useEffect, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useMatch, useNavigate } from 'react-router';

import { EventSideCard } from '../../../components/EventSideCard.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { NAV_AREAS, type NavArea, SIDE_AREA_GLYPHS } from '../../../components/eventSideAreas.ts';
import { cardTags, listEventOf, shownEvent } from '../../../eventsList.ts';
import { useLoadedAt, useServerNow } from '../../../serverNow.ts';
import { canOn } from '../../../session.ts';
import { PAGE_NEEDS } from './handoff.ts';
import { countWords } from './messagesConversations.ts';
import { useMessagesCount } from './useMessagesCount.ts';

export interface InsideEvent {
  eventId: string;
  /** People (sc-29915) is the web's own entry after the areas, which both clients share. */
  area: NavArea;
  /** The event's page itself, on Overview: an area chosen from here is the one entry Back returns past. */
  onPage: boolean;
}

export function eventAreaPath(eventId: string, area: NavArea): string {
  const page = `/app/events/${encodeURIComponent(eventId)}`;

  return area === 'overview' ? page : `${page}/${area}`;
}

let shown: { eventId: string; event: OrganisationEvent } | null = null;
const heard = new Set<() => void>();

function told(): void {
  heard.forEach((listener) => listener());
}

/** The event, once its page has loaded it, for the head of the event's sidebar. */
export function useShowEvent(eventId: string, event: OrganisationEvent | undefined): void {
  useEffect(() => {
    if (event == null) return;
    const mine = { eventId, event };
    shown = mine;
    told();

    return () => {
      if (shown !== mine) return;
      shown = null;
      told();
    };
  }, [eventId, event]);
}

export function useShownEvent(eventId: string | undefined): OrganisationEvent | undefined {
  const now = useSyncExternalStore(
    (listener) => {
      heard.add(listener);
      return () => heard.delete(listener);
    },
    () => shown,
  );

  return now != null && now.eventId === eventId ? now.event : undefined;
}

let menuReady: { eventId: string; ready: number; courses: number } | null = null;

/** The Menu page's count of ready courses, for the line under Menu in the event's sidebar while some course isn't ready (sc-3904). */
export function useShowMenuReady(eventId: string, ready: number, courses: number): void {
  useEffect(() => {
    if (ready >= courses) return;
    const mine = { eventId, ready, courses };
    menuReady = mine;
    told();

    return () => {
      if (menuReady !== mine) return;
      menuReady = null;
      told();
    };
  }, [eventId, ready, courses]);
}

function useMenuReady(eventId: string): { ready: number; courses: number } | null {
  const now = useSyncExternalStore(
    (listener) => {
      heard.add(listener);
      return () => heard.delete(listener);
    },
    () => menuReady,
  );

  return now != null && now.eventId === eventId ? now : null;
}

let gone: string | null = null;

/** An event its page found deleted or never there (sc-1468), never loaded in this tab and opened offline (sc-65646), or Overview's not loaded yet (sc-80863): the shell shows the organisation's sidebar instead of the event's. */
export function useGoneEvent(eventId: string, isGone: boolean): void {
  useEffect(() => {
    if (!isGone) return;
    gone = eventId;
    told();

    return () => {
      if (gone !== eventId) return;
      gone = null;
      told();
    };
  }, [eventId, isGone]);
}

function useGone(): string | null {
  return useSyncExternalStore(
    (listener) => {
      heard.add(listener);
      return () => heard.delete(listener);
    },
    () => gone,
  );
}

/** Inside an event: its page, an area, All dates, its Guests page, Edit details (sc-22103) and the Schedule's run view (sc-1404); not one found gone. */
export function useInsideEvent(): InsideEvent | null {
  const inside = useRoutedEvent();
  const goneId = useGone();

  return inside != null && inside.eventId === goneId ? null : inside;
}

function useRoutedEvent(): InsideEvent | null {
  const page = useMatch('/app/events/:eventId');
  const part = useMatch('/app/events/:eventId/:part/*');

  if (page?.params.eventId != null && page.params.eventId !== 'new') {
    return { eventId: page.params.eventId, area: 'overview', onPage: true };
  }

  const eventId = part?.params.eventId;
  const name = part?.params.part ?? '';

  if (eventId == null) return null;
  if (name === 'edit' || name === 'dates' || name === 'how-service-went')
    return { eventId, area: 'overview', onPage: false };
  if (name === 'run') return { eventId, area: 'schedule', onPage: false };
  if (
    name === 'guests' ||
    name === 'people' ||
    name === 'service' ||
    isPlaceholderEventArea(name)
  ) {
    return { eventId, area: name, onPage: false };
  }

  return null;
}

/** The event's own sidebar, as Events-A-Desk draws it: ‹ Events, the event's card, and its areas. Choosing an area replaces the one showing, so Back from any area returns to the page on Overview. */
export function EventNav({
  inside,
  onFollow,
  areas = NAV_AREAS,
  back = true,
  card = null,
  granted,
}: {
  inside: Omit<InsideEvent, 'area'> & { area: NavArea | null };
  onFollow: (() => void) | undefined;
  /** An account with no organisation sees its level's areas and has no Events to go back to (sc-71). */
  areas?: readonly NavArea[];
  back?: boolean;
  /** Drawn at the head instead of the event its page loaded: a not-found has none (sc-68438). */
  card?: ReactNode;
  /** The handoff's read of the event, so its Menu lists what the sidebar would before any page has loaded the event (sc-168606). */
  granted?: readonly string[] | undefined;
}) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const cameFromPage = fromPage(location.state);
  const event = useShownEvent(inside.eventId);
  const menuLine = useMenuReady(inside.eventId);
  const holds = event ?? (granted != null ? { permissions: granted } : undefined);
  const counted = useMessagesCount(inside.eventId, seesMessages(holds));
  const messagesLine = counted == null ? null : countWords(t, counted);

  const backToPage = (click: MouseEvent<HTMLAnchorElement>) => {
    onFollow?.();
    if (!cameFromPage) return;

    click.preventDefault();
    void navigate(-1);
  };

  return (
    <nav className="ev-side-nav" aria-label={t('eventNav.label')}>
      <div className="ev-side-event">
        {back && (
          <Link className="today-place ev-side-back" to="/app/events" onClick={onFollow}>
            <Glyph name="back" size={17} weight={2.4} />
            {t('nav.events')}
          </Link>
        )}
        {card ?? (event != null && <SideCard event={event} />)}
      </div>
      <ul className="today-places">
        {shownAreas(holds, areas).map((area) => {
          const current = area === litArea(inside.area, holds);
          const sub =
            area === 'menu' && menuLine != null
              ? t('eventNav.menuReady', { ready: menuLine.ready, count: menuLine.courses })
              : area === 'messages'
                ? (messagesLine?.words ?? null)
                : null;

          return (
            <li key={area}>
              <Link
                to={eventAreaPath(inside.eventId, area)}
                className={['today-place', current && 'is-on', sub != null && 'has-line']
                  .filter(Boolean)
                  .join(' ')}
                aria-current={current ? 'page' : undefined}
                aria-label={area === 'messages' ? messagesLine?.name : undefined}
                replace={current || (!inside.onPage && !(area === 'overview' && cameFromPage))}
                state={inside.onPage || cameFromPage ? { fromEventPage: true } : undefined}
                onClick={area === 'overview' && !inside.onPage ? backToPage : onFollow}
              >
                <Glyph name={area === 'service' ? 'flame' : SIDE_AREA_GLYPHS[area]} />
                {sub != null ? (
                  <span className="ev-side-two">
                    <span>{t(`eventNav.${area}`)}</span>
                    <span className="ev-side-sub">{sub}</span>
                  </span>
                ) : (
                  t(`eventNav.${area}`)
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

type Holds = { permissions: readonly string[] };

/** The areas the event's sidebar shows this person, in its order. */
export function shownAreas(
  event: Holds | undefined,
  areas: readonly NavArea[] = NAV_AREAS,
): NavArea[] {
  return areas
    .filter((area) => area !== 'budget' || seesBudget(event))
    .filter((area) => area !== 'messages' || seesMessages(event))
    .filter((area) => area !== 'service' || seesService(event));
}

/** The Budget withheld from a loaded event is drawn on Overview, as the demo's not-available page has it (sc-101). */
function litArea(area: NavArea | null, event: Holds | undefined): NavArea | null {
  return area === 'budget' && event != null && !seesBudget(event) ? 'overview' : area;
}

/** Without budget.read the event's Budget is not in its navigation (sc-85); until the event has loaded, nobody is known to hold it. */
function seesBudget(event: Holds | undefined): boolean {
  return event != null && canOn(event, PAGE_NEEDS.budget);
}

/** Without messages.read the event's Messages is not in its navigation, as Settings has no Members without members.read (sc-3942). */
function seesMessages(event: Holds | undefined): boolean {
  return event != null && canOn(event, PAGE_NEEDS.messages);
}

/** Service is for service.work (sc-4009). */
function seesService(event: Holds | undefined): boolean {
  return event != null && canOn(event, PAGE_NEEDS.service);
}

/** Its phase and how soon, in the words of its card on Events. */
function SideCard({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const now = useServerNow();
  const loadedAt = useLoadedAt(event);
  const card = shownEvent(
    listEventOf({ ...event, milestones: [] }),
    shownPhase(event, loadedAt, now),
  );

  return (
    <EventSideCard
      event={card}
      when={cardTags(card, now, t)
        .map((tag) => tag.word)
        .join(' · ')}
    />
  );
}

function fromPage(state: unknown): boolean {
  return typeof state === 'object' && state != null && 'fromEventPage' in state;
}
