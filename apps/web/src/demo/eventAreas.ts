import type { GlyphName } from '../components/Glyph.tsx';
import { NAV_AREAS, type NavArea, SIDE_AREA_GLYPHS } from '../components/eventSideAreas.ts';
import { AREA_NAMES } from './assistantPanel.ts';
import { AREAS, type Area } from './events.ts';
import { areaPath } from './handoff.ts';

export interface Listed {
  area: NavArea;
  name: string;
  to: string;
  glyph: GlyphName;
}

/** The event's areas in the product's order (NAV_AREAS), Service between Menu and Seating, opening inside the event (sc-174312). */
export function eventAreas(eventId: string, without: readonly Area[] = []): readonly Listed[] {
  return NAV_AREAS.flatMap((area): Listed[] => {
    if (area === 'service')
      return [
        { area, name: AREA_NAMES.service, to: `/demo/events/${eventId}/service`, glyph: 'flame' },
      ];
    if (without.includes(area)) return [];
    const one = AREAS.find((each) => each.area === area);

    return one == null
      ? []
      : [{ area, name: one.name, to: areaPath(eventId, area), glyph: SIDE_AREA_GLYPHS[area] }];
  });
}
