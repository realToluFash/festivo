import { flagWords } from '../../kit/flagWords.ts';
import {
  type FacedPlate,
  type StationItemLine,
  type StationTray,
  notSentLine,
} from '../../kit/kitchenStation.ts';
import { hourOf, listed, spoken } from '../serviceNext/nextWords.ts';
import type { Language, Speech } from '../writeToGuests/writeWords.ts';
import { type Note, type Now, type Refused, readsOf, stationNamed } from './stationNow.ts';

interface StoryWords {
  position: (n: number) => string;
  positionSaid: (n: number) => string;
  firstSaid: (plates: string) => string;
  notSent: string;
  showUpdate: string;
  unconfirmed: string;
  noAvailability: string;
  checkAgain: string;
}

/** The linguist's words for the story (sc-216084). */
const STORY: Record<Language, StoryWords> = {
  en: {
    position: (n) => `Position ${n}`,
    positionSaid: (n) => `Position ${n} on the tray`,
    firstSaid: (plates) => `Dish first with clean tools: ${plates}`,
    notSent: 'Not sent',
    showUpdate: 'Show update',
    unconfirmed: 'Unconfirmed',
    noAvailability: 'Could not confirm availability.',
    checkAgain: 'Check again',
  },
  es: {
    position: (n) => `Posición ${n}`,
    positionSaid: (n) => `Posición ${n} en la bandeja`,
    firstSaid: (plates) => `Emplatar primero con utensilios limpios: ${plates}`,
    notSent: 'No enviado',
    showUpdate: 'Ver actualización',
    unconfirmed: 'Sin confirmar',
    noAvailability: 'No se ha podido confirmar la disponibilidad.',
    checkAgain: 'Volver a comprobar',
  },
  fr: {
    position: (n) => `Position ${n}`,
    positionSaid: (n) => `Position ${n} sur le plateau`,
    firstSaid: (plates) => `Dresser en premier avec des ustensiles propres : ${plates}`,
    notSent: 'Non envoyé',
    showUpdate: 'Voir la mise à jour',
    unconfirmed: 'Non confirmé',
    noAvailability: 'Impossible de confirmer la disponibilité.',
    checkAgain: 'Vérifier à nouveau',
  },
  pt: {
    position: (n) => `Posição ${n}`,
    positionSaid: (n) => `Posição ${n} no tabuleiro`,
    firstSaid: (plates) => `Empratar primeiro com utensílios limpos: ${plates}`,
    notSent: 'Não enviado',
    showUpdate: 'Ver atualização',
    unconfirmed: 'Por confirmar',
    noAvailability: 'Não foi possível confirmar a disponibilidade.',
    checkAgain: 'Voltar a verificar',
  },
};

export const storyWords = ({ language }: Pick<Speech, 'language'>) => STORY[language];

interface Named {
  name: string | null;
  course: string | null;
}

/** A dish of an earlier course says which. */
export function dishName({ t }: Speech, { name, course }: Named): string {
  const item = name ?? t('station.chefsChoice');

  return course == null ? item : t('station.courseItem', { course, item });
}

export const seatName = ({ t }: Speech, { seat }: Pick<FacedPlate, 'seat'>) =>
  t('station.seat', { seat });

export const plateFlags = ({ i18n }: Speech, { flags }: Pick<FacedPlate, 'flags'>) =>
  flagWords(i18n.t, flags, 'name');

/** What is still to be dished for a flagged plate, before anything else on its tray. */
export interface First {
  plate: FacedPlate;
  items: FacedPlate['items'];
}

/** The flagged plates something from here is still missing on, in the order the disher faces them. */
export const firstOf = (faced: readonly FacedPlate[]): First[] =>
  faced
    .filter((plate) => plate.flagged)
    .map((plate) => ({ plate, items: plate.items.filter((item) => item.mark == null) }))
    .filter(({ items }) => items.length > 0);

export const hereLine = ({ t }: Speech, { waiter, plates, hereSince }: StationTray) =>
  hereSince == null
    ? t('station.trayLine', { waiter, count: plates })
    : t('station.hereLine', { waiter, count: plates, time: hourOf(hereSince) });

const sentence = (words: string) => (/[.!?]$/.test(words) ? words : `${words}.`);

/** A tray as it is heard: whose it is, what goes first, then each plate by its place on the tray. */
export function traySaid(
  speech: Speech,
  { tray, faced }: { tray: StationTray; faced: readonly FacedPlate[] },
  { arrivedFirst, note }: { arrivedFirst: boolean; note: string | null },
): string {
  const { t } = speech;
  const words = storyWords(speech);
  const first = firstOf(faced).map(({ plate, items }) =>
    spoken([
      words.positionSaid(plate.position),
      seatName(speech, plate),
      ...plateFlags(speech, plate),
      ...items.map((item) => dishName(speech, item)),
    ]),
  );
  const plates = faced.map((plate) =>
    spoken([
      words.positionSaid(plate.position),
      seatName(speech, plate),
      plate.variant,
      ...plateFlags(speech, plate),
      plate.markThis && t('station.markThisPlate'),
      ...(plate.items.length === 0
        ? [t('station.saidNothing')]
        : plate.items.flatMap((item) => [dishName(speech, item), itemWord(speech, item)])),
    ]),
  );

  return [
    arrivedFirst && t('station.arrivedFirst'),
    spoken([
      tray.station,
      tray.table,
      tray.paused && t('station.saidPaused'),
      hereLine(speech, tray).replaceAll(' · ', ', '),
      tray.flagged > 0 && t('station.flagged', { count: tray.flagged }),
    ]),
    first.length > 0 && words.firstSaid(first.join('. ')),
    t('station.saidFromLeft', { plates: plates.join('. ') }),
    note,
  ]
    .filter((part) => typeof part === 'string' && part !== '')
    .map((part) => sentence(part as string))
    .join(' ');
}

/** What the waiter has said of a dish on the tray, or how it stands while they have said nothing. */
export function itemWord({ t }: Speech, item: FacedPlate['items'][number]): string | null {
  if (item.mark === 'on') return t('service.mark.on');
  if (item.mark === 'notOn') return t('service.mark.notOn');
  if (item.mark === 'bringAfter') return t('service.mark.bringAfter');
  if (item.runOut) return t('station.runOut.word');

  return item.preparing ? t('service.item.preparing') : null;
}

/** How long a dish in preparation will be, or has been once guests wait past the time given, and how many wait. */
export function dishLine({ t }: Speech, line: StationItemLine): string | null {
  const { item, heldUp, waiting } = line;
  if (item.state !== 'preparing') return null;
  const parts = [
    heldUp != null
      ? t('station.heldUpFor', { count: heldUp })
      : item.readyIn != null && t('station.readyInLine', { count: item.readyIn }),
    waiting > 0 && t('station.waiting', { count: waiting }),
  ].filter((part) => typeof part === 'string');

  return parts.length === 0 ? null : parts.join(' · ');
}

export const refusalLine = (speech: Speech, now: Now, { line }: Refused) =>
  notSentLine(speech.i18n.t, line, readsOf(now));

export function noteLine({ t }: Speech, note: Note, item: string): string {
  switch (note.kind) {
    case 'offline':
      return t(`service.needsConnection.${note.what}`, { item });
    case 'taken':
      return t('station.runOut.taken', { item, name: note.by, time: hourOf(note.at) });
    case 'ranOut':
      return t('service.notSent.itemNow.runOut', { item, by: note.by });
  }
}

export const stationsNamed = (speech: Speech, ids: readonly string[]) =>
  listed(speech, ids.map(stationNamed));

export function movedLine({ t }: Speech, { moved }: Pick<Now, 'moved'>): string | null {
  if (moved == null) return null;
  const { station } = moved;
  if (moved.kind === 'asWell') return t('station.movedAsWell', { station, also: moved.also });

  return t(moved.kind === 'moved' ? 'station.movedTo' : 'station.picked', { station });
}
