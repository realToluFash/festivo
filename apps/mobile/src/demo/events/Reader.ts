import { type CardStepAction, roleHolds, takesCardStep } from '@soirely/domain';
import type { i18n as I18n } from 'i18next';

/** sc-111057: a Can view Member, who holds events.read and not events.manage on the event. */
export const READER = { permissions: ['events.read'] } as const;

export const READER_STATES = ['draftsReader', 'draftPastReader', 'pausedReader'] as const;

/** The levels a member of the organisation reads the event at: neither holds events.manage (sc-71, sc-72). */
export const READ_LEVELS = ['Can view', 'Can check guests in'] as const;

export function levelReads(role: string): boolean {
  return READ_LEVELS.some((one) => one === role);
}

export function readsOnly(state: string | null): boolean {
  return READER_STATES.some((one) => one === state);
}

export function readerTakes(action: CardStepAction): boolean {
  return takesCardStep(READER, action);
}

/** Whether Events offers New event in this state: the product offers it only to a role holding events.create. */
export function createsIn(state: string | null): boolean {
  return !readsOnly(state) || roleHolds(READER, 'events.create');
}

/** Whether the page's Details and Name and cover open their edits: the product opens them only for a role holding events.manage (sc-3595). */
export function editsIn(state: string | null, reader = false): boolean {
  return !(reader || readsOnly(state)) || roleHolds(READER, 'events.manage');
}

/** Whether Guests can write from their page changes here: sc-3978 lets only messages.manage change it. */
export function writesIn(state: string | null, reader = false): boolean {
  return !(reader || readsOnly(state)) || roleHolds(READER, 'messages.manage');
}

type Language = 'en' | 'es' | 'fr' | 'pt';

/** The web's words for the same reader (sc-50996, sc-51800): `eventLive.endPassedReader` and `events.nextResumeReader`. */
export const READER_LINES: Record<Language, { endPassed: string; paused: string }> = {
  en: {
    endPassed:
      'This event’s end has passed, so it cannot be made live. Someone who can edit this event can change its dates.',
    paused: 'Paused. Guests can’t reply or change anything until it is resumed.',
  },
  es: {
    endPassed:
      'Este evento ya ha terminado, así que no se puede publicar. Quien pueda editarlo puede cambiar sus fechas.',
    paused:
      'En pausa. Los invitados no pueden responder ni cambiar nada hasta que se reanude el evento.',
  },
  fr: {
    endPassed:
      'Cet événement est déjà terminé, il ne peut donc pas être publié. Une personne ayant le droit de le modifier peut changer ses dates.',
    paused: 'En pause. Les invités ne peuvent ni répondre ni rien modifier jusqu’à la reprise.',
  },
  pt: {
    endPassed:
      'Este evento já terminou, por isso não pode ser publicado. As datas podem ser alteradas por quem tem permissão para editar este evento.',
    paused:
      'Em pausa. Os convidados não podem responder nem alterar nada até o evento ser retomado.',
  },
};

/** The demo only: the reader's lines laid over the manager's keys the card reads, which the build gives their own keys. */
export function withReaderLines(i18n: I18n): I18n {
  const words = i18n.cloneInstance({ forkResourceStore: true, initAsync: false });

  for (const [language, lines] of Object.entries(READER_LINES)) {
    words.addResource(language, 'translation', 'eventsScreen.nextChangeDates', lines.endPassed);
    words.addResource(language, 'translation', 'eventsScreen.nextResume', lines.paused);
  }

  return words;
}
