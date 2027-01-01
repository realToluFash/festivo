import {
  accessNames,
  allergyNames,
  companionShown,
  dietNames,
  formatDay,
  haventLine,
} from '@soirely/domain';

import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { needsOf } from '../guestPage/guestPageSample.ts';
import { heldLine, speechIn, story } from '../guestPage/guestPageWords.ts';
import { LOCALE } from '../overviewStages/eventNamed.ts';
import type {
  Choice,
  Companion,
  Counts,
  Guest,
  NotReplied,
  Standing,
  Totals,
  View,
} from './guestListRules.ts';
import { allergicCompanions, hourOf, onEarlierDay, standingOf, stateOf } from './guestListRules.ts';

/** sc-202234's Guests copy. Everything else is read from the app's catalogue. */
const STORY = {
  en: {
    guests_one: '{{count, number}} guest',
    guests_other: '{{count, number}} guests',
    people_one: '{{count, number}} person',
    people_other: '{{count, number}} people',
    notYetSaid_one: '{{count, number}} guest not yet invited',
    notYetSaid_other: '{{count, number}} guests not yet invited',
    allergic_one: '{{count, number}} with an allergy',
    allergic_other: '{{count, number}} with allergies',
    reminder: 'Prepare reminder ({{count, number}})',
    reminderSaid_one: 'Prepare reminder for {{count, number}} guest',
    reminderSaid_other: 'Prepare reminder for {{count, number}} guests',
    draftLine: 'Making this event live does not automatically send invitations.',
    emptyTitle: 'Who’s coming?',
    emptyLine: 'Add the people you’d love to see there. This step does not send any invitations.',
    paste: 'Paste',
    emptyCaption: 'Replies will appear here as they come in.',
    clearFilter: 'Clear filter',
    status: 'Status',
    valueSaid: '{{name}}: {{value}}',
    foldSaid: '{{name}}: {{companions}}',
    foldSaidAllergic: '{{name}}: {{companions}}, {{allergic}}',
    opens: 'Opens guest details for {{name}}.',
    bar: 'Replies from invited guests. Coming: {{coming, number}}. Not sure yet: {{maybe, number}}. No reply: {{noReply, number}}. Not coming: {{notComing, number}}. Total invited: {{invited, number}}. Opens the filter.',
  },
  es: {
    guests_one: '{{count, number}} invitado',
    guests_other: '{{count, number}} invitados',
    guests_many: '{{count, number}} de invitados',
    people_one: '{{count, number}} persona',
    people_other: '{{count, number}} personas',
    people_many: '{{count, number}} de personas',
    notYetSaid_one: '{{count, number}} invitado sin invitar',
    notYetSaid_other: '{{count, number}} invitados sin invitar',
    notYetSaid_many: '{{count, number}} de invitados sin invitar',
    allergic_one: '{{count, number}} con alergia',
    allergic_other: '{{count, number}} con alergia',
    reminder: 'Preparar recordatorio ({{count, number}})',
    reminderSaid_one: 'Preparar recordatorio para {{count, number}} invitado',
    reminderSaid_other: 'Preparar recordatorio para {{count, number}} invitados',
    reminderSaid_many: 'Preparar recordatorio para {{count, number}} de invitados',
    draftLine: 'Al publicar el evento, no se envían invitaciones automáticamente.',
    emptyTitle: '¿Quién viene?',
    emptyLine:
      'Añada a las personas que quiere ver en el evento. En este paso no se envían invitaciones.',
    paste: 'Pegar',
    emptyCaption: 'Aquí verá las respuestas a medida que lleguen.',
    clearFilter: 'Borrar el filtro',
    status: 'Estado',
    valueSaid: '{{name}}: {{value}}',
    foldSaid: '{{name}}: {{companions}}',
    foldSaidAllergic: '{{name}}: {{companions}}, {{allergic}}',
    opens: 'Abre la ficha de {{name}}.',
    bar: 'Respuestas de los invitados. Viene: {{coming, number}}. Por confirmar: {{maybe, number}}. Sin respuesta: {{noReply, number}}. No viene: {{notComing, number}}. Total con invitación: {{invited, number}}. Abre el filtro.',
  },
  fr: {
    guests_one: '{{count, number}} invité',
    guests_other: '{{count, number}} invités',
    guests_many: '{{count, number}} d’invités',
    people_one: '{{count, number}} personne',
    people_other: '{{count, number}} personnes',
    people_many: '{{count, number}} de personnes',
    notYetSaid_one: '{{count, number}} invité sans invitation',
    notYetSaid_other: '{{count, number}} invités sans invitation',
    notYetSaid_many: '{{count, number}} d’invités sans invitation',
    allergic_one: 'dont {{count, number}} avec une allergie',
    allergic_other: 'dont {{count, number}} avec des allergies',
    reminder: 'Préparer un rappel ({{count, number}})',
    reminderSaid_one: 'Préparer un rappel pour {{count, number}} invité',
    reminderSaid_other: 'Préparer un rappel pour {{count, number}} invités',
    reminderSaid_many: 'Préparer un rappel pour {{count, number}} d’invités',
    draftLine: 'La publication de l’événement ne déclenche aucun envoi automatique d’invitations.',
    emptyTitle: 'Qui vient ?',
    emptyLine:
      'Ajoutez les personnes que vous souhaitez convier. Aucune invitation n’est envoyée à cette étape.',
    paste: 'Coller',
    emptyCaption: 'Les réponses s’afficheront ici au fur et à mesure.',
    clearFilter: 'Effacer le filtre',
    status: 'Statut',
    valueSaid: '{{name}} : {{value}}',
    foldSaid: '{{name}} : {{companions}}',
    foldSaidAllergic: '{{name}} : {{companions}}, {{allergic}}',
    opens: 'Ouvre la fiche de {{name}}.',
    bar: 'Réponses des invités. Vient : {{coming, number}}. À confirmer : {{maybe, number}}. Sans réponse : {{noReply, number}}. Ne vient pas : {{notComing, number}}. Total avec invitation : {{invited, number}}. Ouvre le filtre.',
  },
  pt: {
    guests_one: '{{count, number}} convidado',
    guests_other: '{{count, number}} convidados',
    guests_many: '{{count, number}} de convidados',
    people_one: '{{count, number}} pessoa',
    people_other: '{{count, number}} pessoas',
    people_many: '{{count, number}} de pessoas',
    notYetSaid_one: '{{count, number}} convidado sem convite',
    notYetSaid_other: '{{count, number}} convidados sem convite',
    notYetSaid_many: '{{count, number}} de convidados sem convite',
    allergic_one: '{{count, number}} com alergia',
    allergic_other: '{{count, number}} com alergia',
    reminder: 'Preparar lembrete ({{count, number}})',
    reminderSaid_one: 'Preparar lembrete para {{count, number}} convidado',
    reminderSaid_other: 'Preparar lembrete para {{count, number}} convidados',
    reminderSaid_many: 'Preparar lembrete para {{count, number}} de convidados',
    draftLine: 'Ao publicar o evento, não são enviados convites automaticamente.',
    emptyTitle: 'Quem vem?',
    emptyLine: 'Adicione quem gostaria de ver no evento. Neste passo não são enviados convites.',
    paste: 'Colar',
    emptyCaption: 'As respostas aparecem aqui à medida que chegam.',
    clearFilter: 'Limpar o filtro',
    status: 'Estado',
    valueSaid: '{{name}}: {{value}}',
    foldSaid: '{{name}}: {{companions}}',
    foldSaidAllergic: '{{name}}: {{companions}}, {{allergic}}',
    opens: 'Abre a ficha de {{name}}.',
    bar: 'Respostas dos convidados. Vem: {{coming, number}}. Por confirmar: {{maybe, number}}. Sem resposta: {{noReply, number}}. Não vem: {{notComing, number}}. Total com convite: {{invited, number}}. Abre o filtro.',
  },
} as const;

export const STORY_WORDS = STORY;

type Base<Key> = Key extends `${infer Name}_${'one' | 'many' | 'other'}` ? Name : Key;

function wordsIn(language: Language) {
  const { t, i18n } = speechIn(language);
  i18n.addResourceBundle(language, 'translation', { guestRows: STORY[language] }, true);
  const own = (key: Base<keyof (typeof STORY)['en']>, values?: Record<string, unknown>) =>
    t(`guestRows.${key}`, values);
  const figure = (count: number) => t('guestList.figure', { count });

  const WORDS = {
    title: t('eventNav.guests'),
    backToGuests: t('guestList.backToGuests'),
    assistant: t('assistant.title'),
    moreActions: t('guestPageWriting.more'),
    bell: t('notifications.heading'),
    find: t('guestList.find'),
    clearSearch: t('search.clear'),
    add: t('guestList.addGuest'),
    clearTyped: t('eventsSearch.clearSearch'),
    clearFilter: own('clearFilter'),
    show: t('calendar.show'),
    noMatch: t('guestList.noMatch'),
    heldLine: heldLine(t),
    blocked: t('eventLive.guestsBlocked'),
    draftLine: own('draftLine'),
    makeLive: t('eventLive.makeLive'),
    madeLive: t('eventLive.madeLive'),
    checkIn: t('checkIn.open'),
    tryAgain: t('status.retry'),
    loading: t('guestNumbers.loading'),
    refreshing: t('eventsScreen.refreshing'),
    loadFailed: t('guestList.loadFailed'),
    loadFailedLine: t('guestList.loadFailedLine'),
    changedFailed: t('guestList.changed.failed'),
    emptyTitle: own('emptyTitle'),
    emptyLine: own('emptyLine'),
    fromContacts: t('fromContacts.button'),
    paste: own('paste'),
    emptyNote: t('fromContacts.line').split('. ').slice(1).join('. '),
    emptyCaption: own('emptyCaption'),
    close: t('eventLive.close'),
    actions: story(t, 'actions'),
    needs: t('guestNeeds.needs'),
    allergies: t('guestNeeds.allergies'),
    companions: t('guestList.companionsTitle'),
  };

  const COLUMNS = {
    name: t('nameCard.title'),
    status: own('status'),
    group: t('guestGroups.group'),
    needs: WORDS.needs,
    companions: WORDS.companions,
  };

  const STANDING: Record<Standing, string> = {
    coming: t('guestList.reply.coming'),
    maybe: t('guestList.reply.maybe'),
    noReply: t('guestList.reply.noReply'),
    notComing: t('guestList.reply.notComing'),
    notYetInvited: t('guestList.reply.notYetInvited'),
    held: t('guestList.reply.held'),
  };

  const CHOICE: Record<Choice, string> = {
    changed: t('guestList.changed.filter'),
    all: t('guestList.all'),
    invited: t('guestList.invited'),
    coming: STANDING.coming,
    maybe: STANDING.maybe,
    noReply: STANDING.noReply,
    notComing: STANDING.notComing,
    notYetInvited: STANDING.notYetInvited,
    walkIn: t('guestList.reply.walkIn'),
    held: STANDING.held,
  };

  const allergyWords = (allergies: readonly string[]) =>
    allergies.flatMap((one) => allergyNames(t, needsOf([one], [])));
  const needWords = (needs: readonly string[]) =>
    needs.flatMap((one) => {
      const coded = needsOf([], [one]);

      return [...dietNames(t, coded), ...accessNames(t, coded)];
    });

  const needsSaid = (allergies: readonly string[], needs: readonly string[]) =>
    allergies.length + needs.length === 0
      ? null
      : own('valueSaid', {
          name: COLUMNS.needs,
          value: [...allergyWords(allergies), ...needWords(needs)].join(', '),
        });

  const totalsWords = (totals: Totals) =>
    `${own('guests', { count: totals.guests })}, ${own('people', { count: totals.people })}`;

  const guestOf = (host: string) => t('guestList.guestOf', { host });
  const opensGuest = (guest: Guest) => ` ${own('opens', { name: guest.name })}`;
  const companionName = (guest: Guest, companion: Companion) =>
    companionShown(
      t,
      guest.name,
      guest.companions.map((one) => one.name),
      guest.companions.findIndex((one) => one.id === companion.id),
    );

  const allergicOf = (guest: Guest, readsNeeds: boolean) => {
    const count = readsNeeds ? allergicCompanions(guest) : 0;

    return count === 0 ? null : own('allergic', { count });
  };

  return {
    language,
    WORDS,
    COLUMNS,
    STANDING,
    CHOICE,
    figure,
    allergyWords,
    needWords,
    totalsWords,
    guestOf,
    companionName,
    opensGuest,
    offlineWords: (asOf: string): string =>
      onEarlierDay(asOf)
        ? t('offline.asOfDay', { day: formatDay(asOf, LOCALE[language]), time: hourOf(asOf) })
        : t('offline.asOf', { time: asOf }),

    /** Null at zero: the figure is left out, not shown as 0. */
    notYetWords: (totals: Totals): string | null =>
      totals.notYetInvited === 0
        ? null
        : t('guestNumbers.notYetInvited', { count: totals.notYetInvited }),

    totalsSaid: (totals: Totals): string =>
      totals.notYetInvited === 0
        ? `${totalsWords(totals)}.`
        : `${totalsWords(totals)}. ${own('notYetSaid', { count: totals.notYetInvited })}.`,

    barSaid: ({ coming, maybe, noReply, notComing, invited }: Counts): string =>
      own('bar', { coming, maybe, noReply, notComing, invited }),

    pillWords: (choice: Choice, counts: Counts): string =>
      `${CHOICE[choice]} · ${figure(counts[choice])}`,

    shownWords: (shown: number, total: number): string => t('guestList.shown', { shown, total }),

    notRepliedWords: (notReplied: NotReplied): string => haventLine(t, notReplied),

    noMatchLine: ({ choice, typed }: View): string => {
      const q = typed.trim();
      const filters = CHOICE[choice];
      if (choice === 'all') return t('eventsSearch.searched', { q });

      return q === ''
        ? t('eventsSearch.filtered', { filters })
        : t('eventsSearch.searchedAndFiltered', { q, filters });
    },

    reminderWords: (count: number): string => own('reminder', { count }),

    reminderSaid: (count: number): string => own('reminderSaid', { count }),

    /** A companion with two allergies is one companion with an allergy. */
    foldWords: (guest: Guest, readsNeeds: boolean): string =>
      [`+${figure(guest.companions.length)}`, allergicOf(guest, readsNeeds)]
        .filter((part) => part != null)
        .join(' · '),

    /** The fold's name aloud, whose it is first; whether it is open is its state, said apart. */
    foldSaid: (guest: Guest, readsNeeds: boolean): string => {
      const { name } = guest;
      const companions = t('guestList.countCompanions', { count: guest.companions.length });
      const allergic = allergicOf(guest, readsNeeds);

      return allergic == null
        ? own('foldSaid', { name, companions })
        : own('foldSaidAllergic', { name, companions, allergic });
    },

    companionSaid: (guest: Guest, companion: Companion, readsNeeds: boolean): string => {
      const standing = standingOf(guest, companion);

      return [
        companionName(guest, companion),
        standing === stateOf(guest) ? null : STANDING[standing],
        readsNeeds ? needsSaid(companion.allergies, []) : null,
        standing === 'held' ? WORDS.heldLine : null,
      ]
        .filter((part) => part != null)
        .join('. ');
    },

    guestSaid: (guest: Guest, readsNeeds: boolean, says: boolean): string =>
      [
        guest.name,
        says ? STANDING[stateOf(guest)] : null,
        readsNeeds ? needsSaid(guest.allergies, guest.needs) : null,
        guest.group == null ? null : own('valueSaid', { name: COLUMNS.group, value: guest.group }),
      ]
        .filter((part) => part != null)
        .join('. '),

    /** A companion found by their own name: their guest's row is not there to say the allergy. */
    aloneSaid: (guest: Guest, companion: Companion, readsNeeds: boolean): string => {
      const standing = standingOf(guest, companion);
      const needs = readsNeeds ? needsSaid(companion.allergies, []) : null;

      return [
        `${companionName(guest, companion)}.`,
        `${STANDING[standing]}.`,
        needs == null ? null : `${needs}.`,
        `${guestOf(guest.name)}.`,
        standing === 'held' ? WORDS.heldLine : null,
      ]
        .filter((part) => part != null)
        .join(' ')
        .concat(opensGuest(guest));
    },
  };
}

export type ListWords = ReturnType<typeof wordsIn>;

const made = new Map<Language, ListWords>();

export function listWords(language: Language): ListWords {
  const words = made.get(language) ?? wordsIn(language);
  made.set(language, words);

  return words;
}
