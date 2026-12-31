import { createContext, useContext } from 'react';

import type { Item, Plan } from './seating.ts';
import type { Asking, PanelMode, Ui } from './seatingSeed.ts';
import type { Tell } from '../components/SettingsParts.tsx';

/** What the panel, the views and Print can do to the plan; Seating.tsx keeps the one copy of it. */
export interface SeatingApi {
  ui: Ui;
  /** sc-221637: disconnected on the day, so nobody can be seated until the plan is back. */
  held: boolean;
  set: (change: (ui: Ui) => Ui) => void;
  /** A change to the plan, saved as it is made (sc-5028): the save line says Saving… then Saved. Returns the refusal, if any. */
  commit: (
    id: string | null,
    change: (plan: Plan) => Plan,
    after?: Partial<Ui>,
    /** sc-5029: the change is one step in the room's history, from `was` when a drag or resize already moved it; false when it is not a step. */
    step?: { was?: readonly Item[] } | false,
  ) => void;
  edit: (id: string, change: Partial<Item>, after?: Partial<Ui>) => void;
  choose: (ids: string[]) => void;
  open: (mode: PanelMode | null) => void;
  ask: (asking: Asking) => void;
  pick: (party: string | null) => void;
  /** Cancel on a pick: drops it as Esc does, with focus on the guest it named (sc-112706). */
  cancelPick: () => void;
  /** Picks a guest who already has a seat, to move them and only them (sc-4013); picking them again drops it. */
  pickSeated: (table: string, chair: number) => void;
  seatAt: (table: string, chair?: number) => void;
  seatJust: (party: string, table: string) => void;
  swap: (table: string, chair: number, party: string) => void;
  /** Frees one Taken chair and no other: their companions keep theirs (sc-108939). */
  unseatOne: (table: string, chair: number) => void;
  unseatAll: (table: string) => void;
  moveAll: (from: string, to: string) => void;
  duplicate: (id: string) => void;
  markChair: (id: string, index: number) => void;
  focusField: (key: string) => void;
  /** A field just refused on leaving it: a tap away on the room keeps the item chosen once (sc-5033). */
  hold: (fieldKey: string) => void;
  tell: Tell;
  /** sc-5029: Undo, Redo, and the answers to the restore question. */
  undo: () => void;
  redo: () => void;
  restore: () => void;
  discard: () => void;
}

export const SeatingContext = createContext<SeatingApi | null>(null);

export function useSeating(): SeatingApi {
  const api = useContext(SeatingContext);

  if (api == null) throw new Error('Seating’s parts sit inside its page');
  return api;
}
