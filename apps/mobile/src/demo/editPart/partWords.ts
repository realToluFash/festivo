import { cityWords } from '@soirely/domain';

import { cityOf } from '../enquiries/TellClientModel.ts';
import { RECOVERY_WORDS } from '../hoursRecovery/recoveryWords.ts';
import { type HostKey, hostSaid } from '../repeatingList/hostWords.ts';
import type { ListWords } from '../repeatingList/repeatingListRules.ts';
import type { Language, Speech } from '../replyBy/replyByWords.ts';

/** sc-190515's copy of 23 and 29 Dec. Every other word is read from the app's catalogue. */
const STORY = {
  en: {
    changedTo: 'Changed to {{time}}.',
    forbidden: 'You no longer have permission to save changes to this event.',
    notRead: RECOVERY_WORDS.en.loadFailed,
    notKept: 'The changes shown here were not saved.',
    zoneTitle: 'The venue’s time zone is {{city}}. Use {{cityTime}}?',
    zoneLine:
      'If you switch, Starts and Ends keep the dates and times you chose in the new time zone.',
    useZone: 'Use {{cityTime}}',
    keepZone: 'Keep {{cityTime}}',
  },
  es: {
    changedTo: 'La hora se ha cambiado a {{time}}.',
    forbidden: 'Ya no tiene permiso para guardar cambios en este evento.',
    notRead: RECOVERY_WORDS.es.loadFailed,
    notKept: 'Los cambios que se muestran aquí no se han guardado.',
    zoneTitle: 'La zona horaria del lugar es {{city}}. ¿Quiere usar la {{cityTime}}?',
    zoneLine:
      'Si cambia de zona horaria, se mantienen las fechas y horas que eligió en Inicio y Fin.',
    useZone: 'Usar la {{cityTime}}',
    keepZone: 'Mantener la {{cityTime}}',
  },
  fr: {
    changedTo: 'L’heure a été remplacée par {{time}}.',
    forbidden: 'Vous n’avez plus l’autorisation d’enregistrer les modifications de cet événement.',
    notRead: RECOVERY_WORDS.fr.loadFailed,
    notKept: 'Les modifications affichées ici n’ont pas été enregistrées.',
    zoneTitle: 'Le fuseau horaire du lieu est {{city}}. Utiliser l’{{cityTime}}\u00a0?',
    zoneLine:
      'Si vous changez de fuseau horaire, les dates et heures choisies dans Début et Fin restent les mêmes.',
    useZone: 'Utiliser l’{{cityTime}}',
    keepZone: 'Garder l’{{cityTime}}',
  },
  pt: {
    changedTo: 'Hora alterada para {{time}}.',
    forbidden: 'Já não tem permissão para guardar alterações neste evento.',
    notRead: RECOVERY_WORDS.pt.loadFailed,
    notKept: 'As alterações apresentadas aqui não foram guardadas.',
    zoneTitle: 'O fuso horário do local é {{city}}. Pretende usar a {{cityTime}}?',
    zoneLine: 'Se mudar de fuso horário, mantêm-se as datas e horas escolhidas em Início e Fim.',
    useZone: 'Usar a {{cityTime}}',
    keepZone: 'Manter a {{cityTime}}',
  },
} as const satisfies Record<Language, Record<string, string>>;

export type StoryKey = keyof (typeof STORY)['en'];
export const STORY_WORDS: Readonly<Record<Language, Readonly<Record<StoryKey, string>>>> = STORY;

export const filled = (words: string, values: Readonly<Record<string, string>>): string =>
  words.replace(/\{\{(\w+)\}\}/gu, (_all, name: string) => values[name] ?? '');

export function said(
  { language }: Speech,
  key: StoryKey,
  values: Readonly<Record<string, string>> = {},
): string {
  return filled(STORY_WORDS[language][key], values);
}

export function cityTime({ t, language }: Speech, zone: string): string {
  return t('eventMessages.cityTime', cityWords(cityOf(zone, language), language, zone));
}

export function listWords({ t, language }: Speech): ListWords {
  const own = (key: HostKey, values?: Parameters<typeof hostSaid>[2]) =>
    hostSaid(language, key, values);

  return {
    undo: t('toast.undo'),
    undoNamed: (name) => own('undo', { name }),
    undoBelow: own('undoBelow'),
    back: (name) => own('back', { name }),
    moved: (name, position, count) => t('eventHosts.moved', { name, position, count }),
    moveUp: own('up'),
    moveDown: own('down'),
    moveUpNamed: (name) => t('eventHosts.moveUp', { name }),
    moveDownNamed: (name) => t('eventHosts.moveDown', { name }),
    reorder: (name, position, count) => own('reorder', { name, position, count }),
    reorderHint: own('hint'),
    remove: t('eventHosts.remove'),
    removeNamed: (name) => t('eventHosts.removeNamed', { name }),
    keep: (name) => own('keep', { name }),
  };
}
