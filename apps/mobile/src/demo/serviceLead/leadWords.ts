import {
  type GuestRequestRead,
  type RoomAlertRead,
  type ServiceRoom,
  canFireAt,
  hourContext,
  minutesOpen,
} from '@soirely/domain';

import { alertWords, itemName } from '../../kit/goingWords.ts';
import { hourOf, listed } from '../serviceNext/nextWords.ts';
import type { Language, Speech } from '../writeToGuests/writeWords.ts';
import type { Course } from './leadEvening.ts';
import { nameOfCourse, nameOfTable } from './leadWorld.ts';

/** The steps a service takes, each of which can lose its answer. */
export type Step = 'start' | 'fire' | 'next' | 'end';

interface StoryWords {
  course: (course: string, number: number, total: number, time: string) => string;
  newestFirst: string;
  goTo: (table: string) => string;
  fireAnother: string;
  oneTable: (table: string) => string;
  fireAtOne: (course: string, table: string) => string;
  allFired: string;
  checking: Record<Step, (table: string) => string>;
  unknown: Record<Step, (table: string) => string>;
  checkAgain: string;
  leavesOne: (name: string) => string;
  leavesMany: (names: string) => string;
  more: (count: number) => string;
  someoneOnIt: ((minutes: number) => string) | null;
  forward: string;
  forwardSaid: (table: string) => string;
}

const one = (time: string) => time.startsWith('01');

/** The linguist's words for the story (sc-216084). */
const STORY: Record<Language, StoryWords> = {
  en: {
    course: (course, number, total, time) => `${course} · ${number} of ${total} · since ${time}`,
    newestFirst: 'Newest first',
    goTo: (table) => `Go to table, ${table}`,
    fireAnother: 'Fire a course…',
    oneTable: (table) => `1 table to fire · ${table}`,
    fireAtOne: (course, table) => `Fire ${course} at ${table}`,
    allFired: 'Every table already fired',
    checking: {
      start: () => 'Checking if service started…',
      fire: (table) => `${table} · Checking if it was fired…`,
      next: () => 'Checking if the course changed…',
      end: () => 'Checking if service ended…',
    },
    unknown: {
      start: () => 'Not known if service started',
      fire: (table) => `${table} · Not known if it was fired`,
      next: () => 'Not known if the course changed',
      end: () => 'Not known if service ended',
    },
    checkAgain: 'Check again',
    leavesOne: (name) =>
      `This choice leaves out ${name}, who has a flag. Choose for them individually.`,
    leavesMany: (names) => `This choice leaves out ${names} because they have flags.`,
    more: (count) => (count === 1 ? '1 more guest' : `${count} more guests`),
    someoneOnIt: null,
    forward: 'Move to front',
    forwardSaid: (table) => `Move ${table} to the front of the queue`,
  },
  es: {
    course: (course, number, total, time) =>
      `${course} · ${number} de ${total} · desde ${one(time) ? 'la' : 'las'} ${time}`,
    newestFirst: 'Primero, las más recientes',
    goTo: (table) => `Ir a la mesa, ${table}`,
    fireAnother: 'Marchar un pase…',
    oneTable: (table) => `1 mesa por marchar · ${table}`,
    fireAtOne: (course, table) => `Marchar ${course} para ${table}`,
    allFired: 'Ya ha marchado en todas las mesas',
    checking: {
      start: () => 'Comprobando si ha empezado el servicio…',
      fire: (table) => `${table} · Comprobando si se ha marchado el pase…`,
      next: () => 'Comprobando si ha empezado el siguiente pase…',
      end: () => 'Comprobando si ha terminado el servicio…',
    },
    unknown: {
      start: () => 'No se ha podido confirmar si ha empezado el servicio',
      fire: (table) => `${table} · No se ha podido confirmar si se ha marchado el pase`,
      next: () => 'No se ha podido confirmar si ha empezado el siguiente pase',
      end: () => 'No se ha podido confirmar si ha terminado el servicio',
    },
    checkAgain: 'Volver a comprobar',
    leavesOne: (name) =>
      `Esta elección deja fuera a ${name} porque tiene una alerta. Elija para esa persona por separado.`,
    leavesMany: (names) => `Esta elección deja fuera a ${names} porque tienen alertas.`,
    more: (count) => (count === 1 ? '1 invitado más' : `${count} invitados más`),
    someoneOnIt: (minutes) => `La atiende alguien · abierta hace ${minutes} min`,
    forward: 'Poner al principio',
    forwardSaid: (table) => `Poner ${table} al principio de la cola`,
  },
  fr: {
    course: (course, number, total, time) => `${course} · ${number} sur ${total} · depuis ${time}`,
    newestFirst: 'Les plus récentes d’abord',
    goTo: (table) => `Aller à la table, ${table}`,
    fireAnother: 'Envoyer un service…',
    oneTable: (table) => `Envoi pour 1 table · ${table}`,
    fireAtOne: (course, table) => `Envoyer ${course} pour ${table}`,
    allFired: 'Plat déjà envoyé pour toutes les tables',
    checking: {
      start: () => 'Vérification du début du service…',
      fire: (table) => `${table} · Vérification de l’envoi du plat…`,
      next: () => 'Vérification du passage au service suivant…',
      end: () => 'Vérification de la fin du service…',
    },
    unknown: {
      start: () => 'Impossible de confirmer le début du service',
      fire: (table) => `${table} · Impossible de confirmer l’envoi du plat`,
      next: () => 'Impossible de confirmer le passage au service suivant',
      end: () => 'Impossible de confirmer la fin du service',
    },
    checkAgain: 'Vérifier à nouveau',
    leavesOne: (name) =>
      `Ce choix exclut ${name} en raison d’une alerte. Faites un choix à part pour cette personne.`,
    leavesMany: (names) => `Ce choix exclut ${names} en raison de leurs alertes.`,
    more: (count) => (count < 2 ? `${count} autre invité` : `${count} autres invités`),
    someoneOnIt: null,
    forward: 'Mettre en tête',
    forwardSaid: (table) => `Mettre ${table} en tête de file`,
  },
  pt: {
    course: (course, number, total, time) =>
      `${course} · ${number} de ${total} · desde ${one(time) ? 'a' : 'as'} ${time}`,
    newestFirst: 'Os mais recentes primeiro',
    goTo: (table) => `Ir para a mesa, ${table}`,
    fireAnother: 'Mandar avançar um serviço…',
    oneTable: (table) => `1 mesa por avançar · ${table}`,
    fireAtOne: (course, table) => `Mandar avançar ${course} para ${table}`,
    allFired: 'Todas as mesas já avançaram',
    checking: {
      start: () => 'A verificar se o serviço começou…',
      fire: (table) => `${table} · A verificar se o serviço avançou…`,
      next: () => 'A verificar a passagem ao serviço seguinte…',
      end: () => 'A verificar se o serviço terminou…',
    },
    unknown: {
      start: () => 'Não foi possível confirmar se o serviço começou',
      fire: (table) => `${table} · Não foi possível confirmar se o serviço avançou`,
      next: () => 'Não foi possível confirmar a passagem ao serviço seguinte',
      end: () => 'Não foi possível confirmar se o serviço terminou',
    },
    checkAgain: 'Voltar a verificar',
    leavesOne: (name) =>
      `Esta escolha deixa de fora ${name}, que tem um alerta. Escolha para essa pessoa em separado.`,
    leavesMany: (names) => `Esta escolha deixa de fora ${names}, que têm alertas.`,
    more: (count) => (count === 1 ? 'mais 1 convidado' : `mais ${count} convidados`),
    someoneOnIt: null,
    forward: 'Pôr no início',
    forwardSaid: (table) => `Pôr ${table} no início da fila`,
  },
};

export const storyWords = ({ language }: Pick<Speech, 'language'>) => STORY[language];

/** A course as it stands inside a sentence or on a button. */
export const courseWord = ({ locale }: Pick<Speech, 'locale'>, id: Course) =>
  nameOfCourse(id).toLocaleLowerCase(locale);

const timeOf = (iso: string) => {
  const time = hourOf(iso);

  return { time, ...hourContext(time) };
};

/** The running course: whole on an iPad, short on a phone. */
export function runningLine(speech: Speech, room: ServiceRoom, short: boolean): string {
  const { course, courses } = room;
  if (course == null) return speech.t('service.run.lineNotStarted');
  const at = timeOf(course.since);

  return short
    ? storyWords(speech).course(course.name, course.number, courses.length, at.time)
    : speech.t('service.run.line', {
        course: course.name,
        number: course.number,
        total: courses.length,
        ...at,
      });
}

/** How many tables the running course is still to be fired at; the one by name where there is one. */
export function stillLine(speech: Speech, room: ServiceRoom): string | null {
  const { course } = room;
  if (room.phase !== 'on' || course == null) return null;
  const left = room.tables.filter((table) => canFireAt(table, course.id));
  if (left.length === 0) return storyWords(speech).allFired;
  const count = speech.t('service.run.offerNow', { count: left.length });

  return [
    ...count.split(' · ').slice(1),
    ...(left.length === 1 ? [nameOfTable(left[0]?.key ?? '')] : []),
  ].join(' · ');
}

export const firedLine = ({ t }: Speech, table: string, iso: string) =>
  `${nameOfTable(table)} · ${t('service.run.tableFired', timeOf(iso))}`;

/** Who has a request and how long it has been open, as its own card says it. */
export function requestLine(
  speech: Speech,
  { openedAt, takenBy }: Pick<GuestRequestRead, 'openedAt' | 'takenBy'>,
  now: string,
  offlineSince: string | null,
): string {
  const { t } = speech;
  const minutes = minutesOpen(openedAt, new Date(offlineSince ?? now));
  const nameless = takenBy?.name === '' ? storyWords(speech).someoneOnIt : null;
  const line =
    takenBy == null
      ? t('service.floor.requests.nobody', { minutes })
      : takenBy.you
        ? t('service.floor.requests.you', { minutes })
        : (nameless?.(minutes) ??
          t('service.floor.requests.other', {
            name: takenBy.name === '' ? t('service.unnamed') : takenBy.name,
            minutes,
          }));

  return offlineSince == null
    ? line
    : t('service.floor.requests.asOf', { line, time: hourOf(offlineSince) });
}

export function alertLines(
  speech: Speech,
  alert: RoomAlertRead,
  requests: readonly GuestRequestRead[],
  now: string,
  offlineSince: string | null,
): { title: string; line: string } {
  const words = alertWords(speech.i18n.t, alert, nameOfTable);
  const open = alert.kind === 'request' && requests.find(({ id }) => id === alert.request);

  return open ? { ...words, title: requestLine(speech, open, now, offlineSince) } : words;
}

const NAMED = 3;

/** Whom a choice for everyone leaves out because they have a flag, or null when it leaves out nobody. */
export function leavesOut(speech: Speech, names: readonly string[]): string | null {
  const words = storyWords(speech);
  const [first] = names;
  if (first == null) return null;
  if (names.length === 1) return words.leavesOne(first);
  const rest = names.length - NAMED;

  return words.leavesMany(
    listed(speech, [...names.slice(0, NAMED), ...(rest > 0 ? [words.more(rest)] : [])]),
  );
}

export const dishWord = ({ i18n }: Speech, name: string | null) => itemName(i18n.t, name);
