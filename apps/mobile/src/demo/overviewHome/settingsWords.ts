import type { ManageKey } from '../../kit/eventOverview.ts';
import { type Language, speechIn } from '../replyBy/replyByWords.ts';
import { MANAGE, PAGES } from './overviewHomeRules.ts';

const lineOf = (key: ManageKey) => MANAGE[key].line;

/** The inventory's short forms on sc-190495. Every other word is read from the app's catalogue. */
const SHORT = {
  en: {
    title: PAGES.settings.title,
    preview: 'Preview guests’ page',
    guestsWrite: 'Guests can write',
    everyGuest: 'For all guests.',
    onlyYours: 'Only your notifications.',
    tip: (field: string) => `Help with ${field}`,
    lines: {
      duplicate: lineOf('duplicate'),
      pause: lineOf('pause'),
      callOff: lineOf('callOff'),
      endNow: lineOf('endNow'),
      delete: lineOf('delete'),
    },
  },
  es: {
    title: 'Configuración del evento',
    preview: 'Vista previa de la página',
    guestsWrite: 'Los invitados pueden escribir',
    everyGuest: 'Para todos los invitados.',
    onlyYours: 'Solo sus notificaciones.',
    tip: (field: string) => `Ayuda sobre «${field}»`,
    lines: {
      duplicate: 'Crea un borrador con el mismo nombre.',
      pause: 'Los invitados podrán responder al reanudarlo.',
      callOff: 'El evento se cancela. No se puede deshacer.',
      endNow: 'El evento terminará para todos.',
      delete: 'Elimina el evento para todo el equipo.',
    },
  },
  fr: {
    title: 'Paramètres de l’événement',
    preview: 'Aperçu de la page',
    guestsWrite: 'Les invités peuvent écrire',
    everyGuest: 'Pour tous les invités.',
    onlyYours: 'Vos notifications uniquement.',
    tip: (field: string) => `Aide sur «\u00a0${field}\u00a0»`,
    lines: {
      duplicate: 'Crée un brouillon du même nom.',
      pause: 'Les invités pourront répondre à la reprise.',
      callOff: 'L’événement est annulé. C’est irréversible.',
      endNow: 'L’événement prendra fin pour tout le monde.',
      delete: 'Supprime l’événement pour toute l’équipe.',
    },
  },
  pt: {
    title: 'Definições do evento',
    preview: 'Pré-visualizar a página',
    guestsWrite: 'Os convidados podem escrever',
    everyGuest: 'Para todos os convidados.',
    onlyYours: 'Só as suas notificações.',
    tip: (field: string) => `Ajuda sobre «${field}»`,
    lines: {
      duplicate: 'Cria um rascunho com o mesmo nome.',
      pause: 'Os convidados só podem responder após retomar o evento.',
      callOff: 'O evento é cancelado. Não há como voltar atrás.',
      endNow: 'O evento termina para todos.',
      delete: 'Elimina o evento para toda a equipa.',
    },
  },
} satisfies Record<Language, unknown>;

const LABELS = {
  duplicate: 'eventDuplicate.open',
  pause: 'eventPause.pause',
  callOff: 'eventEnd.callOffOpen',
  endNow: 'eventEnd.endNowOpen',
  delete: 'eventDelete.open',
} as const satisfies Record<ManageKey, string>;

/** Event settings in one language (COPY-12). */
export function settingsWords(language: Language) {
  const { t } = speechIn(language);
  const short = SHORT[language];
  const mute = t('eventMute.switch');
  const back = t('eventNav.overview');

  return {
    title: short.title,
    back,
    backSaid: t('frame.backTo', { place: back }),
    bell: t('notifications.bell'),
    states: { on: t('eventMute.on'), off: t('eventMute.off') },
    guestsPage: t('guestPageWriting.heading'),
    preview: short.preview,
    guestsWrite: {
      label: short.guestsWrite,
      help: short.everyGuest,
      consequence: {
        words: t('guestPageWriting.switchLine'),
        opens: short.tip(short.guestsWrite),
      },
    },
    justForYou: t('eventMute.heading'),
    mute: {
      label: mute,
      help: short.onlyYours,
      consequence: { words: t('eventMute.note'), opens: short.tip(mute) },
    },
    notifications: t('eventMute.settings'),
    manage: t('eventPage.manage'),
    action: (key: ManageKey) => ({ label: t(LABELS[key]), line: short.lines[key] }),
  };
}
