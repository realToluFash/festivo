import type { ProposalOutcome, ScheduleItem } from '@soirely/api-client';
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { TextInputInstance, ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import {
  type RunCard,
  type RunConversation,
  type RunLine,
  addedDetails,
  changedDetails,
  detailsOf,
  discardLine,
  discardRest,
  discardedWords,
  inTimeOrder,
  isDone,
  isOpen,
  latestCard,
  nextOpen,
  refused,
  refusedAt,
  refusedWords,
  savedLine,
  settledOutcome,
  undoneLine,
  withCard,
} from '../../kit/runningOrderDraft.ts';
import { readOut } from '../ReadOut.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';

/** The counted toast after a save: Undo reverses only the lines that press saved. */
export interface RunToast {
  callId: string;
  keys: readonly string[];
  words: string;
}

export interface RunningOrder {
  toast: RunToast | null;
  closeToast: () => void;
  accept: (callId: string, key: string) => void;
  acceptAll: (callId: string) => void;
  discard: (callId: string, key: string) => void;
  discardAll: (callId: string) => void;
  undo: () => void;
  acceptRef: (callId: string, key: string) => (view: ViewInstance | null) => void;
  inputRef: (input: TextInputInstance | null) => void;
  forget: () => void;
}

const FOCUS_AFTER_MS = 250;

type Saved = RunLine | 'failed';

export function useRunningOrder({
  eventId,
  conversation,
  setConversation,
}: {
  eventId: string;
  conversation: RunConversation;
  setConversation: Dispatch<SetStateAction<RunConversation>>;
}): RunningOrder {
  const { t } = useTranslation();
  const [toast, setToast] = useState<RunToast | null>(null);
  const turns = useRef(conversation.turns);
  const saving = useRef(false);
  const accepts = useRef(new Map<string, ViewInstance>());
  const input = useRef<TextInputInstance | null>(null);
  const recording = useRef<string | null>(null);
  const card = latestCard(conversation.turns);
  const outcome = card == null ? null : settledOutcome(card);

  useEffect(() => {
    turns.current = conversation.turns;
  }, [conversation.turns]);

  const cardOf = (callId: string): RunCard | null =>
    turns.current.find((turn) => turn.schedule?.callId === callId)?.schedule ?? null;

  const update = useCallback(
    (callId: string, change: (now: RunCard) => RunCard) =>
      setConversation((now) => ({ ...now, turns: withCard(now.turns, callId, change) })),
    [setConversation],
  );

  const recordOutcome = useEffectEvent((settled: RunCard, now: ProposalOutcome) => {
    const key = `${settled.callId}:${now}`;
    if (recording.current === key) return;
    recording.current = key;
    api.recordProposalOutcome(settled.interactionId, now).then(
      () => update(settled.callId, (was) => ({ ...was, recorded: now })),
      () => {
        recording.current = null;
      },
    );
  });

  useEffect(() => {
    if (card != null && outcome != null && outcome !== card.recorded) recordOutcome(card, outcome);
  }, [card, outcome]);

  const focusLater = (callId: string, key: string | null) =>
    setTimeout(() => {
      const there = key == null ? undefined : accepts.current.get(`${callId}:${key}`);
      moveScreenReaderFocus(there ?? input.current);
    }, FOCUS_AFTER_MS);

  const saveLine = async (callId: string, line: RunLine): Promise<Saved> => {
    try {
      if (line.kind === 'new') {
        const done = await api.addScheduleItem(eventId, addedDetails(line), callId);
        const version = done.schedule.items.find((one) => one.id === done.itemId)?.version ?? 0;

        return savedLine(line, { itemId: done.itemId, version }, null);
      }
      const now = await api.schedule(eventId);
      const item = now.items.find((one) => one.id === line.itemId);
      if (item == null) return refused(line, 'deleted');
      const done = await api.changeScheduleItem(
        eventId,
        line.itemId,
        changedDetails(line, item),
        line.version,
        callId,
      );
      const version = done.schedule.items.find((one) => one.id === line.itemId)?.version ?? 0;

      return savedLine(line, { itemId: line.itemId, version }, detailsOf(item));
    } catch (error) {
      const at = refusedAt(error);

      return at == null ? 'failed' : refused(line, at);
    }
  };

  const stillThere = (items: readonly ScheduleItem[], line: RunLine): boolean =>
    items.some((one) => one.id === line.itemId && one.version === line.savedVersion);

  const undoLine = async (line: RunLine): Promise<RunLine> => {
    const notBack = { ...line, notBack: true };
    if (line.savedVersion == null) return line;
    try {
      if (line.kind === 'new') {
        const now = await api.schedule(eventId);
        if (!stillThere(now.items, line)) return notBack;
        await api.deleteScheduleItem(eventId, line.itemId);

        return undoneLine(line, null);
      }
      if (line.before == null) return notBack;
      const done = await api.changeScheduleItem(
        eventId,
        line.itemId,
        line.before,
        line.savedVersion,
      );

      return undoneLine(
        line,
        done.schedule.items.find((one) => one.id === line.itemId)?.version ?? null,
      );
    } catch {
      return notBack;
    }
  };

  const held = async (work: () => Promise<void>) => {
    if (saving.current) return;
    saving.current = true;
    try {
      await work();
    } finally {
      saving.current = false;
    }
  };

  const refusal = (line: RunLine) =>
    t('runningOrder.refusedSaid', { title: line.title, words: refusedWords(t, line) ?? '' });

  return {
    toast,
    closeToast: () => setToast(null),
    accept: (callId, key) =>
      void held(async () => {
        const line = cardOf(callId)?.lines.find((one) => one.key === key);
        if (line == null || !isOpen(line)) return;
        const done = await saveLine(callId, line);
        if (done === 'failed') {
          update(callId, (now) => ({
            ...now,
            lines: now.lines.map((one) => (one.key === key ? { ...one, notSaved: true } : one)),
          }));
          readOut(t('runningOrder.notSaved'));
          return;
        }
        update(callId, (now) => ({
          ...now,
          lines: now.lines.map((one) => (one.key === key ? done : one)),
        }));
        if (isDone(done))
          setToast({
            callId,
            keys: [key],
            words: t(done.kind === 'new' ? 'runningOrder.addedOne' : 'runningOrder.savedOne', {
              title: done.title,
            }),
          });
        else readOut(refusal(done));
        const lines = (cardOf(callId)?.lines ?? []).map((one) => (one.key === key ? done : one));
        focusLater(callId, nextOpen(lines, key));
      }),
    acceptAll: (callId) =>
      void held(async () => {
        const open = inTimeOrder(cardOf(callId)?.lines.filter(isOpen) ?? []);
        if (open.length === 0) return;
        const done: RunLine[] = [];
        let failed = false;
        for (const line of open) {
          const one = await saveLine(callId, line);
          if (one === 'failed') {
            failed = true;
            done.push({ ...line, notSaved: true });
          } else done.push(one);
        }
        update(callId, (now) => ({
          ...now,
          lines: now.lines.map((one) => done.find((d) => d.key === one.key) ?? one),
        }));
        const saved = done.filter(isDone);
        if (saved.length > 0)
          setToast({
            callId,
            keys: saved.map((one) => one.key),
            words: t('runningOrder.savedAll', { count: saved.length }),
          });
        const said = [
          ...done.filter((one) => !isDone(one) && !one.notSaved).map(refusal),
          ...(failed ? [t('runningOrder.notSaved')] : []),
        ];
        if (said.length > 0) readOut(said.join(' '));
        focusLater(callId, null);
      }),
    discard: (callId, key) => {
      const now = cardOf(callId);
      const line = now?.lines.find((one) => one.key === key);
      if (now == null || line == null) return;
      update(callId, (was) => discardLine(was, key));
      readOut(t('runningOrder.discarded', { title: line.title }));
      focusLater(callId, nextOpen(now.lines, key));
    },
    discardAll: (callId) => {
      const now = cardOf(callId);
      if (now == null) return;
      const next = discardRest(now);
      update(callId, () => next);
      readOut(discardedWords(t, next) ?? '');
      focusLater(callId, null);
    },
    undo: () =>
      void held(async () => {
        if (toast == null) return;
        const { callId, keys } = toast;
        setToast(null);
        const lines = cardOf(callId)?.lines.filter((one) => keys.includes(one.key)) ?? [];
        const done: RunLine[] = [];
        for (const line of lines) done.push(await undoLine(line));
        update(callId, (now) => {
          const back = now.lines.map((one) => done.find((d) => d.key === one.key) ?? one);

          return {
            ...now,
            lines: back,
            discarded: back.some(isDone) ? now.discarded : null,
          };
        });
        const opened = inTimeOrder(done.filter(isOpen));
        const said = [
          ...(opened.length > 0 ? [t('runningOrder.undoneAll', { count: opened.length })] : []),
          ...done
            .filter((one) => one.notBack)
            .map((one) => t('runningOrder.notBack', { title: one.title })),
        ];
        if (said.length > 0) readOut(said.join(' '));
        if (opened.length > 0) focusLater(callId, opened[0]?.key ?? null);
      }),
    acceptRef: (callId, key) => (view) => {
      if (view == null) accepts.current.delete(`${callId}:${key}`);
      else accepts.current.set(`${callId}:${key}`, view);
    },
    inputRef: (view) => {
      input.current = view;
    },
    forget: () => setToast(null),
  };
}
