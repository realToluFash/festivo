import { TABS, TAB_KEYS, type TabKey, tabHref } from './tabStates.ts';

export interface TabBoard {
  title: string;
  what: string;
  href: string;
}

const LANGUAGES = { es: 'Spanish', fr: 'French', pt: 'Portuguese' } as const;
const IN_EACH: readonly TabKey[] = ['list', 'assistant-open', 'assistant-open-draft'];
const IN_FRENCH: readonly TabKey[] = [
  'loading',
  'failed',
  'conversation',
  'writing',
  'short-conversation',
];

const titled = (state: TabKey) =>
  `${state.charAt(0).toUpperCase()}${state.slice(1).replaceAll('-', ' ')}`;

function whatOf(state: TabKey): string {
  const board: { what: string; list?: string; conversation?: string; sent?: string } = TABS[state];
  const drawn = [
    board.list == null ? null : `list ${board.list}`,
    board.conversation == null ? null : `conversation ${board.conversation}`,
    board.sent == null ? null : `sent ${board.sent}`,
  ].filter((one) => one != null);

  return drawn.length === 0 ? board.what : `${board.what} (${drawn.join('; ')})`;
}

export const TAB_BOARDS: readonly TabBoard[] = [
  ...TAB_KEYS.map((state) => ({
    title: titled(state),
    what: whatOf(state),
    href: tabHref(state),
  })),
  ...(['es', 'fr', 'pt'] as const).flatMap((language) =>
    [...IN_EACH, ...(language === 'fr' ? IN_FRENCH : [])].map((state) => ({
      title: `${titled(state)}, ${LANGUAGES[language]}`,
      what: whatOf(state),
      href: tabHref(state, language),
    })),
  ),
];
