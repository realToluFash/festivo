import type { Draft } from './MessagesModel.ts';
import { type Opens, looking, sendUnsure, unsureDraft } from './UnsureSend.ts';

/** sc-221370: a follow-up whose answer to Send is lost, in the conversation it follows up. */
export const UNSURE_FOLLOW_STATES = [
  'followUnsure',
  'followUnsureStill',
  'followUnsureSending',
  'followUnsureSent',
  'followUnsureNobody',
  'followUnsureRefused',
  'followUnsureOffline',
  'followUnsureQuiet',
  'followUnsureNoAccess',
  'followUnsureReopened',
  'followUnsureReopenedWaiting',
  'followUnsureReopenedStill',
  'followUnsureBeside',
  'followUnsureEs',
  'followUnsureFr',
  'followUnsurePt',
] as const;

export type UnsureFollowState = (typeof UNSURE_FOLLOW_STATES)[number];

export const UNSURE_FOLLOW_BOARDS: Record<UnsureFollowState, readonly [string, string]> = {
  followUnsure: [
    'a follow-up, the answer to Send lost, still counting',
    'Send waits, then We could not confirm…; Check status finds Sending in 6…, and Cancel puts the words back in Write a follow-up',
  ],
  followUnsureStill: [
    'a follow-up, unconfirmed, nothing found',
    'Check status cannot tell and is offered again; the second finds it sent, under the first message',
  ],
  followUnsureSending: [
    'a follow-up, unconfirmed, then still sending',
    'Check status opens it on its way under the first message, with no number and no Cancel',
  ],
  followUnsureSent: [
    'a follow-up, unconfirmed, then it went',
    'Check status opens the one follow-up with its own receipt; the first message keeps its own',
  ],
  followUnsureNobody: [
    'a follow-up, unconfirmed, then nobody matched',
    'Check status opens what Soirely recorded at 10:05: no guest matched, so it sent nothing',
  ],
  followUnsureRefused: [
    'a follow-up, unconfirmed, then never accepted',
    'Not sent. Try again in a moment.; Send, Later… and Change it are back, the words kept',
  ],
  followUnsureOffline: [
    'a follow-up, offline before it left',
    'Not sent. Check your connection and try again., with Send and no Check status',
  ],
  followUnsureQuiet: [
    'a follow-up in quiet hours, the answer to Send lost, then never accepted',
    'Press Send, then Check status; the credits and 09:00 lines go while it is unconfirmed and come back with Send',
  ],
  followUnsureNoAccess: [
    'a follow-up, unconfirmed, access gone',
    'Check status opens You do not have access to this, with nothing of either message',
  ],
  followUnsureReopened: [
    'Messages after the app was closed on an unconfirmed follow-up',
    'The first message’s own row says Follow-up · We could not confirm…; it opens on the kept check',
  ],
  followUnsureReopenedWaiting: [
    'Messages after the app was closed while a follow-up’s Send waited',
    'The same row and check; nothing is sent again, and Check status finds Sending in 6…',
  ],
  followUnsureReopenedStill: [
    'Messages after the app was closed on a follow-up that could not be told',
    'The row says Follow-up · We still cannot confirm…; Check status finds it sent',
  ],
  followUnsureBeside: [
    'a follow-up unconfirmed while an earlier one is cancelled',
    'The cancelled words take the box; the unconfirmed one is its own bubble, with Check status and no Try again',
  ],
  followUnsureEs: [
    'a follow-up, unconfirmed, in Spanish',
    'Comprobar estado, then Aún no se puede confirmar…; Messages has it in its row',
  ],
  followUnsureFr: [
    'a follow-up, unconfirmed, in French',
    'Vérifier le statut, then Nous ne savons toujours pas…; Messages has it in its row',
  ],
  followUnsurePt: [
    'a follow-up, unconfirmed, in Portuguese',
    'Verificar estado, then Ainda não é possível confirmar…; Messages has it in its row',
  ],
};

const OPENS: Record<UnsureFollowState, Opens | 'offline' | 'sending'> = {
  followUnsure: { opens: 'waiting', finds: 'countdown' },
  followUnsureStill: { opens: 'unsure', finds: 'nothing' },
  followUnsureSending: 'sending',
  followUnsureSent: { opens: 'unsure', finds: 'sent' },
  followUnsureNobody: { opens: 'unsure', finds: 'nobody' },
  followUnsureRefused: { opens: 'unsure', finds: 'refused' },
  followUnsureOffline: 'offline',
  followUnsureQuiet: { opens: 'check', finds: 'refused' },
  followUnsureNoAccess: { opens: 'unsure', finds: 'noAccess' },
  followUnsureReopened: { opens: 'unsure', finds: 'nothing', reopened: true },
  followUnsureReopenedWaiting: { opens: 'waiting', finds: 'countdown', reopened: true },
  followUnsureReopenedStill: { opens: 'unsure', finds: 'sent', tries: 1, reopened: true },
  followUnsureBeside: { opens: 'waiting', finds: 'sent' },
  followUnsureEs: { opens: 'unsure', finds: 'nothing', language: 'es' },
  followUnsureFr: { opens: 'unsure', finds: 'nothing', language: 'fr' },
  followUnsurePt: { opens: 'unsure', finds: 'nothing', language: 'pt' },
};

const SENDING_FOUND_SECONDS = 2;

export function isUnsureFollowState(state: string | null): state is UnsureFollowState {
  return state != null && (UNSURE_FOLLOW_STATES as readonly string[]).includes(state);
}

export function unsureFollowDraft(state: UnsureFollowState, check: Draft, answerIn: number): Draft {
  const opens = OPENS[state];
  if (opens === 'offline') return { ...check, going: 'offline' };
  if (opens === 'sending')
    return {
      ...check,
      slow: { seconds: SENDING_FOUND_SECONDS, finds: 'sending' },
      unsure: { finds: 'sent', tries: 0, language: 'en' },
    };

  return unsureDraft(opens, check, answerIn);
}

export function followReopened(state: UnsureFollowState): boolean {
  const opens = OPENS[state];

  return typeof opens === 'object' && opens.reopened === true;
}

/** An unconfirmed follow-up out of the box: once Soirely says it never accepted it, it is a message not sent, with Try again. */
export function besideSettled(was: Draft, now: Draft): Draft {
  if (!looking(was) || sendUnsure(now) || now.going !== 'refused') return now;
  const { going: _going, refusedIn: _refusedIn, ...rest } = now;

  return { ...rest, step: 'failed', notSent: { why: 'refused' } };
}
