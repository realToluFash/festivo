import { type Start, startOf } from '../assistant/assistantModel.ts';
import type { RosterState } from '../staffLink/StaffRosterModel.ts';
import type { AreaKey } from './EventsSample.ts';
import { frameInOf } from './everyAreaAssistant.ts';

/** sc-198028: Staff heads with sc-3983's controls, Assistant closed and ‹ Overview on a phone, in Spanish, French or Portuguese with ?lang= (sc-200194); only the controls stay fixed while the title and roster scroll. Null for every area but Staff, and for Staff without staff.read, which opens the event page instead (sc-77903). */
export function staffTopStart(
  area: AreaKey | null,
  staff: RosterState | null,
  lang: string | undefined,
): Start | null {
  if (area !== 'staff' || staff === 'noRead') return null;

  return { ...startOf('closedOverview'), area: 'staff', titleIn: frameInOf(lang) };
}

const STAFF = '/demo/events/evt-wed-4?area=staff';
const POPULATED = `${STAFF}&staff=smsOn&shift=several_shifts`;

/** The comparison sc-198028's AC asks for: the populated roster at the top and scrolled, with the controls on one row and with Assistant on its own row, then the empty and failed rosters. */
export const STAFF_TOP_BOARDS: readonly { title: string; what: string; href: string }[] = [
  {
    title: 'Staff top · one row',
    what: 'At default text on a phone wide enough: ‹ Overview, Assistant and the bell on one fixed row. Scroll to the last person: the Staff title, the event row, the notices, Hours, Who’s here and Roster move up with the rows',
    href: POPULATED,
  },
  {
    title: 'Staff top · in French, Assistant on its own row',
    what: 'At 320 dp with a large text size: ‹ Aperçu, or ‹ Retour where it does not fit, and the bell, Assistant under them, both rows fixed. The title reads Équipe in full and scrolls away with the roster; the sample event and roster stay in English',
    href: `${POPULATED}&lang=fr`,
  },
  {
    title: 'Staff · in Portuguese, Assistant beside it',
    what: 'On an iPad on its side: the sidebar, the title and Assistente in Portuguese. Tap Assistente: the panel opens on its title, Conhece: the wedding › Equipa and ×; the sample event and roster stay in English',
    href: `${STAFF}&staff=smsOn&shift=short_span&lang=pt`,
  },
  {
    title: 'Staff top · empty roster',
    what: 'The same fixed controls over the title, the event row, the briefing and reminder cards with nobody on them, and the empty roster',
    href: `${STAFF}&staff=empty&shift=empty`,
  },
  {
    title: 'Staff top · roster cannot load',
    what: 'The event loads and the roster does not: Try again under the title, the controls fixed above',
    href: `${STAFF}&staff=failed`,
  },
];
