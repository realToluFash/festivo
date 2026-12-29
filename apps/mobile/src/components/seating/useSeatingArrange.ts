import type {
  OrganisationEvent,
  Seating,
  SeatingArrangement,
  TableShape,
} from '@soirely/api-client';
import { FLOOR_STEPS, type FloorItem, overlappingIds } from '@soirely/domain';
import { createContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import {
  type ArrangeChoice,
  type SaveLine,
  arranged,
  chairChosen,
  floorItemName,
  itemChosen,
  refusedStepWords,
  snapper,
  tappedAt,
} from '../../kit/seatingArrange.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { sectionNameRefused } from '../../kit/seatingSectionName.ts';
import { type WriterHooks, newestOf, seatingWriter } from '../../kit/seatingWrites.ts';
import { placeName } from '../../kit/seatingWords.ts';

export type Placing = { kind: 'table'; shape: TableShape } | null;
export type PanelShows =
  | { kind: 'room' }
  | { kind: 'roomSettings' }
  | { kind: 'sectionAdd' }
  | { kind: 'sectionEdit'; id: string };

/** Edit section's Name: what was typed, null until something is, and the last name sent or refused, which leaving does not try again. */
interface SectionName {
  typed: string | null;
  tried: string | null;
}

/** A section's last rename without an answer yet; its name is null once the retries ran out, when any name typed is sent. */
interface SentName {
  name: string | null;
}

/** The panel's fields with words typed and not yet applied. */
function typedDrafts() {
  let held = 0;

  return {
    any: () => held > 0,
    hold: () => {
      held += 1;
      return () => {
        held -= 1;
      };
    },
  };
}

export const TypedDraftsContext = createContext<ReturnType<typeof typedDrafts> | null>(null);

const UNTYPED: SectionName = { typed: null, tried: null };
const ADDED_SECTION = 'section';

export const sectionField = (id: string | null) =>
  id == null ? ADDED_SECTION : `${ADDED_SECTION}.${id}`;

function formField(shows: PanelShows): string | null {
  if (shows.kind === 'sectionAdd') return sectionField(null);
  return shows.kind === 'sectionEdit' ? sectionField(shows.id) : null;
}

export interface Said {
  words: string;
  tone: 'done' | 'amber' | 'tint';
  mark?: 'tick';
}

/** The iPad's building of the room (sc-5033): one write at a time, in order, each saved or refused and saying why. */
export function useSeatingArrange({
  event,
  seating,
  rows,
  editable,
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
  editable: boolean;
  /** Placing stops (sc-5034). A drag that ends offline is still sent, so it is saved or said not to be (sc-215610). */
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
  const showing = useRef(shows);
  const [sectionName, setSectionName] = useState(UNTYPED);
  const triedName = useRef(sectionName.tried);
  const sentNames = useRef(new Map<string, SentName>());
  const [backToSection, setBackToSection] = useState<string | null>(null);
  const [refusals, setRefusals] = useState<Record<string, { words: string }>>({});
  const system = seating?.measurementSystem ?? 'metric';
  const plan = seating?.plan ?? null;
  const snap = useMemo(() => snapper(system, snapOn), [system, snapOn]);
  const overlaps = useMemo(() => (plan == null ? [] : [...overlappingIds(plan)]), [plan]);
  const chosenRow = rows.find((row) => row.id === chosen) ?? null;

  const refuse = (field: string, words: string) =>
    setRefusals((was) => ({ ...was, [field]: { words } }));
  const clearRefusal = (field: string) =>
    setRefusals((was) => {
      const { [field]: _gone, ...rest } = was;
      return rest;
    });

  const show = (next: PanelShows) => {
    const left = formField(showing.current);
    if (left != null) clearRefusal(left);
    showing.current = next;
    setShows(next);
    setSectionName(UNTYPED);
    setBackToSection(null);
  };
  const openField = formField(shows);
  useLayoutEffect(() => {
    triedName.current = sectionName.tried;
  }, [sectionName]);

  /** What a write may still do to the panel once answered: a form opened since the tap stays open, with what was typed in it (sc-209767). */
  const whenAnswered = () => {
    const from = showing.current;

    return {
      /** False where a form is open that the choice would close. */
      choose: (id: string | null): boolean => {
        const now = showing.current;
        if (now.kind === 'sectionEdit' || (now.kind !== 'room' && now !== from)) return false;
        setChoice(itemChosen(id));
        setRefusals({});
        show({ kind: 'room' });
        return true;
      },
      closeForm: () => {
        const now = showing.current;
        const sameSection =
          from.kind === 'sectionEdit' && now.kind === 'sectionEdit' && now.id === from.id;
        if (now === from || sameSection) show({ kind: 'room' });
      },
    };
  };

  const [writer] = useState(() => seatingWriter(quiet));
  const [drafts] = useState(typedDrafts);
  useEffect(
    () =>
      writer.listen({
        adopt,
        started: onSaving,
        saveLine: setSave,
        changed: (error, item) => {
          setSectionName((now) => ({ ...now, tried: null }));
          tell({ tone: 'amber', words: refusedStepWords(t, error.problem.changedBy, item) });
          reload();
        },
        refused: (error, field) => {
          const said = Object.values(error.fieldErrors())[0] ?? t('seating.notSaved');
          const formClosed = field?.startsWith(ADDED_SECTION) === true && field !== openField;
          if (field != null && !formClosed) refuse(field, said);
          else tell({ tone: 'amber', words: said });
        },
        accepted: (field) => {
          if (field != null && !field.startsWith(`${ADDED_SECTION}.`)) clearRefusal(field);
        },
      }),

    [writer, adopt, reload, tell, onSaving, openField, t],
  );
  useEffect(() => writer.seen(seating), [writer, seating]);

  /** Saves the name typed in Edit section. False where it is refused, once: the same name is let go the next time (sc-209767). */
  const applySectionName = (): boolean => {
    if (shows.kind !== 'sectionEdit' || sectionName.typed == null || !editable) return true;
    const section = plan?.sections.find((one) => one.id === shows.id);
    const name = sectionName.typed.trim();
    if (plan == null || section == null || name === sectionName.tried) return true;
    const unanswered = sentNames.current.get(section.id);
    if (name === (unanswered == null ? section.name : unanswered.name)) return true;
    setSectionName((now) => ({ ...now, tried: name }));
    const field = sectionField(section.id);
    const refused = sectionNameRefused(t, plan.sections, section.id, name);
    if (refused != null) {
      refuse(field, refused);
      return false;
    }
    const sent: SentName = { name };
    sentNames.current.set(section.id, sent);
    const answered = () => {
      if (sentNames.current.get(section.id) === sent) sentNames.current.delete(section.id);
    };
    const write = writer.write(
      (latest, change) =>
        api.changeSeatingSection(
          event.id,
          section.id,
          change,
          latest?.plan?.sections.find((one) => one.id === section.id)?.version ?? section.version,
        ),
      {
        field,
        sets: { id: section.id, change: { name } },
        done: () => {
          answered();
          if (triedName.current === name) clearRefusal(field);
        },
        refused: answered,
      },
    );
    void write.then(() => {
      sent.name = null;
    });
    return true;
  };
  /** A tap on the plan never takes the focus out of Name, so every way out of Edit section asks first. */
  const leaveSection = (): boolean => {
    if (shows.kind !== 'sectionEdit') return true;
    if (!applySectionName()) return false;
    show({ kind: 'room' });
    return true;
  };

  /** While the fields are off and the room is not (sc-215610), a form holding words not sent stays open under a touch on the plan. */
  const keepsForm = (): boolean => {
    if (editable) return false;
    const typed = shows.kind === 'sectionEdit' ? sectionName.typed?.trim() : undefined;
    return drafts.any() || (typed != null && typed !== sectionName.tried);
  };

  const step = (
    item: FloorItem,
    change: Parameters<typeof arranged>[2],
    field?: string,
  ): Promise<void> | null => {
    if (plan == null) return null;
    const placement: SeatingArrangement | null = arranged(plan, item, change);
    const words = t('seating.outside', { name: floorItemName(t, item) });

    if (placement == null) {
      if (field != null) refuse(field, words);
      else tell({ tone: 'amber', words });
      return null;
    }
    return writer.write(
      (latest, unsent) => {
        const newest = newestOf(latest, item);
        const now = latest?.plan == null ? placement : arranged(latest.plan, newest, unsent);
        if (now == null) return null;

        return api.arrangeSeating(event.id, [{ ...now, version: newest.one.version }]);
      },
      {
        field,
        item,
        sets: { id: item.one.id, change },
        unfit: () => tell({ tone: 'amber', words }),
      },
    );
  };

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
      const put = at == null || plan == null ? undefined : tappedAt(plan, kind.shape, at, snap);
      const one = await api.addSeatingTable(event.id, kind.shape, put);
      return { seating: one.seating, id: one.tableId };
    };

    const answered = whenAnswered();
    void writer.add(made, (now, id) => {
      const added = findRow(now, id);
      if (answered.choose(id)) onAdded();
      if (added != null && at == null)
        tell({ tone: 'done', words: t('seating.addedNearest', { name: floorItemName(t, added) }) });
    });
    if (!another) setPlacing(null);
  };

  return {
    chosen,
    chosenRow,
    drafts,
    keepsForm,
    /** False where Edit section keeps its form open on a refused name. */
    choose: (id: string | null): boolean => {
      if (!leaveSection()) return false;
      setChoice(itemChosen(id));
      setRefusals({});
      show({ kind: 'room' });
      return true;
    },
    chair,
    chooseChair: (id: string, seat: number) => {
      if (!leaveSection()) return;
      setChoice(chairChosen(choice, id, seat));
      setRefusals({});
      show({ kind: 'room' });
    },
    grid: snapOn ? FLOOR_STEPS[system].grid : null,
    snapOn,
    setSnapOn,
    save,
    tryAgain: writer.tryAgain,
    placing,
    startPlacing: (shape: TableShape): boolean => {
      if (!leaveSection()) return false;
      setChoice(itemChosen(null));
      setPlacing({ kind: 'table', shape });
      return true;
    },
    stopPlacing: () => setPlacing(null),
    another,
    setAnother,
    placeAt: (at: [number, number]) => {
      if (placing != null && (another || leaveSection())) add({ shape: placing.shape }, at);
    },
    placeCentre: () => {
      if (placing != null && leaveSection()) add({ shape: placing.shape }, null);
    },
    addRow: () => {
      if (leaveSection()) add('row', null);
    },
    addSeat: () => {
      if (leaveSection()) add('seat', null);
    },
    shows,
    setShows: show,
    whenAnswered,
    sectionName: sectionName.typed,
    typeSectionName: (typed: string) => {
      setSectionName({ typed, tried: null });
      if (openField != null) clearRefusal(openField);
    },
    applySectionName,
    closeSection: () => {
      if (shows.kind !== 'sectionEdit' || !leaveSection()) return;
      setBackToSection(shows.id);
    },
    backToSection,
    refusals,
    refuse,
    clearRefusal,
    overlaps,
    write: writer.write,
    move: (row: ListRow, at: [number, number]) => {
      if (!keepsForm() && leaveSection())
        setChoice((now) => (now.chosen === row.id ? now : itemChosen(row.id)));
      return step(row.item, { xCm: at[0], yCm: at[1] });
    },
    resize: (row: ListRow, size: { widthCm: number; lengthCm: number }) => step(row.item, size),
    turn: (row: ListRow, rotation: number) => step(row.item, { rotation }),
    gone: () => tell({ tone: 'amber', words: t('seating.notSaved') }),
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
  started: () => undefined,
  saveLine: () => undefined,
  changed: () => undefined,
  refused: () => undefined,
  accepted: () => undefined,
};
