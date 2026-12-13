import {
  type AnswerLinkScope,
  type AnswerPart,
  type AssistantTurn,
  type Notice,
  answerBlocks,
  answerSpokenText,
} from '@soirely/domain';

import type { EventPlace } from './eventNav.ts';

export const PANEL_WIDTH = 372;

/** sc-3991's switch is read again this often, so Off hides the button within a minute without leaving the event. */
export const OFF_CHECK_MS = 45_000;

/** Every area is Explains only until its flow lands (sc-147449 and the rest). */
export const ASSISTANT_CONTEXT = 'organiser';

export function noticeKey(notice: Notice | null, online: boolean): string | null {
  if (!online) return 'assistant.offline';
  if (notice === 'busy' || notice === 'busy429') return 'assistant.busy';
  if (notice === 'refused') return 'assistant.refused';
  if (notice === 'failed') return 'assistant.failed';

  return null;
}

export function showsStartAgain(turns: readonly AssistantTurn[], pending: string | null): boolean {
  return turns.length > 0 || pending != null;
}

/** Only the latest turn, when it is cut off, offers Try again, and not while another is in progress or once the conversation is full (sc-160678). */
export function againAt(
  turns: readonly AssistantTurn[],
  at: number,
  pending: string | null,
  full: boolean,
): boolean {
  return at === turns.length - 1 && turns[at]?.end === 'cutOff' && pending == null && !full;
}

export function lookedAtLabels(lookedAt: readonly string[], nothing: string): readonly string[] {
  return lookedAt.length === 0 ? [nothing] : lookedAt;
}

/** One action per area in a paragraph or list item, in the order first named; the parser has already left an area the navigation does not show as plain words. */
export function areaActions(parts: readonly AnswerPart<EventPlace>[]): EventPlace[] {
  return [...new Set(parts.flatMap((part) => (part.kind === 'area' ? [part.area] : [])))];
}

export function partsWords(
  parts: readonly AnswerPart<EventPlace>[],
  names: Readonly<Record<string, string>>,
  unseen: string,
): string {
  return parts
    .map((part) => (part.kind === 'guest' ? (names[part.ref] ?? unseen) : part.text))
    .join('');
}

export function spokenAnswer(
  turn: AssistantTurn,
  scope: AnswerLinkScope<EventPlace>,
  words: { unseen: string; lookedAt: string; nothing: string },
): string {
  const said = answerSpokenText(answerBlocks(turn.answer, scope), turn.names, words.unseen);

  return `${said} ${words.lookedAt} ${lookedAtLabels(turn.lookedAt, words.nothing).join(', ')}`;
}

export type AssistantForm = 'sheet' | 'panel';

export function formOf(kind: 'phone' | 'tabletPortrait' | 'tabletLandscape'): AssistantForm {
  return kind === 'tabletLandscape' ? 'panel' : 'sheet';
}

const PREFIX = 'assistant.conversation.';

export function conversationKey(userId: string, eventId: string): string {
  return `${PREFIX}${userId}:${eventId}`;
}

export function isConversationKey(key: string): boolean {
  return key.startsWith(PREFIX);
}
