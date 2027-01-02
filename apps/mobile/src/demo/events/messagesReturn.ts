import { type Start, startOf } from '../assistant/assistantModel.ts';
import type { AreaKey } from './EventsSample.ts';
import { frameInOf } from './everyAreaAssistant.ts';

/** Messages heads with Assistant beside its bell, closed, as the app's event top bar has it since sc-3983 (sc-182578, #185139), in the language ?lang= asks for (sc-190507). Null for every other area. */
export function messagesStart(area: AreaKey | null, lang: string | undefined): Start | null {
  if (area !== 'messages') return null;

  return { ...startOf('titleMessages'), titleIn: frameInOf(lang) };
}

const FROM_EVENTS = '/demo/events/evt-wed-4?from=events&area=messages';

/** sc-190507, Decided 22 Dec: back from a Messages conversation, the event header is the settled one from its first visible frame, its ‹ whole. */
export const MESSAGES_RETURN_BOARDS: readonly { title: string; what: string; href: string }[] = [
  {
    title: 'Back from a Messages conversation · accessibility Medium',
    what: 'iPhone upright, iOS accessibility text at Medium: open Inês Duarte, then ‹ Messages. ‹ Events is whole beside the bell from the first frame, Assistant on its own row under it, and nothing in the header moves; one tap on ‹ Events opens Events',
    href: FROM_EVENTS,
  },
  {
    title: 'Back from a Messages conversation · in French',
    what: 'The same at Medium with the frame in French: the opener’s name whole beside the bell, or ‹ Retour where it will not sit whole, never a cut name; one tap on it opens Events in French; the sample conversations stay in English',
    href: `${FROM_EVENTS}&lang=fr`,
  },
  {
    title: '‹ Aujourd’hui on Messages · in French',
    what: 'The French frame opened over Today: ‹ Aujourd’hui where it sits whole on its row, else ‹ Retour, heard as Retour à Aujourd’hui; one tap opens Today in French',
    href: '/demo/events/evt-wed-4?from=today&area=messages&lang=fr',
  },
];
