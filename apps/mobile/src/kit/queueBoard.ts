import {
  type QueueBoardRead,
  type QueueBoardSection,
  type QueueMove,
  type QueuePerson,
  type QueuePlaceRead,
  type SectionQueueRead,
  QUEUE_MOVES,
  builtQueue,
  listFormat,
  onItLine,
  pickedAgain,
  queueFocusAfter,
  queueMoveDrawn,
  queueTags,
  queueUpNext,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { blockName } from './blockName.ts';

export type QueueSeen =
  | { kind: 'loading' }
  | { kind: 'refused' }
  | { kind: 'failed' }
  | { kind: 'shown'; board: QueueBoardRead };

export type QueueNotice =
  | { kind: 'offline' }
  | { kind: 'conflict'; section: string; by: string | null }
  | { kind: 'failed'; did: 'move' | 'save' };

export interface QueueBuild {
  section: string;
  picked: string[];
  version: number;
}

export interface QueuePanel {
  section: string | null;
  build: QueueBuild | null;
  notice: QueueNotice | null;
}

export const QUEUE_PANEL: QueuePanel = { section: null, build: null, notice: null };

export type ServiceMessage =
  { kind: 'heartbeat' } | { kind: 'queue'; queue: SectionQueueRead } | { kind: 'read' };

/** A queue change carries its queue whole and asks no read after it; a heartbeat asks nothing; any other message says to read again. */
export function serviceMessage(data: string | null): ServiceMessage {
  if (data == null) return { kind: 'read' };
  let message: { type?: unknown; queue?: SectionQueueRead | null };
  try {
    message = JSON.parse(data) as typeof message;
  } catch {
    return { kind: 'read' };
  }
  if (message?.type === 'heartbeat') return { kind: 'heartbeat' };
  if (message?.type === 'queue' && message.queue != null)
    return { kind: 'queue', queue: message.queue };

  return { kind: 'read' };
}

/** Nothing but Floor and Queue reads the queue: no other read on the service topic is asked for again by a queue change. */
export function readAgainOn(data: string | null): boolean {
  return serviceMessage(data).kind === 'read';
}

export function withQueue(board: QueueBoardRead, queue: SectionQueueRead): QueueBoardRead {
  return {
    ...board,
    sections: board.sections.map((section) => {
      if (section.id !== queue.section.id || section.version > queue.version) return section;
      const at = new Map(section.places.map((place) => [place.key, place]));
      const places = queue.places.flatMap((key) => at.get(key) ?? []);

      return { ...section, version: queue.version, places };
    }),
  };
}

export function shownSection(board: QueueBoardRead, panel: QueuePanel): QueueBoardSection | null {
  return (
    board.sections.find((section) => section.id === panel.section) ??
    board.sections.find((section) => section.places.length > 0) ??
    board.sections[0] ??
    null
  );
}

export function chooseSection(panel: QueuePanel, section: string): QueuePanel {
  return {
    ...panel,
    section,
    notice: panel.notice?.kind === 'conflict' ? null : panel.notice,
  };
}

export function refusedOffline(panel: QueuePanel): QueuePanel {
  return { ...panel, notice: { kind: 'offline' } };
}

export function backOnline(panel: QueuePanel): QueuePanel {
  return panel.notice?.kind === 'offline' ? { ...panel, notice: null } : panel;
}

export function startBuild(
  panel: QueuePanel,
  section: QueueBoardSection,
  online: boolean,
): QueuePanel {
  if (!online) return refusedOffline(panel);

  return {
    ...panel,
    section: section.id,
    build: { section: section.id, picked: [], version: section.version },
    notice: null,
  };
}

export function pickPlace(panel: QueuePanel, key: string): QueuePanel {
  if (panel.build == null) return panel;

  return { ...panel, build: { ...panel.build, picked: pickedAgain(panel.build.picked, key) } };
}

export function cancelBuild(panel: QueuePanel): QueuePanel {
  return { ...panel, build: null };
}

export function noticeShown(panel: QueuePanel, section: string): QueueNotice | null {
  const notice = panel.notice;
  if (notice?.kind === 'conflict' && notice.section !== section) return null;

  return notice;
}

export type MoveAnswer =
  | { kind: 'offline' }
  | { kind: 'moved'; queue: SectionQueueRead; at: number; focus: QueueMove | null }
  | { kind: 'failed'; error: unknown };

/** Bring forward, Move up or Move down: sent at once, refused on the device offline, never kept to send later. */
export async function moveInQueue(
  online: boolean,
  key: string,
  move: QueueMove,
  send: () => Promise<SectionQueueRead>,
): Promise<MoveAnswer> {
  if (!online) return { kind: 'offline' };
  try {
    const queue = await send();
    const at = queue.places.indexOf(key);

    return { kind: 'moved', queue, at, focus: queueFocusAfter(move, at, queue.places.length) };
  } catch (error) {
    return { kind: 'failed', error };
  }
}

export type SaveAnswer =
  | { kind: 'offline' }
  | { kind: 'saved'; queue: SectionQueueRead }
  | { kind: 'changed'; queue: SectionQueueRead; by: string | null }
  | { kind: 'failed'; error: unknown };

/** Build the queue's Save: the whole order at the version the build began from. */
export async function saveBuilt(
  online: boolean,
  build: QueueBuild,
  places: readonly string[],
  send: (
    places: string[],
    version: number,
  ) => Promise<
    | { kind: 'saved'; queue: SectionQueueRead }
    | { kind: 'changed'; queue: SectionQueueRead; by: string | null }
  >,
): Promise<SaveAnswer> {
  if (!online) return { kind: 'offline' };
  try {
    const answer = await send(builtQueue(places, build.picked), build.version);
    if (answer.kind === 'saved') return answer;

    return { ...answer, by: answer.by ?? answer.queue.changed?.by.name ?? null };
  } catch (error) {
    return { kind: 'failed', error };
  }
}

export function afterSave(panel: QueuePanel, answer: SaveAnswer): QueuePanel {
  switch (answer.kind) {
    case 'offline':
      return refusedOffline(panel);
    case 'saved':
      return { ...panel, build: null, notice: null };
    case 'changed':
      return {
        ...panel,
        build: null,
        notice: { kind: 'conflict', section: answer.queue.section.id, by: answer.by },
      };
    case 'failed':
      return { ...panel, notice: { kind: 'failed', did: 'save' } };
  }
}

export function afterMove(panel: QueuePanel, answer: MoveAnswer): QueuePanel {
  if (answer.kind === 'offline') return refusedOffline(panel);

  return { ...panel, notice: answer.kind === 'failed' ? { kind: 'failed', did: 'move' } : null };
}

/** Each control's slot in a row: the move, or null where it cannot act and its slot stays empty. */
export function queueControls(index: number, count: number): (QueueMove | null)[] {
  if (count < 2) return [];

  return QUEUE_MOVES.map((move) => (queueMoveDrawn(move, index, count) ? move : null));
}

export function placeName(
  t: TFunction,
  place: Pick<QueuePlaceRead, 'kind' | 'name' | 'seats'>,
): string {
  return blockName(t, place);
}

export function nameOfKey(t: TFunction, board: QueueBoardRead, key: string): string {
  for (const section of board.sections) {
    const place = section.places.find((one) => one.key === key);
    if (place != null) return placeName(t, place);
  }

  return key;
}

export function placeLine(t: TFunction, place: QueuePlaceRead): string {
  return [
    place.course.due > 0
      ? t('service.queue.servedOf', { served: place.course.served, count: place.course.due })
      : '',
    place.course.choice > 0 ? t('service.queue.choice', { count: place.course.choice }) : '',
    place.toServe > 0 ? t('service.queue.toServe', { count: place.toServe }) : '',
    place.course.onTray > 0 ? t('service.queue.onTray', { count: place.course.onTray }) : '',
    place.course.kitchen > 0 ? t('service.queue.kitchen', { count: place.course.kitchen }) : '',
    place.owed > 0 ? t('service.queue.owedCount', { count: place.owed }) : '',
  ]
    .filter((part) => part !== '')
    .map(keptWhole)
    .join('\u00A0· ');
}

/** A narrow line wraps between counts, never inside one, and a wrapped line ends in the dot rather than starting with it. */
function keptWhole(count: string): string {
  return count.replaceAll(' ', '\u00A0');
}

export function tagWords(
  t: TFunction,
  section: QueueBoardSection,
  place: QueuePlaceRead,
): { kind: 'tray' | 'next' | 'served' | 'owed'; label: string }[] {
  return queueTags(section, place).map((tag) => ({
    kind: tag.kind,
    label:
      tag.kind === 'tray'
        ? t('service.queue.tag.tray', { name: tag.waiter })
        : t(`service.queue.tag.${tag.kind}`),
  }));
}

export function flaggedLine(t: TFunction, place: QueuePlaceRead): string | null {
  return place.flags.length === 0
    ? null
    : t('service.floor.flagged', { count: place.flags.length });
}

export function rowSaid(t: TFunction, section: QueueBoardSection, index: number): string {
  const place = section.places[index];
  if (place == null) return '';
  const flagged = flaggedLine(t, place);

  return [
    t('service.queue.placeOf', { at: index + 1, count: section.places.length }),
    placeName(t, place),
    placeLine(t, place),
    ...tagWords(t, section, place).map((tag) => tag.label),
    flagged ?? '',
  ]
    .filter((part) => part !== '')
    .join('. ');
}

export function movedSaid(t: TFunction, name: string, at: number, count: number): string {
  return t('service.queue.saidMoved', { table: name, at: at + 1, count });
}

export function savedSaid(t: TFunction, section: QueueBoardSection): string {
  const next = queueUpNext(section);
  const place = section.places.find((one) => one.key === next);

  return place == null
    ? t('service.queue.saidSavedNone', { section: section.name })
    : t('service.queue.saidSaved', { section: section.name, table: placeName(t, place) });
}

export function noticeWords(t: TFunction, notice: QueueNotice): string {
  switch (notice.kind) {
    case 'offline':
      return t('service.queue.offline');
    case 'failed':
      return t(notice.did === 'move' ? 'service.queue.moveFailed' : 'service.queue.saveFailed');
    case 'conflict':
      return notice.by == null
        ? t('service.queue.conflictUnnamed')
        : t('service.queue.conflict', { name: notice.by });
  }
}

export function buildWords(
  t: TFunction,
  locale: string,
  section: QueueBoardSection,
  picked: readonly string[],
): { line: string; save: string; canSave: boolean } {
  const names = new Map(section.places.map((place) => [place.key, placeName(t, place)]));
  const rest = section.places.filter((place) => !picked.includes(place.key));
  const first = picked[0];
  const line =
    picked.length === 0
      ? t('service.queue.buildStart')
      : rest.length > 0
        ? t('service.queue.buildThen', {
            tables: listFormat(locale, { type: 'conjunction' }).format(
              rest.map((place) => placeName(t, place)),
            ),
          })
        : t('service.queue.buildAll');

  return {
    line,
    save:
      first == null
        ? t('service.queue.saveOff')
        : t('service.queue.save', { table: names.get(first) ?? first }),
    canSave: first != null,
  };
}

export function pickSaid(
  t: TFunction,
  name: string,
  picked: readonly string[],
  key: string,
): string {
  const at = picked.indexOf(key);

  return at < 0
    ? t('service.queue.notPicked', { table: name })
    : t('service.queue.picked', { table: name, n: at + 1 });
}

export function initialsOf(name: string): string {
  const words = name.split(' ').filter((word) => word !== '');
  const ends = words.length > 1 ? [words[0], words.at(-1)] : words;

  return ends
    .map((word) => [...(word ?? '')][0] ?? '')
    .join('')
    .toLocaleUpperCase();
}

export function onItWords(
  t: TFunction,
  board: QueueBoardRead,
  section: QueueBoardSection,
  person: QueuePerson,
): string {
  const line = onItLine(section, person);
  switch (line.kind) {
    case 'serving':
      return t('service.queue.serving', {
        table: nameOfKey(t, board, line.table),
        count: line.plates,
      });
    case 'next':
      return t('service.queue.nextLine', { table: nameOfKey(t, board, line.table) });
    case 'none':
      return t('service.queue.nobodyLeft');
    case 'notYet':
      return '';
  }
}

export function sectionLine(t: TFunction, locale: string, section: QueueBoardSection): string {
  const people =
    section.people.length === 0
      ? t('service.queue.nobodyOnIt')
      : listFormat(locale, { type: 'conjunction' }).format(section.people.map((one) => one.name));
  const tables =
    section.places.length === 0
      ? t('service.queue.tablesNone')
      : t('service.queue.tables', { count: section.places.length });

  return t('service.queue.sectionLine', { people, tables });
}
