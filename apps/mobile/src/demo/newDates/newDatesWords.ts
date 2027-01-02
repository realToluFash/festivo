import { formatEventDate, wallDay } from '@soirely/domain';

import type { Language } from '../addingGuests/addingGuestsWords.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { LOCALE } from '../overviewStages/eventNamed.ts';
import { speechIn } from '../guestPage/guestPageWords.ts';

/** The words l10n settled for sc-219127 (#219512, #219515, #224458). The app's catalogue has none of them yet. */
const STORY = {
  en: {
    coming: 'Coming (people): {{coming, number}} of {{invited, number}} invited',
    confirmed_one: '{{count, number}} guest party confirmed for the new dates',
    confirmed_other: '{{count, number}} guest parties confirmed for the new dates',
    confirmedDay_one: '{{count, number}} guest party confirmed for the new date',
    confirmedDay_other: '{{count, number}} guest parties confirmed for the new date',
    title: 'Yet to confirm the new dates',
    titleDay: 'Yet to confirm the new date',
    parties_one: '{{count, number}} guest party',
    parties_other: '{{count, number}} guest parties',
    asked: 'Awaiting reply',
    notAsked: 'Not yet asked',
    nobody: 'No guest parties left to confirm.',
    moved: 'The dates are now {{now}} (was {{was}}).',
    question: 'Can you still come?',
    whoAsked: 'Only guests who said yes to different dates get this question.',
    inTexts: 'In texts it reads “Still coming?”.',
    longer_one: 'The date question makes {{count, number}} text use more parts.',
    longer_other: 'The date question makes {{count, number}} texts use more parts.',
    extra_one: 'The total includes {{count, number}} extra credit for this.',
    extra_other: 'The total includes {{count, number}} extra credits for this.',
  },
  es: {
    coming: 'Asistencia (personas): {{coming, number}} de {{invited, number}} con invitación',
    confirmed_one: '{{count, number}} grupo de invitados ha confirmado las nuevas fechas',
    confirmed_other: '{{count, number}} grupos de invitados han confirmado las nuevas fechas',
    confirmed_many: '{{count, number}} de grupos de invitados han confirmado las nuevas fechas',
    confirmedDay_one: '{{count, number}} grupo de invitados ha confirmado la nueva fecha',
    confirmedDay_other: '{{count, number}} grupos de invitados han confirmado la nueva fecha',
    confirmedDay_many: '{{count, number}} de grupos de invitados han confirmado la nueva fecha',
    title: 'Pendientes de confirmar las nuevas fechas',
    titleDay: 'Pendientes de confirmar la nueva fecha',
    parties_one: '{{count, number}} grupo de invitados',
    parties_other: '{{count, number}} grupos de invitados',
    parties_many: '{{count, number}} de grupos de invitados',
    asked: 'En espera de respuesta',
    notAsked: 'Aún sin consultar',
    nobody: 'No queda ningún grupo por confirmar.',
    moved: 'Nuevas fechas: {{now}} (antes: {{was}}).',
    question: '¿Todavía puede venir?',
    whoAsked: 'La pregunta solo se envía a quienes confirmaron su asistencia para otras fechas.',
    inTexts: 'En los SMS dice «¿Puede venir?».',
    longer_one: 'Con la pregunta sobre las fechas, {{count, number}} SMS necesita más partes.',
    longer_other: 'Con la pregunta sobre las fechas, {{count, number}} SMS necesitan más partes.',
    longer_many: 'Con la pregunta sobre las fechas, {{count, number}} de SMS necesitan más partes.',
    extra_one: 'El total incluye {{count, number}} crédito adicional por este motivo.',
    extra_other: 'El total incluye {{count, number}} créditos adicionales por este motivo.',
    extra_many: 'El total incluye {{count, number}} de créditos adicionales por este motivo.',
  },
  fr: {
    coming:
      'Présences (personnes)\u00a0: {{coming, number}} sur {{invited, number}} avec invitation',
    confirmed_one: '{{count, number}} groupe d’invités a confirmé sa présence aux nouvelles dates',
    confirmed_other:
      '{{count, number}} groupes d’invités ont confirmé leur présence aux nouvelles dates',
    confirmed_many:
      '{{count, number}} de groupes d’invités ont confirmé leur présence aux nouvelles dates',
    confirmedDay_one:
      '{{count, number}} groupe d’invités a confirmé sa présence à la nouvelle date',
    confirmedDay_other:
      '{{count, number}} groupes d’invités ont confirmé leur présence à la nouvelle date',
    confirmedDay_many:
      '{{count, number}} de groupes d’invités ont confirmé leur présence à la nouvelle date',
    title: 'Confirmation des nouvelles dates en attente',
    titleDay: 'Confirmation de la nouvelle date en attente',
    parties_one: '{{count, number}} groupe d’invités',
    parties_other: '{{count, number}} groupes d’invités',
    parties_many: '{{count, number}} de groupes d’invités',
    asked: 'En attente de réponse',
    notAsked: 'Question pas encore envoyée',
    nobody: 'Plus aucun groupe à confirmer.',
    moved: 'Nouvelles dates\u00a0: {{now}} (au lieu de {{was}}).',
    question: 'Pouvez-vous toujours venir\u00a0?',
    whoAsked:
      'La question s’adresse uniquement aux invités qui avaient confirmé leur présence pour d’autres dates.',
    inTexts: 'Par SMS, ils lisent «\u00a0Vous venez\u00a0?\u00a0».',
    longer_one: 'Avec la question sur les dates, {{count, number}} SMS nécessite plus de segments.',
    longer_other:
      'Avec la question sur les dates, {{count, number}} SMS nécessitent plus de segments.',
    longer_many:
      'Avec la question sur les dates, {{count, number}} de SMS nécessitent plus de segments.',
    extra_one: 'Le total inclut {{count, number}} crédit supplémentaire pour ces segments.',
    extra_other: 'Le total inclut {{count, number}} crédits supplémentaires pour ces segments.',
    extra_many: 'Le total inclut {{count, number}} de crédits supplémentaires pour ces segments.',
  },
  pt: {
    coming: 'Presenças (pessoas): {{coming, number}} de {{invited, number}} com convite',
    confirmed_one: '{{count, number}} grupo de convidados confirmou a presença nas novas datas',
    confirmed_other:
      '{{count, number}} grupos de convidados confirmaram a presença nas novas datas',
    confirmed_many:
      '{{count, number}} de grupos de convidados confirmaram a presença nas novas datas',
    confirmedDay_one: '{{count, number}} grupo de convidados confirmou a presença na nova data',
    confirmedDay_other:
      '{{count, number}} grupos de convidados confirmaram a presença na nova data',
    confirmedDay_many:
      '{{count, number}} de grupos de convidados confirmaram a presença na nova data',
    title: 'Por confirmar as novas datas',
    titleDay: 'Por confirmar a nova data',
    parties_one: '{{count, number}} grupo de convidados',
    parties_other: '{{count, number}} grupos de convidados',
    parties_many: '{{count, number}} de grupos de convidados',
    asked: 'A aguardar resposta',
    notAsked: 'Pergunta ainda não enviada',
    nobody: 'Não há grupos por confirmar.',
    moved: 'Novas datas: {{now}} (antes: {{was}}).',
    question: 'Ainda pode vir?',
    whoAsked: 'A pergunta só é enviada a quem confirmou a presença para outras datas.',
    inTexts: 'Nos SMS, a pergunta é «Pode vir?».',
    longer_one: 'Com a pergunta sobre as datas, {{count, number}} SMS precisa de mais partes.',
    longer_other: 'Com a pergunta sobre as datas, {{count, number}} SMS precisam de mais partes.',
    longer_many: 'Com a pergunta sobre as datas, {{count, number}} de SMS precisam de mais partes.',
    extra_one: 'O total inclui {{count, number}} crédito adicional por esse motivo.',
    extra_other: 'O total inclui {{count, number}} créditos adicionais por esse motivo.',
    extra_many: 'O total inclui {{count, number}} de créditos adicionais por esse motivo.',
  },
} as const;

export const STORY_WORDS = STORY;

type Base<Key> = Key extends `${infer Name}_${'one' | 'many' | 'other'}` ? Name : Key;
export type Days = Pick<SampleEvent, 'startsAt' | 'endsAt' | 'timeZone'>;

const isOneDay = ({ startsAt, endsAt, timeZone }: Days) =>
  wallDay(startsAt, timeZone) === wallDay(endsAt, timeZone);

/** A weekday and its day with no comma between them, as they stand in a range. */
function dayOf(
  moment: string,
  { timeZone }: Days,
  language: Language,
  long: boolean,
  month: boolean,
) {
  const words = new Intl.DateTimeFormat(LOCALE[language], {
    weekday: long ? 'long' : 'short',
    day: 'numeric',
    ...(month && { month: long ? 'long' : 'short' }),
    timeZone,
  }).format(new Date(moment));

  return language === 'pt' ? words : words.replace(',', '');
}

function wordsIn(language: Language) {
  const { t, i18n } = speechIn(language);
  i18n.addResourceBundle(language, 'translation', { newDates: STORY[language] }, true);
  const own = (key: Base<keyof (typeof STORY)['en']>, values?: Record<string, unknown>) =>
    t(`newDates.${key}`, values);
  const ends = (days: Days, long: boolean) => {
    const { startsAt, endsAt, timeZone } = days;
    const months = [startsAt, endsAt].map((one) => wallDay(one, timeZone).slice(0, 7));

    return {
      first: dayOf(startsAt, days, language, long, months[0] !== months[1]),
      last: dayOf(endsAt, days, language, long, true),
    };
  };

  return {
    t,
    own,
    /** In today's words until the question about the dates has gone. */
    headcount: (coming: number, invited: number, asked: boolean): string =>
      asked
        ? own('coming', { coming, invited })
        : t('guestList.comingOf', {
            comingWords: t('guestList.countComing', { count: coming }),
            invitedWords: t('guestList.countInvited', { count: invited }),
          }),
    confirmed: (count: number, days: Days): string =>
      own(isOneDay(days) ? 'confirmedDay' : 'confirmed', { count }),
    title: (days: Days): string => own(isOneDay(days) ? 'titleDay' : 'title'),
    parties: (count: number): string => own('parties', { count }),
    days: (days: Days): string =>
      isOneDay(days)
        ? formatEventDate(days.startsAt, days.timeZone, LOCALE[language], false)
        : t('eventsScreen.days', ends(days, false)),
    /** A range as a message has it, in words that stand after a colon or in brackets. */
    longDays: (days: Days): string => {
      const { first, last } = ends(days, true);

      return language === 'en' ? `${first} to ${last}` : `${first} – ${last}`;
    },
  };
}

export type NewDatesWords = ReturnType<typeof wordsIn>;

const made = new Map<Language, NewDatesWords>();

export function newDatesWords(language: Language): NewDatesWords {
  const words = made.get(language) ?? wordsIn(language);
  made.set(language, words);

  return words;
}
