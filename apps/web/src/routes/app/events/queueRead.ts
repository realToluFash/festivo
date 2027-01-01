import { realtimeTopic } from '@soirely/api-client';
import {
  type OnItLine,
  type QueueBoardRead,
  type QueueBoardSection,
  type QueuePlaceRead,
  type SectionQueueRead,
  listFormat,
  newerBoard,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../../../api.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { servingTableName } from './servingTableName.ts';
import { useHubTopics } from './useHubTopics.ts';

const REREAD_MS = 30_000;

const CHANGE_SETTLES_MS = 250;

export type QueueSeen =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'shown'; read: QueueBoardRead };

/** The sections' queues (sc-36033): read whole, then kept by each queue the service's messages carry, and read again on any other change. */
export function useQueueBoard(eventId: string) {
  const [seen, setSeen] = useState<QueueSeen>({ kind: 'loading' });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const read = useCallback(async () => {
    try {
      const board = await api.queueBoard(eventId);
      if (!Array.isArray(board.sections)) throw new TypeError('No sections in the queue board');
      setSeen((was) => ({
        kind: 'shown',
        read: newerBoard(was.kind === 'shown' ? was.read : null, board),
      }));
    } catch {
      setSeen((was) => (was.kind === 'shown' ? was : { kind: 'failed' }));
    }
  }, [eventId]);
  const soon = useCallback(() => {
    if (timer.current != null) clearTimeout(timer.current);
    timer.current = setTimeout(() => void read(), CHANGE_SETTLES_MS);
  }, [read]);
  const answered = useCallback((queue: SectionQueueRead) => {
    setSeen((was) =>
      was.kind === 'shown' ? { kind: 'shown', read: withQueue(was.read, queue) } : was,
    );
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void read(), 0);
    const every = setInterval(() => void read(), REREAD_MS);

    return () => {
      clearTimeout(first);
      clearInterval(every);
      if (timer.current != null) clearTimeout(timer.current);
    };
  }, [read]);

  useHubTopics(
    [realtimeTopic('EventService', eventId)],
    () => api.serviceSubscription(eventId),
    (data) => {
      if ((data as { type?: string } | null)?.type === 'heartbeat') return;
      const queue = queueIn(data);
      if (queue == null) soon();
      else answered(queue);
    },
    soon,
  );

  return { seen, readAgain: read, answered };
}

/** The queue a service message carries whole, which needs no read after it; any other message only says to read again. */
export function queueIn(data: unknown): SectionQueueRead | null {
  const message = data as { type?: unknown; queue?: SectionQueueRead | null } | null;

  return message?.type === 'queue' ? (message.queue ?? null) : null;
}

/** The board with one section's queue as the API answered a change to it. */
export function withQueue(read: QueueBoardRead, queue: SectionQueueRead): QueueBoardRead {
  return {
    ...read,
    sections: read.sections.map((section) => {
      if (section.id !== queue.section.id || section.version > queue.version) return section;
      const at = new Map(queue.places.map((key, index) => [key, index]));
      const place = (one: QueuePlaceRead) => at.get(one.key) ?? Number.MAX_SAFE_INTEGER;

      return {
        ...section,
        version: queue.version,
        places: [...section.places].sort((a, b) => place(a) - place(b)),
      };
    }),
  };
}

export function placeName(
  t: TFunction,
  place: Pick<QueuePlaceRead, 'kind' | 'name' | 'seats'>,
): string {
  return servingTableName(t, place);
}

export function keyName(t: TFunction, section: QueueBoardSection, key: string): string {
  const place = section.places.find((one) => one.key === key);

  return place == null ? key : placeName(t, place);
}

export function placeLine(t: TFunction, place: QueuePlaceRead): string {
  const { course } = place;

  return [
    course.due > 0
      ? t('service.queue.line.servedOf', { served: course.served, due: course.due })
      : '',
    course.choice > 0 ? t('service.queue.line.choice', { count: course.choice }) : '',
    place.toServe > 0 ? t('service.queue.line.toServe', { count: place.toServe }) : '',
    course.onTray > 0 ? t('service.queue.line.onTray', { count: course.onTray }) : '',
    course.kitchen > 0 ? t('service.queue.line.kitchen', { count: course.kitchen }) : '',
    place.owed > 0 ? t('service.queue.line.owed', { count: place.owed }) : '',
  ]
    .filter((part) => part !== '')
    .map(keptWhole)
    .join('\u00A0· ');
}

/** A narrow line wraps between counts, never inside one, and a wrapped line ends in the dot rather than starting with it. */
function keptWhole(count: string): string {
  return count.replaceAll(' ', '\u00A0');
}

export function onItWords(t: TFunction, section: QueueBoardSection, line: OnItLine): string {
  switch (line.kind) {
    case 'serving':
      return t('service.queue.serving', {
        table: keyName(t, section, line.table),
        count: line.plates,
      });
    case 'next':
      return t('service.queue.next', { table: keyName(t, section, line.table) });
    case 'none':
      return t('service.queue.nobodyLeft');
    case 'notYet':
      return '';
  }
}

export function buildWords(
  t: TFunction,
  section: QueueBoardSection,
  picked: readonly string[],
): { line: string; save: string; canSave: boolean } {
  const rest = section.places.filter((one) => !picked.includes(one.key));
  const first = picked[0];

  return {
    line:
      picked.length === 0
        ? t('service.queue.buildStart')
        : rest.length > 0
          ? t('service.queue.buildThen', {
              tables: listFormat(dateLocale(), { type: 'conjunction' }).format(
                rest.map((one) => placeName(t, one)),
              ),
            })
          : t('service.queue.buildAll'),
    save:
      first == null
        ? t('service.queue.saveOff')
        : t('service.queue.save', { table: keyName(t, section, first) }),
    canSave: first != null,
  };
}
