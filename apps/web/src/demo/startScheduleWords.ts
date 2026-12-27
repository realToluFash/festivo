import { type LocaleCode, narrowLocale } from '@soirely/domain';
import i18next from 'i18next';

import { lastsCell } from '../routes/app/events/scheduleArea.ts';

/** Why a line is left out, in the API's own words (assistant.left_out.schedule in services/api/translations), as the server sends them. */
const REASON_EN = {
  outside: 'it starts outside the event’s times',
  limits: 'it breaks the schedule’s limits',
};
const REASONS: Partial<Record<LocaleCode, typeof REASON_EN>> = {
  es: {
    outside: 'empieza fuera del horario del evento',
    limits: 'incumple los límites del programa',
  },
  fr: {
    outside: 'cela commence en dehors des horaires de l’événement',
    limits: 'cela dépasse les limites du programme',
  },
  pt: {
    outside: 'começa fora do horário do evento',
    limits: 'ultrapassa os limites do programa',
  },
};

/** Start from an earlier schedule's words (sc-206154), from the catalogue the signed-in page reads. */
export function startWords(locale: string) {
  const lang = narrowLocale(locale);
  const t = i18next.getFixedT(lang);
  const lasts = (n: number) => lastsCell(n, t);

  return {
    title: t('scheduleStart.title'),
    schedule: t('schedule.title'),
    main: t('schedule.main'),
    intro: t('scheduleStart.intro'),
    weddings: t('budgetTemplates.typeGroup.wedding'),
    otherEvents: t('budgetTemplates.otherTypes'),
    noType: t('scheduleStart.noType'),
    items: (count: number) => t('schedule.items', { count }),
    listLoading: t('scheduleStart.listLoading'),
    listFailed: t('scheduleStart.listFailed'),
    none: t('scheduleStart.none'),
    noneLine: t('scheduleStart.noneLine'),
    back: t('scheduleStart.back'),
    tryAgain: t('budgetTemplates.tryAgain'),
    choose: t('scheduleStart.choose'),
    previewLoading: t('scheduleStart.previewLoading'),
    previewFailed: t('scheduleStart.previewFailed'),
    stays: (event: string) => t('scheduleStart.stays', { event }),
    notFinished: t('scheduleStart.notFinished'),
    minutes: lasts,
    noLength: lastsCell(null, t),
    planned: (n: number) => t('scheduleStart.planned', { lasts: lasts(n) }),
    notPlanned: t('scheduleStart.notPlanned'),
    ran: (n: number) => t('scheduleStart.ran', { lasts: lasts(n) }),
    asRan: (n: number) => t('scheduleStart.asRan', { lasts: lasts(n) }),
    wasPlanned: (n: number) => t('scheduleStart.wasPlanned', { lasts: lasts(n) }),
    wasNotPlanned: t('scheduleStart.wasNotPlanned'),
    takeRan: (n: number) => t('scheduleStart.useRan', { lasts: lasts(n) }),
    takeRanFor: (n: number, title: string) =>
      t('scheduleStart.useRanFor', { lasts: lasts(n), title }),
    goBack: (n: number) => t('scheduleStart.goBack', { lasts: lasts(n) }),
    goBackFor: (n: number, title: string) =>
      t('scheduleStart.goBackFor', { lasts: lasts(n), title }),
    goBackNone: t('scheduleStart.goBackNone'),
    goBackNoneFor: (title: string) => t('scheduleStart.goBackNoneFor', { title }),
    overruns: (n: number, next: string) => t('scheduleStart.overruns', { lasts: lasts(n), next }),
    overrunsSaid: (title: string, line: string) => t('scheduleStart.overrunsSaid', { title, line }),
    notAdding: t('scheduleStart.notAdding'),
    fixed: t('schedule.fixed'),
    leftOut: t('scheduleStart.leftOut'),
    leftOutLine: t('scheduleStart.leftOutLine'),
    reason: REASONS[lang] ?? REASON_EN,
    allLeftOut: t('scheduleStart.allLeftOut'),
    allLeftOutLine: t('scheduleStart.allLeftOutLine'),
    add: (count: number) => t('scheduleStart.add', { count }),
    addNone: t('scheduleStart.addNone'),
    tickOne: t('scheduleStart.tickOne'),
    adding: t('scheduleStart.adding'),
    added: (count: number) => t('scheduleStart.added', { count }),
    notAdded: t('scheduleStart.notAdded'),
    unconfirmed: t('scheduleStart.unconfirmed'),
    changed: t('scheduleStart.changed'),
    gone: t('scheduleStart.gone'),
    filled: t('scheduleStart.filled'),
  };
}

export type StartWords = ReturnType<typeof startWords>;
