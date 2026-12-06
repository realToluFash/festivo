import type {
  OrganisationEvent,
  Seating,
  SeatingArrangement,
  TableShape,
} from '@soirely/api-client';
import { ApiError } from '@soirely/api-client';
import { type FloorItem, overlappingIds } from '@soirely/domain';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import { type SaveLine, arranged, snapper } from '../../kit/seatingArrange.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { placeName } from '../../kit/seatingWords.ts';

const STEP_TRIES = 3;
const STEP_RETRY_MS = 800;

export type Placing = { kind: 'table'; shape: TableShape } | null;
export type PanelShows =
  | { kind: 'room' }
  | { kind: 'roomSettings' }
  | { kind: 'sectionAdd' }
  | { kind: 'sectionEdit'; id: string };

export interface Said {
  words: string;
  tone: 'done' | 'amber';
}

/** The iPad's building of the room (sc-5033): one write at a time, each saved or refused and saying why. */
export function useSeatingArrange({
  event,
  seating,
  rows,
  adopt,
  reload,
  tell,
}: {
  event: OrganisationEvent;
  seating: Seating | null;
  rows: readonly ListRow[];
  adopt: (seating: Seating) => void;
  reload: () => void;
  tell: (said: Said | null) => void;
}) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<string | null>(null);
  const [snapOn, setSnapOn] = useState(true);
  const [save, setSave] = useState<SaveLine>('saved');
  const [placing, setPlacing] = useState<Placing>(null);
  const [another, setAnother] = useState(false);
  const [shows, setShows] = useState<PanelShows>({ kind: 'room' });
  const [refusals, setRefusals] = useState<Record<string, string>>({});
  const unsaved = useRef<(() => void) | null>(null);
  const busy = useRef(false);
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

  /** Every write goes through here: saving, a retry on a dropped connection, a 412 or a field's refusal said. */
  const write = useCallback(
    (
      send: () => Promise<Seating>,
      {
        field,
        item = null,
        done,
      }: {
        field?: string | undefined;
        item?: FloorItem | null;
        done?: (seating: Seating) => void;
      } = {},
    ) => {
      const attempt = async (tries: number): Promise<void> => {
        try {
          const now = await send();
          adopt(now);
          setSave('saved');
          unsaved.current = null;
          if (field != null) clearRefusal(field);
          done?.(now);
        } catch (error) {
          if (error instanceof ApiError && error.status === 412) {
            setSave('saved');
            tell({ tone: 'amber', words: changedWords(error, item) });
            reload();
            return;
          }
          if (error instanceof ApiError && error.status < 500) {
            setSave('saved');
            const said = Object.values(error.fieldErrors())[0] ?? t('seating.notSaved');
            if (field != null) refuse(field, said);
            else tell({ tone: 'amber', words: said });
            return;
          }
          if (tries >= STEP_TRIES) {
            unsaved.current = () => {
              setSave('saving');
              void attempt(1);
            };
            setSave('notSaved');
            return;
          }
          setSave('retrying');
          await new Promise((wait) => setTimeout(wait, STEP_RETRY_MS * tries));
          await attempt(tries + 1);
        }
      };

      setSave('saving');
      busy.current = true;
      void attempt(1).finally(() => {
        busy.current = false;
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [adopt, reload, tell, t],
  );

  const step = (item: FloorItem, change: Parameters<typeof arranged>[2], field?: string) => {
    if (plan == null) return;
    const placement: SeatingArrangement | null = arranged(plan, item, change);

    if (placement == null) {
      const words = t('seating.outside', { name: itemName(item) });
      if (field != null) refuse(field, words);
      else tell({ tone: 'amber', words });
      return;
    }
    write(() => api.arrangeSeating(event.id, [placement]), { field, item });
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
    let added: FloorItem | null = null;

    write(
      async () => {
        const { seating: now, id } = await made();
        added = findRow(now, id);
        setChosen(id);
        setShows({ kind: 'room' });
        const placement =
          at == null || added == null || now.plan == null
            ? null
            : arranged(now.plan, added, { xCm: snap(at[0]), yCm: snap(at[1]) });

        return placement == null ? now : api.arrangeSeating(event.id, [placement]);
      },
      {
        done: () => {
          if (added != null && at == null)
            tell({ tone: 'done', words: t('seating.addedNearest', { name: itemName(added) }) });
        },
      },
    );
    if (!another) setPlacing(null);
  };

  return {
    chosen,
    chosenRow,
    choose: (id: string | null) => {
      setChosen(id);
      setRefusals({});
      setShows({ kind: 'room' });
    },
    snap,
    snapOn,
    setSnapOn,
    save,
    tryAgain: () => unsaved.current?.(),
    placing,
    startPlacing: (shape: TableShape) => {
      setChosen(null);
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
    write,
    move: (row: ListRow, at: [number, number]) => {
      setChosen(row.id);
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
