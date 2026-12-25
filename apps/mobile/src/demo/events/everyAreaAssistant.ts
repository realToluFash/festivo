import { type FrameIn, type Start, startOf } from '../assistant/assistantModel.ts';
import { WEDDING } from '../budget/BudgetSample.ts';
import type { AreaKey } from './EventsSample.ts';

const LANGS: readonly FrameIn[] = ['es', 'fr', 'pt'];

export function frameInOf(lang: string | undefined): FrameIn {
  return LANGS.find((one) => one === lang) ?? 'en';
}

/** sc-199588: the sample wedding on an iPad on its side opens Assistant, closed, from every area, the one Assistant held across a switch in the sidebar; ?lang= puts the frame and the panel's head in Spanish, French or Portuguese. Null for any other event; Messages and Staff keep the Assistant they hold in every layout. */
export function everyAreaStart(
  id: string | undefined,
  area: AreaKey | null,
  lang: string | undefined,
): Start | null {
  if (id !== WEDDING) return null;

  return { ...startOf('closed'), area: area ?? 'overview', titleIn: frameInOf(lang) };
}

const EVENT = `/demo/events/${WEDDING}`;

const AREA_ROUTES: readonly { name: string; href: string }[] = [
  { name: 'Overview', href: EVENT },
  { name: 'Guests', href: `${EVENT}?area=guests` },
  { name: 'Menu', href: `${EVENT}?area=menu` },
  { name: 'Seating', href: `${EVENT}?area=seating` },
  { name: 'Schedule', href: `${EVENT}?area=schedule` },
  { name: 'People', href: `${EVENT}?area=people` },
  { name: 'Reports', href: `${EVENT}?area=reports` },
];

const withLang = (href: string, lang: string) =>
  `${href}${href.includes('?') ? '&' : '?'}lang=${lang}`;

/** The seven areas sc-199588's AC walks, on an iPad on its side, in English and then Portuguese, with Spanish and French for the label and the Knows line. */
export const EVERY_AREA_BOARDS: readonly { title: string; what: string; href: string }[] = [
  ...AREA_ROUTES.map(({ name, href }) => ({
    title: `${name} · Assistant closed, then open`,
    what: `The title row ends with Assistant and the bell, Assistant closed. Tap Assistant: the panel opens to the right of ${name}, which stays usable, and Knows reads the wedding › ${name}. Close it with ×; the bell opens Notifications`,
    href,
  })),
  {
    title: 'Overview, then Guests, the panel open',
    what: 'Open Assistant on Overview, then choose Guests in the sidebar: the panel stays open and Knows reads › Guests',
    href: EVENT,
  },
  ...AREA_ROUTES.map(({ name, href }) => ({
    title: `${name} · in Portuguese`,
    what: 'The sidebar, the title, Assistente and the panel’s Knows line in Portuguese; the sample wedding’s own content stays in English',
    href: withLang(href, 'pt'),
  })),
  {
    title: 'Guests · in Spanish',
    what: 'Asistente on the title row, and Conoce: the wedding › Invitados in the open panel, as the sidebar names it',
    href: withLang(`${EVENT}?area=guests`, 'es'),
  },
  {
    title: 'Guests · in French',
    what: 'Assistant on the title row, and Connaît : the wedding › Invités in the open panel, as the sidebar names it',
    href: withLang(`${EVENT}?area=guests`, 'fr'),
  },
];
