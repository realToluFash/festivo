import { ApiError } from '@soirely/api-client';
import type { TFunction } from 'i18next';

import { WEDDING } from '../guests/GuestsSample.ts';
import type { DuplicateState } from './Duplicate.ts';

/** The wedding's list as a copy counts it (sc-3656): each guest once, and with companions, the people the plan counts. Sample, not spec. */
export const WEDDING_LIST = { guests: 128, people: 156 } as const;

export const COPY_PLAN = { plan: 'free', allowed: 100 } as const;

export const COPY_CEILING = { ceiling: 10_000, adding: 10_412 } as const;

export type CopyOver = 'plan' | 'ceiling';

/** The API's answer to a list too big to copy, as `HardLimits::requireRoomForCopy` sends it (sc-3930): the ceiling first, since no plan lifts it, else the plan's people per event. */
export function copyProblem(over: CopyOver, people: number): ApiError {
  return over === 'ceiling'
    ? new ApiError({
        type: 'https://soirely.com/errors/event_capacity_reached',
        title: 'Event capacity reached.',
        status: 403,
        ceiling: COPY_CEILING.ceiling,
        onEvent: 0,
        adding: COPY_CEILING.adding,
      })
    : new ApiError({
        type: 'https://soirely.com/errors/plan_limit_reached',
        title: 'Plan limit reached.',
        status: 403,
        limit: 'guests_per_event',
        plan: COPY_PLAN.plan,
        allowed: COPY_PLAN.allowed,
        adding: people,
      });
}

const figure = (count: number) => count.toLocaleString('en-GB');

/** What the app says once a copy with guests is made, in English: no catalogue has it. */
export const GW = {
  guestsCopied: (count: number) =>
    `${figure(count)} ${count === 1 ? 'guest' : 'guests'} copied. Nobody was invited or contacted.`,
};

/** sc-224230: a copy starts with no questions and answers. l10n's row in sc-224699, until the catalogues have it. */
const NOT_COPIED_ANSWERS = {
  en: 'Questions and answers on the guests’ page',
  es: 'Preguntas y respuestas en la página de los invitados',
  fr: 'Questions et réponses sur la page des invités',
  pt: 'Perguntas e respostas na página dos convidados',
};

export const notCopiedAnswers = (language = 'en'): string => {
  const key = language.slice(0, 2);

  return Object.hasOwn(NOT_COPIED_ANSWERS, key)
    ? NOT_COPIED_ANSWERS[key as keyof typeof NOT_COPIED_ANSWERS]
    : NOT_COPIED_ANSWERS.en;
};

/** The box's count, or null when it is not shown: no guest left on the list, or no Create events with guests.manage. */
export function guestsToCopy(guests: number, permissions: readonly string[]): number | null {
  const allowed = permissions.includes('events.create') && permissions.includes('guests.manage');

  return allowed && guests > 0 ? guests : null;
}

export interface CopyLists {
  copied: readonly string[];
  notCopied: readonly string[];
}

const COPIED = ['Name', 'Type', 'Venue', 'Cover', 'TimeZone', 'Currency', 'Length'] as const;

/** Ticked, Guests and Replies give way to the guest list's own line, as the web's lists do; unticked, the lists are today's, in the app's own keys. */
export function copyLists(
  ticked: boolean,
  guests: number,
  t: TFunction,
  language?: string,
): CopyLists {
  const copied = COPIED.map((key) => t(`eventDuplicate.copied${key}`));
  const hosts = t('eventDuplicate.notCopiedHosts');
  const happened = t('eventDuplicate.notCopiedHappened');

  return ticked
    ? {
        copied: [...copied, t('eventDuplicate.copiedGuests', { count: guests })],
        notCopied: [
          hosts,
          happened,
          t('eventDuplicate.notCopiedGuestList'),
          notCopiedAnswers(language),
        ],
      }
    : {
        copied,
        notCopied: [
          hosts,
          t('eventDuplicate.notCopiedGuests'),
          t('eventDuplicate.notCopiedReplies'),
          happened,
          notCopiedAnswers(language),
        ],
      };
}

/** The success line joins the copied count to the app's line, the count the answer gave rather than the box's. */
export function createdLine(copied: number | null, t: TFunction): string {
  const created = t('eventDuplicate.created');

  return copied == null ? created : `${created} ${GW.guestsCopied(copied)}`;
}

export interface GuestCopy {
  ticked: boolean;
  refused: boolean;
  over: CopyOver;
  copied: number | null;
  manages: boolean;
  /** The sample's owner, with billing.manage, reads the refusal in the owner and ceiling states; every other state is the demo's host, without it. */
  owner: boolean;
}

export function guestCopyStart(state: DuplicateState | null, guests: number): GuestCopy {
  const ticked =
    state === 'duplicateGuests' ||
    state === 'duplicateGuestsCreated' ||
    state === 'duplicateGuestsRefused' ||
    state === 'duplicateGuestsRefusedOwner' ||
    state === 'duplicateGuestsRefusedCeiling' ||
    state === 'duplicateGuestsNotCreated';

  return {
    ticked,
    refused:
      state === 'duplicateGuestsRefused' ||
      state === 'duplicateGuestsRefusedOwner' ||
      state === 'duplicateGuestsRefusedCeiling',
    over: state === 'duplicateGuestsRefusedCeiling' ? 'ceiling' : 'plan',
    copied: state === 'duplicateGuestsCreated' ? guests : null,
    manages: state !== 'duplicateGuestsHidden',
    owner: state === 'duplicateGuestsRefusedOwner' || state === 'duplicateGuestsRefusedCeiling',
  };
}

/** The demo's answer to a ticked Create draft: refused when the list's people pass the plan's room, else created with every guest. */
export function guestAnswer(people: number): 'refused' | 'created' {
  return people > COPY_PLAN.allowed ? 'refused' : 'created';
}

export function guestsOn(event: string, people: number): number {
  return event === WEDDING ? WEDDING_LIST.guests : people;
}
