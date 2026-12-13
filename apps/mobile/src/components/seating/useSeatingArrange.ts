import type {
  ApiError,
  OrganisationEvent,
  Seating,
  SeatingArrangement,
  TableShape,
} from '@soirely/api-client';
import { type FloorItem, overlappingIds } from '@soirely/domain';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import {
  type ArrangeChoice,
  type SaveLine,
  arranged,
  chairChosen,
  itemChosen,
  savingListener,
  snapper,
} from '../../kit/seatingArrange.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { type WriterHooks, newestOf, seatingWriter } from '../../kit/seatingWrites.ts';
import { placeName } from '../../kit/seatingWords.ts';

export type Placing = { kind: 'table'; shape: TableShape } | null;
export type PanelShows =
  | { kind: 'room' }
  | { kind: 'roomSettings' }
  | { kind: 'sectionAdd' }
  | { kind: 'sectionEdit'; id: string };

export interface Said {
  words: string;
  tone: 'done' | 'amber';
  mark?: 'tick';
}

/** The iPad's building of the room (sc-5033): one write at a time, in order, each saved or refused and saying why. */
export function useSeatingArrange({
  event,
  seating,
  rows,
  offline,
  adopt,
  reload,
  tell,
  onSaving,
  onAdded,
}: {
  event: OrganisationEvent;
  seating: Seating | null;
  rows: readonly ListRow[];
  /** Placing stops, and a drag the drop interrupted sends nothing when it ends (sc-5034). */
  offline: boolean;
  adopt: (seating: Seating) => void;
  reload: () => void;
  tell: (said: Said | null) => void;
  onSaving: () => void;
  /** An item added is chosen, and the tablet's panel moves to Arrange to show it (Decided, 12 Dec 2026). */
  onAdded: () => void;
}) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<ArrangeChoice>(itemChosen(null));
  const { chosen, chair } = choice;
  const [snapOn, setSnapOn] = useState(true);
  const [save, setSave] = useState<SaveLine>('saved');
  const [placing, setPlacing] = useState<Placing>(null);
  if (offline && placing != null) setPlacing(null);
  const [another, setAnother] = useState(false);
  const [shows, setShows] = useState<PanelShows>({ kind: 'room' });
  const [refusals, setRefusals] = useState<Record<string, string>>({});
  const system = seating?.measurementSystem ?? 'metric';
  const plan = seating?.plan ?? null;
  const snap = useMemo(() => snapper(system, snapOn), [system, snapOn]);
  const overlaps = useMemo(() => (plan == null ? [] : [...overlappingIds(plan)]), [plan]);
  const chosenRow = rows.find((row) => row.id === chosen) ?? null;

  const refuse = (field: string, words: string) =>
    setRefusals((was) => ({ ...was, [field]: words }));
  const clearRefusal = (field: string) =>
    setRefusals((was) => {
      const { [field]: _gone, ...rest } = was;
      return rest;
    });

  const changedWords = (error: ApiError, item: FloorItem | null) => {
    const name = error.problem.changedBy;
    if (name == null) return t('seating.notSaved');
    if (item?.kind === 'row') return t('seating.changedRow', { name });
    if (item?.kind === 'seat') return t('seating.changedSeat', { name });
    return t('seating.changedTable', { name });
  };

  const [writer] = useState(() => seatingWriter(quiet));
  useEffect(
    () =>
      writer.listen({
        adopt,
        saveLine: savingListener(setSave, onSaving),
        changed: (error, item) => {
          tell({ tone: 'amber', words: changedWords(error, item) });
          reload();
        },
        refused: (error, field) => {
          const said = Object.values(error.fieldErrors())[0] ?? t('seating.notSaved');
          if (field != null) refuse(field, said);
          else tell({ tone: 'amber', words: said });
        },
        accepted: (field) => {
          if (field != null) clearRefusal(field);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [writer, adopt, reload, tell, onSaving, t],
  );
  useEffect(() => writer.seen(seating), [writer, seating]);

  const step = (item: FloorItem, change: Parameters<typeof arranged>[2], field?: string) => {
    if (plan == null || offline) return;
    const placement: SeatingArrangement | null = arranged(plan, item, change);

    if (placement == null) {
      const words = t('seating.outside', { name: itemName(item) });
      if (field != null) refuse(field, words);
      else tell({ tone: 'amber', words });
      return;
    }
    void writer.write(
      (latest) => {
        const newest = newestOf(latest, item);
        const now = latest?.plan == null ? null : arranged(latest.plan, newest, change);

        return api.arrangeSeating(event.id, [
          { ...(now ?? placement), version: newest.one.version },
        ]);
      },
      { field, item },
    );
  };

  const itemName = (item: FloorItem) =>
    item.kind === 'row' ? t('seating.rowName', { label: item.one.label }) : item.one.name;

  const add = (kind: 'row' | 'seat' | { shape: TableShape }, at: [number, number] | null) => {
    const made = async (): Promise<{ seating: Seating; id: string }> => {
      if (kind === 'row') {
        const one = await api.addSeatingRow(event.id);
        return { seating: one.seating, id: one.rowId };
      }
      if (kind === 'seat') {
        const one = await api.addSingleSeat(event.id);
        return { seating: one.seating, id: one.seatId };
      }
      const one = await api.addSeatingTable(event.id, kind.shape);
      return { seating: one.seating, id: one.tableId };
    };

    void writer.add(made, (now, id) => {
      const added = findRow(now, id);
      setChoice(itemChosen(id));
      setShows({ kind: 'room' });
      onAdded();
      if (added == null) return null;
      if (at == null || now.plan == null) {
        tell({ tone: 'done', words: t('seating.addedNearest', { name: itemName(added) }) });
        return null;
      }
      const placement = arranged(now.plan, added, { xCm: snap(at[0]), yCm: snap(at[1]) });
      if (placement == null) return null;

      return (latest) =>
        api.arrangeSeating(event.id, [
          { ...placement, version: newestOf(latest, added).one.version },
        ]);
    });
    if (!another) setPlacing(null);
  };

  return {
    chosen,
    chosenRow,
    choose: (id: string | null) => {
      setChoice(itemChosen(id));
      setRefusals({});
      setShows({ kind: 'room' });
    },
    chair,
    chooseChair: (id: string, seat: number) => {
      setChoice(chairChosen(choice, id, seat));
      setRefusals({});
      setShows({ kind: 'room' });
    },
    snap,
    snapOn,
    setSnapOn,
    save,
    tryAgain: writer.tryAgain,
    placing,
    startPlacing: (shape: TableShape) => {
      setChoice(itemChosen(null));
      setPlacing({ kind: 'table', shape });
    },
    stopPlacing: () => setPlacing(null),
    another,
    setAnother,
    placeAt: (at: [number, number]) => {
      if (placing != null) add({ shape: placing.shape }, at);
    },
    placeCentre: () => {
      if (placing != null) add({ shape: placing.shape }, null);
    },
    addRow: () => add('row', null),
    addSeat: () => add('seat', null),
    shows,
    setShows,
    refusals,
    refuse,
    clearRefusal,
    overlaps,
    write: writer.write,
    move: (row: ListRow, at: [number, number]) => {
      setChoice((now) => (now.chosen === row.id ? now : itemChosen(row.id)));
      step(row.item, { xCm: at[0], yCm: at[1] });
    },
    resize: (row: ListRow, size: { widthCm: number; lengthCm: number }) => step(row.item, size),
    turn: (row: ListRow, rotation: number) => step(row.item, { rotation }),
    step,
    name: (row: ListRow) => placeName(t, row),
  };
}

function findRow(seating: Seating, id: string): FloorItem | null {
  const plan = seating.plan;
  if (plan == null) return null;
  const table = plan.tables.find((one) => one.id === id);
  if (table != null) return { kind: 'table', one: table };
  const row = plan.rows.find((one) => one.id === id);
  if (row != null) return { kind: 'row', one: row };
  const seat = plan.singleSeats.find((one) => one.id === id);

  return seat == null ? null : { kind: 'seat', one: seat };
}

export type SeatingArrange = ReturnType<typeof useSeatingArrange>;

const quiet: WriterHooks = {
  adopt: () => undefined,
  saveLine: () => undefined,
  changed: () => undefined,
  refused: () => undefined,
  accepted: () => undefined,
};
