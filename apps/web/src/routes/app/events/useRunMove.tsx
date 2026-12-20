import {
  ApiError,
  type MoveUndo,
  type Schedule,
  type ScheduleItem,
  asSchedule,
} from '@soirely/api-client';
import {
  type MoveOpen,
  type MovePlace,
  moveOpened,
  moveRequest,
  moveSeen,
  moveStepOf,
  moveUpdated,
  refusedChanges,
  seenAgain,
  serverClock,
  zonedAt,
} from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Toast } from '../../../components/Toast.tsx';
import { useHandOver } from '../../../layers.ts';

interface Moved {
  key: number;
  id: string;
  count: number;
  undo: MoveUndo[];
  titles: Readonly<Record<string, string>>;
}

/** sc-3894's Move on one schedule: the open step, the call that applies it, and the toast whose Undo takes it back. */
export function useRunMove({
  eventId,
  schedule,
  onSchedule,
  onSaid,
  onMoved,
  landAfter,
}: {
  eventId: string;
  schedule: Schedule;
  onSchedule: (schedule: Schedule) => void;
  onSaid: (words: string) => void;
  /** A move applied: its toast replaces any other the screen shows. */
  onMoved?: () => void;
  landAfter: (id: string, refused: boolean) => HTMLElement | null;
}) {
  const { t } = useTranslation();
  const [moving, setMoving] = useState<MoveOpen | null>(null);
  /** The hub can bring the host's own move before its answer, so the Move pressed keeps the schedule it was pressed on until then. */
  const [pressed, setPressed] = useState<{ moving: MoveOpen; on: Schedule } | null>(null);
  const busy = pressed != null;
  const [moved, setMoved] = useState<Moved | null>(null);
  const [notUndone, setNotUndone] = useState<string | null>(null);
  const presses = useRef(0);
  const undoing = useRef(false);
  const handOver = useHandOver();
  const openNow = useRef(moving);

  useEffect(() => {
    openNow.current = moving;
  }, [moving]);
  const shown = pressed != null && pressed.moving === moving ? pressed.on : schedule;
  const clockOn = (on: Schedule) => zonedAt(serverClock.now(), on.timeZone);
  const updated = moving == null ? null : moveUpdated(shown, moving, clockOn(shown));

  if (updated !== moving) setMoving(updated);
  const step = updated == null ? null : moveStepOf(shown, updated);

  function open(item: ScheduleItem, place: MovePlace | null) {
    setMoving(moveOpened(schedule.items, item.id, place, clockOn(schedule)));
    setNotUndone(null);
  }

  function choose(place: MovePlace) {
    if (moving != null) setMoving(moveOpened(schedule.items, moving.id, place, clockOn(schedule)));
  }

  function cancel() {
    setMoving(null);
  }

  /** True when the move was applied and its Move is still the one open: the answer to a Move closed or replaced since changes nothing on screen but the toast. */
  async function apply(): Promise<boolean> {
    if (moving == null || step?.kind !== 'changes' || busy) return false;
    const was = moving;
    const { place, seen } = moveRequest(schedule.items, was.id, step.place);
    const settle = (next: MoveOpen | null) => setMoving((now) => (now === was ? next : now));
    setPressed({ moving: was, on: schedule });
    try {
      const answer = await api.moveScheduleItem(eventId, was.id, place, seen);
      onSchedule(answer.schedule);
      presses.current += 1;
      const title = schedule.items.find((one) => one.id === was.id)?.title;
      setMoved({
        key: presses.current,
        id: was.id,
        count: answer.moved,
        undo: answer.undo,
        titles: Object.fromEntries([
          ...(title == null ? [] : [[was.id, title]]),
          ...step.changes.map((one) => [one.id, one.title]),
        ]),
      });
      onSaid('');
      onMoved?.();
      const still = openNow.current === was;
      settle(null);
      return still;
    } catch (error) {
      const now = error instanceof ApiError ? asSchedule(error.problem.schedule) : null;
      if (error instanceof ApiError && error.code === 'move_outside') {
        settle({
          ...was,
          refused: refusedChanges(schedule.items, error.problem.movedOutside ?? []),
          offline: false,
        });
        return false;
      }
      const again =
        error instanceof ApiError && error.status === 412 && now != null
          ? now
          : error instanceof ApiError && (error.status === 409 || error.status === 404)
            ? await api.schedule(eventId).catch(() => null)
            : null;
      if (again == null) {
        settle({ ...was, offline: true });
        return false;
      }
      onSchedule(again);
      settle({
        ...seenAgain(again.items, was, clockOn(again)),
        stale: true,
        offline: false,
        seen: moveSeen(again.items, was.id),
      });
      return false;
    } finally {
      setPressed(null);
    }
  }

  /** A refusal for a changed item ends the move's Undo; one that never reached the API keeps it, so the next press tries again. */
  async function undo() {
    if (moved == null || undoing.current) return;
    const was = moved;
    undoing.current = true;
    try {
      onSchedule(await api.undoScheduleMove(eventId, was.undo));
      setMoved(null);
      setNotUndone(null);
      onSaid(t('runMove.undone'));
      handOver(() => landAfter(was.id, false));
    } catch (error) {
      const changed =
        error instanceof ApiError && error.code === 'move_undo_stale'
          ? (error.problem.changedItem ?? '')
          : null;
      if (changed == null) {
        setNotUndone(t('runMove.notUndone'));
      } else {
        setMoved(null);
        const now = await api.schedule(eventId).catch(() => null);
        if (now != null) onSchedule(now);
        const title = was.titles[changed];
        const gone = !(now ?? schedule).items.some((one) => one.id === changed);
        setNotUndone(
          title == null
            ? t('runMove.undoRefusedAny')
            : gone
              ? t('runMove.undoDeleted', { title })
              : t('runMove.undoRefused', { title }),
        );
      }
      handOver(() => landAfter(was.id, true));
    } finally {
      undoing.current = false;
    }
  }

  const toast =
    moved == null ? null : (
      <Toast
        key={moved.key}
        words={t('runMove.moved', { count: moved.count })}
        counted={{ said: t('schedule.undoOpen') }}
        onUndo={() => void undo()}
        onClose={() => setMoved(null)}
      />
    );

  return {
    moving,
    step,
    busy,
    notUndone,
    toast,
    open,
    choose,
    cancel,
    apply,
    clearNotUndone: () => setNotUndone(null),
    dismissMoved: () => setMoved(null),
  };
}
