import type { OrganisationEvent } from '@soirely/api-client';
import { isPlaceholderEventArea } from '@soirely/domain';
import { useCallback, useEffect, useState } from 'react';
import { matchPath } from 'react-router';

import { api } from '../../../api.ts';
import type { NavArea } from '../../../components/eventSideAreas.ts';
import { PHONE_WIDTH, usePhoneWidth } from '../../../phoneWidth.ts';
import { canOn } from '../../../session.ts';
import { savedListOf } from './seatFromListArrival.ts';

export type HandoffPage =
  { kind: 'new' } | { kind: 'event'; eventId: string; area: NavArea | null; needs: string | null };

export type Handoff =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'shown'; page: HandoffPage; name: string | null; permissions: readonly string[] };

/** What each event page needs before EventView shows it; a page missing here needs only the event. */
export const PAGE_NEEDS = {
  guests: 'guests.read',
  menu: 'menu.read',
  service: 'service.work',
  seating: 'seating.read',
  messages: 'messages.read',
  schedule: 'run_of_show.read',
  run: 'run_of_show.read',
  staff: 'staff.read',
  budget: 'budget.read',
} as const;

/** How service went (sc-4029) opens on either of two permissions, so PAGE_NEEDS cannot name it. */
export function seesHowServiceWent(event: OrganisationEvent): boolean {
  return canOn(event, 'service.manage') || canOn(event, 'reports.read');
}

function needsOf(page: string): string | null {
  return Object.hasOwn(PAGE_NEEDS, page) ? PAGE_NEEDS[page as keyof typeof PAGE_NEEDS] : null;
}

/** The pages main has under `/app/events`, and what each needs that EventView checks before it shows one. */
export function handoffPage(pathname: string): HandoffPage | null {
  if (matchPath('/app/events/new', pathname) != null) return { kind: 'new' };

  const page = matchPath('/app/events/:eventId', pathname)?.params.eventId;
  if (page != null) return { kind: 'event', eventId: page, area: 'overview', needs: null };

  const roster = matchPath('/app/events/:eventId/staff/roster', pathname)?.params.eventId;
  if (roster != null)
    return { kind: 'event', eventId: roster, area: 'staff', needs: PAGE_NEEDS.staff };

  const pasting = matchPath('/app/events/:eventId/staff/roster/paste', pathname)?.params.eventId;
  if (pasting != null)
    return { kind: 'event', eventId: pasting, area: 'staff', needs: 'staff.manage' };

  const importing = matchPath('/app/events/:eventId/guests/import', pathname)?.params.eventId;
  if (importing != null)
    return { kind: 'event', eventId: importing, area: 'guests', needs: 'guests.manage' };

  const seatList = matchPath('/app/events/:eventId/seating/list', pathname)?.params.eventId;
  if (seatList != null)
    return { kind: 'event', eventId: seatList, area: 'seating', needs: 'seating.manage' };

  const picks = matchPath('/app/events/:eventId/menu/picks', pathname)?.params.eventId;
  if (picks != null) return { kind: 'event', eventId: picks, area: 'menu', needs: PAGE_NEEDS.menu };

  const part = matchPath('/app/events/:eventId/:part', pathname)?.params;
  const eventId = part?.eventId;
  const name = part?.part ?? '';

  if (eventId == null) return null;
  if (name === 'edit' || name === 'dates' || name === 'how-service-went')
    return { kind: 'event', eventId, area: 'overview', needs: null };
  if (name === 'run') return { kind: 'event', eventId, area: null, needs: PAGE_NEEDS.run };
  if (name === 'service')
    return { kind: 'event', eventId, area: 'service', needs: PAGE_NEEDS.service };
  if (name === 'guests' || name === 'people' || isPlaceholderEventArea(name))
    return { kind: 'event', eventId, area: name, needs: needsOf(name) };

  return null;
}

const ANYWAY = 'soirely.showPageAnyway';
let anywayHere = false;

/** Show this page anyway lasts for the tab, reloads included, and not for a new tab. */
function shownAnyway(): boolean {
  try {
    return anywayHere || window.sessionStorage.getItem(ANYWAY) === '1';
  } catch {
    return anywayHere;
  }
}

function rememberAnyway(): void {
  try {
    window.sessionStorage.setItem(ANYWAY, '1');
  } catch {
    // Without storage it lasts until the page reloads.
    anywayHere = true;
  }
}

function phoneNow(): boolean {
  return window.matchMedia(PHONE_WIDTH).matches;
}

/** Seating opened by a list's save shows its result and Undo at any width (sc-218868). The list is forgotten once shown, so a reload or a later visit hands over. */
function bringsSavedList(pathname: string): boolean {
  const eventId = matchPath('/app/events/:eventId/seating', pathname)?.params.eventId;

  return eventId != null && savedListOf(eventId) != null;
}

function opensNarrow(pathname: string): boolean {
  return phoneNow() && !bringsSavedList(pathname);
}

type Read =
  | { key: string; kind: 'loading' }
  | { key: string; kind: 'read'; name: string; permissions: readonly string[] }
  | { key: string; kind: 'refused' };

/** The width is read when a page opens: narrowing an open page keeps it, and widening replaces the handoff for good. */
export function useHandoff(
  pathname: string,
  organisationId: string | null,
  enabled: boolean,
): { handoff: Handoff; showAnyway: () => void } {
  const narrow = usePhoneWidth();
  const [opened, setOpened] = useState(() => ({ pathname, narrow: opensNarrow(pathname) }));
  const [anyway, setAnyway] = useState(shownAnyway);
  const page = handoffPage(pathname);
  const eventId = page?.kind === 'event' ? page.eventId : null;
  const key = `${organisationId ?? ''}:${eventId ?? ''}`;
  const [read, setRead] = useState<Read | null>(null);

  if (opened.pathname !== pathname) setOpened({ pathname, narrow: opensNarrow(pathname) });
  else if (opened.narrow && !narrow) setOpened({ pathname, narrow: false });

  const wanted = enabled && page != null && opened.narrow && narrow && !anyway;
  const reads = wanted && eventId != null && organisationId != null;

  useEffect(() => {
    if (!reads || eventId == null) return;
    let current = true;

    api.taggedEvent(eventId).then(
      ({ event }) =>
        current &&
        setRead(
          event.organisationId === organisationId
            ? { key, kind: 'read', name: event.name, permissions: event.permissions }
            : { key, kind: 'refused' },
        ),
      // Not there, not theirs, or not loaded: the page itself says which, as on main.
      () => current && setRead({ key, kind: 'refused' }),
    );

    return () => {
      current = false;
    };
  }, [reads, eventId, organisationId, key]);

  const showAnyway = useCallback(() => {
    rememberAnyway();
    setAnyway(true);
  }, []);

  if (!wanted || page == null) return { handoff: { kind: 'none' }, showAnyway };
  if (page.kind === 'new')
    return { handoff: { kind: 'shown', page, name: null, permissions: [] }, showAnyway };
  if (organisationId == null) return { handoff: { kind: 'none' }, showAnyway };
  if (read == null || read.key !== key || read.kind === 'loading')
    return { handoff: { kind: 'loading' }, showAnyway };
  if (read.kind === 'refused') return { handoff: { kind: 'none' }, showAnyway };
  if (page.needs != null && !canOn(read, page.needs))
    return { handoff: { kind: 'none' }, showAnyway };

  return {
    handoff: { kind: 'shown', page, name: read.name, permissions: read.permissions },
    showAnyway,
  };
}
