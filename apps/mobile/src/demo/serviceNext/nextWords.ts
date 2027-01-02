import { type FloorRead, type NextPlate, type ServiceGuestRead } from '@soirely/domain';

import { flagWords } from '../../kit/flagWords.ts';
import type { Language, Speech } from '../writeToGuests/writeWords.ts';
import { DISH, PLANTAIN_BY } from './nextEvening.ts';
import type { Done, Refusal, Row } from './nextNow.ts';
import { platesIn } from './nextSteps.ts';

interface StoryWords {
  setDown: string;
  settled: (stop: string) => string;
  pausedAt: (time: string) => string;
  noTray: string;
  seatSaid: (table: string, seat: string) => string;
  stage: string;
  onIt: string;
  you: string;
  opened: string;
  nobody: string;
}

/** The linguist's words for the story (sc-216084). */
const STORY: Record<Language, StoryWords> = {
  en: {
    setDown: 'Tray set down',
    settled: (stop) => `${stop}, all settled`,
    pausedAt: (time) => `Paused since ${time}`,
    noTray: 'No tray in hand. Start the tray from the list.',
    seatSaid: (table, seat) => `${table}, seat ${seat}`,
    stage: 'Stage',
    onIt: 'On it',
    you: 'You',
    opened: 'Opened',
    nobody: 'Nobody',
  },
  es: {
    setDown: 'Bandeja colocada',
    settled: (stop) => `${stop}, todo visto`,
    pausedAt: (time) => `En pausa: ${time}`,
    noTray: 'No hay ninguna bandeja en curso. Empiece la bandeja desde la lista.',
    seatSaid: (table, seat) => `${table}, asiento ${seat}`,
    stage: 'Estado',
    onIt: 'A cargo',
    you: 'Usted',
    opened: 'Abierta',
    nobody: 'Nadie',
  },
  fr: {
    setDown: 'Plateau déposé',
    settled: (stop) => `${stop}, tout est réglé`,
    pausedAt: (time) => `En pause depuis ${time}`,
    noTray: 'Aucun plateau en cours. Commencez le plateau depuis la liste.',
    seatSaid: (table, seat) => `${table}, place ${seat}`,
    stage: 'État',
    onIt: 'Responsable',
    you: 'Vous',
    opened: 'Ouverte',
    nobody: 'Personne',
  },
  pt: {
    setDown: 'Tabuleiro pousado',
    settled: (stop) => `${stop}, tudo visto`,
    pausedAt: (time) => `Em pausa: ${time}`,
    noTray: 'Nenhum tabuleiro em curso. Comece o tabuleiro a partir da lista.',
    seatSaid: (table, seat) => `${table}, lugar ${seat}`,
    stage: 'Estado',
    onIt: 'Responsável',
    you: 'A seu cargo',
    opened: 'Aberto',
    nobody: 'Ninguém',
  },
};

export const storyWords = ({ language }: Pick<Speech, 'language'>) => STORY[language];

/** The wedding's own clock, whatever the device's: London in November is at its standard time. */
export const hourOf = (iso: string) => new Date(iso).toISOString().slice(11, 16);

export const spoken = (parts: readonly (string | null | undefined | false)[]) =>
  parts.filter((part) => typeof part === 'string' && part !== '').join(', ');

type Who = Pick<ServiceGuestRead, 'seat' | 'name'>;

export const seatOf = ({ t }: Speech, { seat }: Pick<Who, 'seat'>) =>
  t('service.floor.seat', { seat });

/** By seat and name, or by seat alone where the read gives no name. */
export const whoOf = (speech: Speech, guest: Who) =>
  guest.name == null
    ? seatOf(speech, guest)
    : speech.t('service.next.seatName', { seat: seatOf(speech, guest), name: guest.name });

export const nameOf = (speech: Speech, guest: Who) => guest.name ?? seatOf(speech, guest);

/** As the Undo line has it: the number on the plate's disc, then the name. */
const shortWho = (speech: Speech, guest: Who) =>
  guest.name == null
    ? seatOf(speech, guest)
    : speech.t('service.next.seatName', { seat: guest.seat, name: guest.name });

export const flagsOf = (speech: Speech, guest: Pick<ServiceGuestRead, 'flags'>): string[] =>
  flagWords(speech.i18n.t, guest.flags, 'meal');

export const listed = ({ locale }: Speech, items: readonly string[]) =>
  new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);

/** The plate's dishes, each that comes later said so. */
export function dishOf({ t }: Speech, one: NextPlate, after: ReadonlySet<string>): string {
  return one.plate.items
    .map((item) => {
      const name = item.name ?? t('service.floor.chefsChoice');

      return after.has(item.key) ? t('service.next.toFollow', { item: name }) : name;
    })
    .join(', ');
}

/** The cook's own estimate, which the page counts down from once it is nearer than that. */
const minutesLeft = (readyIn: number, at: string) =>
  Math.max(1, Math.min(readyIn, Math.ceil((Date.parse(PLANTAIN_BY) - Date.parse(at)) / 60_000)));

export function waitingWords({ t }: Speech, row: Row, at: string) {
  return {
    dish: t('service.next.waitingFor', {
      items: row.items.map((item) => item ?? t('service.floor.chefsChoice')).join(', '),
    }),
    ready:
      row.readyIn == null ? null : t('service.readyIn', { minutes: minutesLeft(row.readyIn, at) }),
  };
}

function guestAt(floor: FloorRead, plate: string): Who {
  const on = platesIn(floor).find((one) => one.id === plate);
  const guest = floor.courses
    .flatMap((course) => course.tables.flatMap((table) => table.guests))
    .find((one) => one.id === on?.guestId);

  return guest ?? { seat: '', name: null };
}

const tableAt = (floor: FloorRead, key: string) =>
  floor.courses[0]?.tables.find((one) => one.key === key)?.name ?? '';

export function doneWords(speech: Speech, floor: FloorRead, done: Done): string {
  const { t } = speech;
  const who = 'plate' in done ? shortWho(speech, guestAt(floor, done.plate)) : '';
  const item = 'item' in done ? (DISH[done.item] ?? '') : '';
  switch (done.kind) {
    case 'start':
      return t('service.next.step.start', { table: tableAt(floor, done.table) });
    case 'takeToTable':
      return t('service.next.step.take', { table: tableAt(floor, done.table) });
    case 'mark':
      return t('service.next.step.mark', { item, mark: t(`service.mark.${done.mark}`), who });
    case 'bringAfter':
      return t('service.next.step.bringAfter', { item, who });
    case 'takeOff':
      return t('service.next.step.takeOff', { who });
    case 'tick':
      return t('service.next.step.tick', { who });
    case 'sendBack': {
      const plate = platesIn(floor).find((one) => one.id === done.plate);

      return t('service.floor.step.sentBack', {
        guest: nameOf(speech, guestAt(floor, done.plate)),
        items: listed(
          speech,
          (plate?.items ?? []).map((one) => one.name ?? ''),
        ),
        reason: t(`service.sentBack.${done.reason}`),
      });
    }
    case 'check':
      return t('service.next.step.check');
    case 'allServed':
      return t('service.next.step.allServed');
    case 'pauseTray':
      return t('service.next.step.pause');
    case 'carryOn':
      return t('service.next.step.carryOn');
    case 'choice':
      return t('service.floor.step.choice', {
        choice: t(`service.choice.${done.choice}`),
        guest: nameOf(speech, guestAt(floor, done.plate)),
      });
  }
}

export function refusedWords(speech: Speech, floor: FloorRead, refusal: Refusal): string {
  const { t } = speech;
  switch (refusal.kind) {
    case 'start':
      return t('service.needsConnection.startTray');
    case 'tick':
      return t('service.needsConnection.flaggedTick', {
        name: nameOf(speech, guestAt(floor, refusal.plate)),
      });
    case 'request':
      return t('service.floor.requests.offlineTake');
    case 'answer':
      return t('service.needsConnection.answer');
  }
}
