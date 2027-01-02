import {
  type AssistantTools,
  type RoomAdded,
  type SeatingPlan,
  ApiError,
  FLOOR_PLAN_CONTEXT,
} from '@soirely/api-client';
import {
  type FloorCard,
  acceptedFloorRows,
  broughtBackFloorRow,
  discardedFloorRows,
  openFloorRows,
  settledFloorOutcome,
  undoneFloorRows,
} from '@soirely/domain';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { useHandOver } from '../../../layers.ts';
import { sharedNow } from './assistantShared.ts';
import {
  type FileRefusal,
  type PickedFile,
  FLOOR_FILE_TYPES,
  putFile,
  readFloorFile,
  refusalOfFile,
} from './floorPlanFile.ts';
import { addedWords, partName } from './floorPlanWords.ts';

export type FloorStep =
  | { at: 'idle' }
  /** The chip was pressed under a conversation: the card is open with nothing chosen. */
  | { at: 'open' }
  | { at: 'chosen'; picked: PickedFile }
  | { at: 'uploading'; picked: PickedFile; part: number }
  | { at: 'failed'; picked: PickedFile }
  | { at: 'refused'; picked: PickedFile; why: FileRefusal }
  /** The server would not read the file, in its own words. */
  | { at: 'notRead'; picked: PickedFile; words: string }
  | { at: 'outOfCredits'; picked: PickedFile }
  | { at: 'asked'; picked: PickedFile };

export interface FloorCardActs {
  onAccept: (key: string | null) => void;
  onDiscard: (key: string | null) => void;
  onBringBack: ((key: string) => void) | null;
}

const inPanel = (selector: string) => document.querySelector<HTMLElement>(`.ap ${selector}`);

export const questionField = () => inPanel('.ap-input');

export const cardStart = () => inPanel('.fp-card .ap-pill') ?? questionField();

/** The first open item's Accept from this one on, itself included as a refused item stays open, round to the first, or the question field once none is left. */
function openAccept(key: string | null): HTMLElement | null {
  const rows = [...document.querySelectorAll<HTMLElement>('.ap .fp-row')];
  const from = Math.max(
    0,
    rows.findIndex((row) => row.dataset.row === key),
  );

  return (
    [...rows.slice(from), ...rows.slice(0, from)]
      .map((row) => row.querySelector<HTMLElement>('[data-accept]'))
      .find((accept) => accept != null) ?? questionField()
  );
}

/** A floor plan's way through the panel (sc-3996): the file chosen, its upload, and what is decided about the room it proposes. */
export function useFloorPlan({
  eventId,
  here,
  plan,
  card,
  again,
  onCard,
  onSpoken,
  onAsk,
}: {
  eventId: string;
  here: boolean;
  plan: SeatingPlan | null;
  card: FloorCard | null;
  again: number;
  onCard: (callId: string, change: (now: FloorCard) => FloorCard) => void;
  onSpoken: (words: string) => void;
  /** Asks about the uploaded file; false when another question is being answered. */
  onAsk: (picked: PickedFile, uploadId: string) => boolean;
}) {
  const { t } = useTranslation();
  const handOver = useHandOver();
  const [step, setStep] = useState<FloorStep>({ at: 'idle' });
  const [tools, setTools] = useState<AssistantTools | null>(null);
  const [offered, setOffered] = useState<{ callId: string } | null>(null);
  const uploads = useRef(new WeakMap<File, string>());
  const uploading = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const recording = useRef<string | null>(null);
  const sized = here && plan != null;
  const outcome = card == null || offered != null ? null : settledFloorOutcome(card);

  useEffect(() => () => uploading.current?.abort(), []);

  useEffect(() => {
    if (!sized) return;
    let current = true;
    api.assistantTools(eventId, FLOOR_PLAN_CONTEXT).then(
      (now) => {
        if (current) setTools(now);
      },
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId, sized, again]);

  const record = useEffectEvent((settled: FloorCard, now: NonNullable<typeof outcome>) => {
    const key = `${settled.callId}:${now}`;
    if (recording.current === key) return;
    recording.current = key;
    api.recordProposalOutcome(settled.interactionId, now).then(
      () => onCard(settled.callId, (was) => ({ ...was, recorded: now })),
      () => {
        recording.current = null;
      },
    );
  });

  useEffect(() => {
    if (card != null && outcome != null && outcome !== card.recorded) record(card, outcome);
  }, [card, outcome]);

  /** Drawn before focus is looked for: after an answer React draws late, and the control about to go would take it. */
  const drawThenHand = (change: () => void, to: () => HTMLElement | null) => {
    flushSync(change);
    handOver(to, { committed: true });
  };

  const press = (next: FloorStep) => drawThenHand(() => setStep(next), cardStart);

  const choose = (file: File) => {
    void readFloorFile(file).then((picked) => {
      const why = refusalOfFile(picked);

      press(why == null ? { at: 'chosen', picked } : { at: 'refused', picked, why });
    });
  };

  /** What the server's refusal of a file shows; one for want of a draft is shown with the balance as it stands now. */
  const refusedStep = async (error: unknown, picked: PickedFile): Promise<FloorStep | null> => {
    if (!(error instanceof ApiError)) return null;
    if (error.is('drafting_off')) {
      await api.assistantTools(eventId, FLOOR_PLAN_CONTEXT).then(setTools, () => undefined);

      return { at: 'outOfCredits', picked };
    }
    const words = error.problem.violations?.[0]?.message;
    if (error.status !== 422 || words == null) return null;
    uploads.current.delete(picked.file);

    return { at: 'notRead', picked, words };
  };

  const ask = (picked: PickedFile, uploadId: string) =>
    setStep(onAsk(picked, uploadId) ? { at: 'asked', picked } : { at: 'chosen', picked });

  const send = (picked: PickedFile) => {
    const { file, kind } = picked;
    const before = uploads.current.get(file);
    if (kind == null) return;
    if (before != null) return ask(picked, before);
    const started = new AbortController();
    uploading.current = started;
    press({ at: 'uploading', picked, part: 0 });
    const signed = { contentType: FLOOR_FILE_TYPES[kind], size: file.size, filename: file.name };
    api
      .signFloorPlanUpload(eventId, signed)
      .then(async (upload) => {
        await putFile(
          upload,
          file,
          (part) => {
            if (!started.signal.aborted) setStep({ at: 'uploading', picked, part });
          },
          started.signal,
        );

        return upload.id;
      })
      .then(
        (uploadId) => {
          if (started.signal.aborted) return;
          uploads.current.set(file, uploadId);
          ask(picked, uploadId);
        },
        async (error: unknown) => {
          if (started.signal.aborted) return;
          const refused = await refusedStep(error, picked);
          if (started.signal.aborted) return;
          const held = document.activeElement?.closest('.fp-card') != null;

          const next = refused ?? { at: 'failed' as const, picked };

          if (held) press(next);
          else setStep(next);
        },
      );
  };

  const cancel = () => {
    uploading.current?.abort();
    if (step.at === 'uploading') press({ at: 'chosen', picked: step.picked });
  };

  const reset = () => {
    uploading.current?.abort();
    setStep({ at: 'idle' });
  };

  const refuse = (words: string) => {
    const bridge = sharedNow(eventId).bridge;

    if (bridge == null) onSpoken(words);
    else bridge.refuse(words);
  };

  const undo = async (callId: string, keys: readonly string[], items: readonly RoomAdded[]) => {
    try {
      const seating = await api.undoProposedRoom(eventId, items);
      const bridge = sharedNow(eventId).bridge;

      bridge?.take(seating);
      onCard(callId, (now) => undoneFloorRows(now, keys));
      bridge?.undone();
    } catch (error) {
      refuse(
        t(
          error instanceof ApiError && error.is('seating_undo_stale')
            ? 'seating.undoRefused'
            : 'seating.notSaved',
        ),
      );
    }
    setOffered(null);
  };

  const accept = (shown: FloorCard, key: string | null) => {
    const open = openFloorRows(shown).filter((row) => key == null || row.part.key === key);
    if (busy.current || open.length === 0) return;
    busy.current = true;
    api
      .acceptProposedRoom(
        eventId,
        shown.callId,
        open.map((row) => row.part),
      )
      .then(
        (done) => {
          const bridge = sharedNow(eventId).bridge;
          const added = open.filter((row) => done.added.some((one) => one.key === row.part.key));
          const refusals = done.refused.flatMap((one) => {
            const row = open.find((each) => each.part.key === one.key);

            return row == null
              ? []
              : [t('floorAssist.refusedSaid', { name: partName(t, row.part), why: one.reason })];
          });

          drawThenHand(
            () => {
              bridge?.take(done.seating);
              onCard(shown.callId, (now) => acceptedFloorRows(now, done));
              if (added.length > 0 && bridge != null) {
                const offer = { callId: shown.callId };

                setOffered(offer);
                bridge.added(
                  addedWords(t, added),
                  () =>
                    undo(
                      shown.callId,
                      added.map((row) => row.part.key),
                      done.added,
                    ),
                  () => setOffered((now) => (now === offer ? null : now)),
                );
              }
              onSpoken(refusals.join(' '));
            },
            () => openAccept(key),
          );
        },
        () => refuse(t('seating.notSaved')),
      )
      .finally(() => {
        busy.current = false;
      });
  };

  const discard = (shown: FloorCard, key: string | null) => {
    const row = shown.rows.find((one) => one.part.key === key);

    onCard(shown.callId, (now) => discardedFloorRows(now, key));
    onSpoken(
      row == null
        ? t('floorAssist.discardedAll')
        : t('floorAssist.discardedOne', { name: partName(t, row.part) }),
    );
    handOver(key == null ? questionField : () => openAccept(key));
  };

  return {
    step,
    setStep,
    drafting: tools?.drafting ?? null,
    /** One proposal at a time: Undo proposes its items again, so it holds the action back too. */
    free: sized && offered == null && openFloorRows(card).length === 0,
    undoOffered: offered != null,
    choose,
    send,
    cancel,
    press,
    reset,
    refusedStep,
    actsOn: (shown: FloorCard): FloorCardActs => ({
      onAccept: (key) => accept(shown, key),
      onDiscard: (key) => discard(shown, key),
      onBringBack:
        shown.callId === card?.callId && step.at === 'idle'
          ? (key) => {
              onCard(shown.callId, (now) => broughtBackFloorRow(now, key));
              handOver(() => openAccept(key));
            }
          : null,
    }),
  };
}

export type FloorPlanFlow = ReturnType<typeof useFloorPlan>;

/** Start again with an item undecided asks first; this records what is left as discarded before the conversation goes. */
export function recordCleared(card: FloorCard): void {
  const outcome = settledFloorOutcome(discardedFloorRows(card, null));

  if (outcome != null && outcome !== card.recorded)
    void api.recordProposalOutcome(card.interactionId, outcome).catch(() => undefined);
}
