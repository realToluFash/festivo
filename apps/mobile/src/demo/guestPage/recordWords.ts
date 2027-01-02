import type { GuestDetails } from '@soirely/api-client';
import { companionShown, listFormat } from '@soirely/domain';

import type { Say } from '../addingGuests/addingGuestsWords.ts';
import type { Speech } from './guestPageWords.ts';
import { type Attendance, type PlaceAnswers, attendanceOf } from './recordRules.ts';

/** Who comes with a guest, as sc-202234 settled it for Record a reply on 29 Dec 2026. The two Started lines are the app's own without their last sentence, and wait on sc-202234. */
export const RECORD_WORDS = {
  en: {
    rowAsk: 'Is {{name}} coming?',
    rowAskUnnamed: 'Are they coming?',
    rowNeeded: 'Choose whether {{name}} is coming.',
    rowNeededUnnamed: 'Choose whether they are coming.',
    placesHelp: 'Places change with Edit.',
    comers_one: '{{count, number}} coming · {{who}}',
    comers_other: '{{count, number}} coming · {{who}}',
    comersNone: '{{count, number}} coming',
    answers_one: '{{count, number}} answer needed',
    answers_other: '{{count, number}} answers needed',
    partPlaces_one: '{{count, number}} place',
    partPlaces_other: '{{count, number}} places',
    partComing_one: '{{count, number}} coming',
    partComing_other: '{{count, number}} coming',
    partAnswers_one: '{{count, number}} answer needed',
    partAnswers_other: '{{count, number}} answers needed',
    partsSole: '{{places}} · Answer needed',
    partsWaiting: '{{places}} · {{answers}}',
    partsMixed: '{{places}} · {{coming}} · {{answers}}',
    partsAll: '{{places}} · {{coming}}',
    footStarted: 'The totals update straight away and the reply goes in the activity log.',
    replaceStarted: 'This replaces their reply and shows that you recorded it.',
  },
  es: {
    rowAsk: '¿Viene {{name}}?',
    rowAskUnnamed: '¿Viene?',
    rowNeeded: 'Indique si viene {{name}}.',
    rowNeededUnnamed: 'Indique si viene.',
    placesHelp: 'Las plazas se cambian en Editar.',
    comers_one: 'Viene {{count, number}} · {{who}}',
    comers_other: 'Vienen {{count, number}} · {{who}}',
    comers_many: 'Vienen {{count, number}} · {{who}}',
    comersNone: 'Vienen {{count, number}}',
    answers_one: 'Falta {{count, number}} respuesta',
    answers_other: 'Faltan {{count, number}} respuestas',
    answers_many: 'Faltan {{count, number}} de respuestas',
    partPlaces_one: '{{count, number}} plaza',
    partPlaces_other: '{{count, number}} plazas',
    partPlaces_many: '{{count, number}} de plazas',
    partComing_one: 'viene: {{count, number}}',
    partComing_other: 'vienen: {{count, number}}',
    partComing_many: 'vienen: {{count, number}}',
    partAnswers_one: 'falta {{count, number}} respuesta',
    partAnswers_other: 'faltan {{count, number}} respuestas',
    partAnswers_many: 'faltan {{count, number}} de respuestas',
    partsSole: '{{places}} · Falta responder',
    partsWaiting: '{{places}} · {{answers}}',
    partsMixed: '{{places}} · {{coming}} · {{answers}}',
    partsAll: '{{places}} · {{coming}}',
    footStarted:
      'Los recuentos se actualizan al instante y la respuesta queda en el registro de actividad.',
    replaceStarted: 'Esta respuesta sustituye a la anterior y constará que usted la registró.',
  },
  fr: {
    rowAsk: 'Est-ce que {{name}} vient\u00a0?',
    rowAskUnnamed: 'Cette personne vient-elle\u00a0?',
    rowNeeded: 'Indiquez si {{name}} vient.',
    rowNeededUnnamed: 'Indiquez si cette personne vient.',
    placesHelp: 'Pour changer les places, utilisez Modifier.',
    comers_one: 'Présences\u00a0: {{count, number}} · {{who}}',
    comers_other: 'Présences\u00a0: {{count, number}} · {{who}}',
    comers_many: 'Présences\u00a0: {{count, number}} · {{who}}',
    comersNone: 'Présences\u00a0: {{count, number}}',
    answers_one: '{{count, number}} réponse à saisir',
    answers_other: '{{count, number}} réponses à saisir',
    answers_many: '{{count, number}} de réponses à saisir',
    partPlaces_one: '{{count, number}} place',
    partPlaces_other: '{{count, number}} places',
    partPlaces_many: '{{count, number}} de places',
    partComing_one: 'présences\u00a0: {{count, number}}',
    partComing_other: 'présences\u00a0: {{count, number}}',
    partComing_many: 'présences\u00a0: {{count, number}}',
    partAnswers_one: '{{count, number}} réponse à saisir',
    partAnswers_other: '{{count, number}} réponses à saisir',
    partAnswers_many: '{{count, number}} de réponses à saisir',
    partsSole: '{{places}} · Réponse à saisir',
    partsWaiting: '{{places}} · {{answers}}',
    partsMixed: '{{places}} · {{coming}} · {{answers}}',
    partsAll: '{{places}} · {{coming}}',
    footStarted:
      'Les totaux sont mis à jour aussitôt et la réponse figure dans le journal d’activité.',
    replaceStarted: 'Cette réponse remplace la précédente. La saisie est à votre nom.',
  },
  pt: {
    rowAsk: '{{name}} vem?',
    rowAskUnnamed: 'Vem?',
    rowNeeded: 'Indique se {{name}} vem.',
    rowNeededUnnamed: 'Indique se vem.',
    placesHelp: 'Os lugares alteram-se em Editar.',
    comers_one: 'Vem {{count, number}} · {{who}}',
    comers_other: 'Vêm {{count, number}} · {{who}}',
    comers_many: 'Vêm {{count, number}} · {{who}}',
    comersNone: 'Vêm {{count, number}}',
    answers_one: '{{count, number}} resposta em falta',
    answers_other: '{{count, number}} respostas em falta',
    answers_many: '{{count, number}} de respostas em falta',
    partPlaces_one: '{{count, number}} lugar',
    partPlaces_other: '{{count, number}} lugares',
    partPlaces_many: '{{count, number}} de lugares',
    partComing_one: 'vem: {{count, number}}',
    partComing_other: 'vêm: {{count, number}}',
    partComing_many: 'vêm: {{count, number}}',
    partAnswers_one: '{{count, number}} resposta em falta',
    partAnswers_other: '{{count, number}} respostas em falta',
    partAnswers_many: '{{count, number}} de respostas em falta',
    partsSole: '{{places}} · Resposta em falta',
    partsWaiting: '{{places}} · {{answers}}',
    partsMixed: '{{places}} · {{coming}} · {{answers}}',
    partsAll: '{{places}} · {{coming}}',
    footStarted: 'As contagens atualizam-se de imediato e a resposta fica no registo de atividade.',
    replaceStarted: 'Esta resposta substitui a anterior. O seu nome fica no registo.',
  },
} as const;

type Key =
  | 'rowAsk'
  | 'rowAskUnnamed'
  | 'rowNeeded'
  | 'rowNeededUnnamed'
  | 'placesHelp'
  | 'comers'
  | 'comersNone'
  | 'footStarted'
  | 'replaceStarted'
  | 'answers'
  | `part${'Places' | 'Coming' | 'Answers'}`
  | `parts${'Sole' | 'Waiting' | 'Mixed' | 'All'}`;

function record(t: Say, key: Key, values?: Record<string, unknown>): string {
  return t(`guestPage.${key}`, values);
}

export interface PlaceWords {
  /** Whose place it is, on a line of its own where nobody has named them. */
  legend: string | null;
  ask: string;
  /** The question whole, for whoever hears a choice and not the lines over it. */
  said: string;
  needed: string;
}

const aloud = (label: string) => label.replaceAll(' · ', ', ');

export function placeWords(
  t: Say,
  { fullName, companions }: Pick<GuestDetails, 'fullName' | 'companions'>,
  at: number,
): PlaceWords {
  const names = companions.map((one) => one.fullName);
  const label = companionShown(t, fullName, names, at);
  if ((names[at] ?? '').trim() !== '') {
    const ask = record(t, 'rowAsk', { name: label });

    return { legend: null, ask, said: ask, needed: record(t, 'rowNeeded', { name: label }) };
  }
  const ask = record(t, 'rowAskUnnamed');

  return {
    legend: label,
    ask,
    said: `${aloud(label)}. ${ask}`,
    needed: record(t, 'rowNeededUnnamed'),
  };
}

/** What a Save does. Once the event has started nobody can change a reply from their link, so neither line says they can. */
export function savedWords(t: Say, name: string, started: boolean) {
  return started
    ? { foot: record(t, 'footStarted'), replaces: record(t, 'replaceStarted') }
    : { foot: t('guestList.recordFoot', { name }), replaces: t('guestList.replaceAskLine') };
}

export function placesHelp(t: Say): string {
  return record(t, 'placesHelp');
}

/** Companions alone: how many places, how many of them come, and how many have still to be answered. */
export function sectionWords(t: Say, { places, coming, pending }: Attendance): string {
  const said = {
    places: record(t, 'partPlaces', { count: places }),
    coming: record(t, 'partComing', { count: coming }),
    answers: record(t, 'partAnswers', { count: pending }),
  };
  if (pending === 0) return record(t, 'partsAll', said);
  if (pending < places) return record(t, 'partsMixed', said);

  return record(t, places === 1 ? 'partsSole' : 'partsWaiting', said);
}

export function answersWords(t: Say, pending: number): string | null {
  return pending === 0 ? null : record(t, 'answers', { count: pending });
}

export function comersWords(t: Say, count: number, who: string): string {
  return count === 0 ? record(t, 'comersNone', { count }) : record(t, 'comers', { count, who });
}

/** Everybody named with up to two companions coming, and beyond that the companions as a number. */
const NAMED = 2;

export interface Summary {
  held: boolean;
  line: string;
  waiting: string | null;
  said: string;
}

/** Who a Save would record as coming, everybody counted, under the form's bar. */
export function summaryWords(
  { t, language }: Pick<Speech, 't' | 'language'>,
  guest: Pick<GuestDetails, 'fullName' | 'companions'>,
  answers: PlaceAnswers,
  holder: boolean,
): Summary {
  const names = guest.companions.map((one) => one.fullName);
  const { coming, pending } = attendanceOf(guest, answers);
  const companions =
    coming > NAMED
      ? [t('guestList.countCompanions', { count: coming })]
      : guest.companions.flatMap(({ id }, at) =>
          answers[id] === 'coming' ? [companionShown(t, guest.fullName, names, at)] : [],
        );
  const people = [...(holder ? [guest.fullName] : []), ...companions];
  const listed = (all: string[]) =>
    listFormat(language, { style: 'long', type: 'conjunction' }).format(all);
  const count = coming + (holder ? 1 : 0);
  const waiting = answersWords(t, pending);
  const heard = comersWords(t, count, listed(people.map(aloud))).replace(' · ', '. ');

  return {
    held: pending > 0,
    line: comersWords(t, count, listed(people)),
    waiting,
    said: [heard, ...(waiting == null ? [] : [waiting])].map((part) => `${part}.`).join(' '),
  };
}
