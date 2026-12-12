import {
  ApiError,
  type MoveUndo,
  type Schedule,
  type ScheduleItem,
  asSchedule,
} from '@soirely/api-client';
import { type MovePlace, moveRequest, moveSeen } from '@soirely/domain';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Toast } from '../../../components/Toast.tsx';
import { useHandOver } from '../../../layers.ts';
import { type Moving, moveStepOf, opened } from './runMove.ts';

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
  landAfter,
}: {
  eventId: string;
  schedule: Schedule;
  onSchedule: (schedule: Schedule) => void;
  onSaid: (words: string) => void;
  landAfter: (id: string, refused: boolean) => HTMLElement | null;
}) {
  const { t } = useTranslation();
  const [moving, setMoving] = useState<Moving | null>(null);
  /** The hub can bring the host's own move before its answer, so the step pressed stays as it was until then. */
  const [pressedOn, setPressedOn] = useState<Schedule | null>(null);
  const busy = pressedOn != null;
  const [moved, setMoved] = useState<Moved | null>(null);
  const [notUndone, setNotUndone] = useState<string | null>(null);
  const presses = useRef(0);
  const undoing = useRef(false);
  const handOver = useHandOver();
  const shown = pressedOn ?? schedule;
  const step = moving == null ? null : moveStepOf(shown, moving);
  const seen = moving == null ? '' : moveSeen(shown.items, moving.id);

  if (moving != null && step == null) setMoving(null);
  else if (moving != null && moving.seen !== seen)
    setMoving({ ...moving, seen, stale: true, offline: false });

  function open(item: ScheduleItem, place: MovePlace | null) {
    setMoving(opened(schedule.items, item.id, place));
    setNotUndone(null);
  }

  function choose(place: MovePlace) {
    if (moving != null) setMoving(opened(schedule.items, moving.id, place));
  }

  function cancel() {
    setMoving(null);
  }

  async function apply(): Promise<boolean> {
    if (moving == null || step?.kind !== 'changes' || busy) return false;
    const { place, seen } = moveRequest(schedule.items, moving.id, step.place);
    setPressedOn(schedule);
    try {
      const answer = await api.moveScheduleItem(eventId, moving.id, place, seen);
      onSchedule(answer.schedule);
      presses.current += 1;
      const title = schedule.items.find((one) => one.id === moving.id)?.title;
      setMoved({
        key: presses.current,
        id: moving.id,
        count: answer.moved,
        undo: answer.undo,
        titles: Object.fromEntries([
          ...(title == null ? [] : [[moving.id, title]]),
          ...step.changes.map((one) => [one.id, one.title]),
        ]),
      });
      onSaid('');
      setMoving(null);
      return true;
    } catch (error) {
      const now = error instanceof ApiError ? asSchedule(error.problem.schedule) : null;
      if (error instanceof ApiError && error.code === 'move_outside') {
        setMoving({ ...moving, refused: error.problem.movedOutside ?? [], offline: false });
        return false;
      }
      const again =
        error instanceof ApiError && error.status === 412 && now != null
          ? now
          : error instanceof ApiError && error.status === 409
            ? await api.schedule(eventId).catch(() => null)
            : null;
      if (again == null) {
        setMoving({ ...moving, offline: true });
        return false;
      }
      onSchedule(again);
      setMoving({ ...moving, stale: true, offline: false, seen: moveSeen(again.items, moving.id) });
      return false;
    } finally {
      setPressedOn(null);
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
  };
}
