import { type EventRole, isServiceLevel } from '@soirely/api-client';
import { EVENT_AREAS, type EventArea } from '@soirely/domain';

import type { GlyphName } from './Glyph.tsx';

/** An event's sidebar entry: the areas both clients share, and the web's People (sc-29915). */
export type SideArea = EventArea | 'people';

/** People comes after Staff, as the event's sidebar demo orders it. */
export const SIDE_AREAS: readonly SideArea[] = [
  ...EVENT_AREAS.slice(0, EVENT_AREAS.indexOf('staff') + 1),
  'people',
  ...EVENT_AREAS.slice(EVENT_AREAS.indexOf('staff') + 1),
];

export const SIDE_AREA_GLYPHS: Record<SideArea, GlyphName> = {
  overview: 'overview',
  guests: 'users',
  menu: 'menu',
  seating: 'seating',
  messages: 'messages',
  schedule: 'clock',
  staff: 'staff',
  people: 'people',
  budget: 'budget',
  reports: 'reports',
};

/** Service (sc-4009) follows Menu in an event's navigation; the app has it as a tab beside Next and Floor. */
export type NavArea = SideArea | 'service';

export const NAV_AREAS: readonly NavArea[] = [
  ...SIDE_AREAS.slice(0, SIDE_AREAS.indexOf('menu') + 1),
  'service',
  ...SIDE_AREAS.slice(SIDE_AREAS.indexOf('menu') + 1),
];

const READING_AREAS: readonly NavArea[] = ['overview', 'guests', 'schedule', 'seating', 'people'];

const SERVICE_AREAS: readonly NavArea[] = ['overview', 'service'];

/** What a level held from outside an organisation opens (sc-71): Can edit every area but Budget, the reading levels the event's own screens, the service levels its card and Service (sc-95382). */
export function outsideAreas(role: EventRole): readonly NavArea[] {
  if (role === 'can_edit') return NAV_AREAS.filter((area) => area !== 'budget');

  return isServiceLevel(role) ? SERVICE_AREAS : READING_AREAS;
}
