import { TARGET } from './seatingRoom.ts';

export type TapOutcome = 'choose' | 'seat' | 'swap' | 'sheet' | 'none';

/** Building the room is Arrange on the Floor plan with nobody picked, and only for someone who may change it. */
export function building({
  editable,
  arrangeTab,
  floorPlan,
  picking,
}: {
  editable: boolean;
  arrangeTab: boolean;
  floorPlan: boolean;
  picking: boolean;
}): boolean {
  return editable && arrangeTab && floorPlan && !picking;
}

/** What a tap on a table or a chair does: with a guest picked it seats them or offers the swap, and their own chair does nothing (sc-145124); else it opens the place's sheet. */
export function tapOutcome({
  builds,
  picking,
  editable,
  taken,
  own = false,
}: {
  builds: boolean;
  picking: boolean;
  editable: boolean;
  taken: boolean;
  own?: boolean;
}): TapOutcome {
  if (builds) return 'choose';
  if (picking && own) return 'none';
  if (!picking || !editable) return 'sheet';

  return taken ? 'swap' : 'seat';
}

/** What a guest's Seat card opens Seating on: them picked on the List, the tray open only for a guest with no seat. */
export type SeatingOpens = { guestId: string; seated: boolean };

/** How Seating starts from a Seat card: never on a sheet, and nobody picked without seating.manage. */
export function seatingOpening(
  opens: SeatingOpens | null,
  manages: boolean,
): { picked: string | null; sheet: null; trayOpen: boolean } {
  if (opens == null || !manages) return { picked: null, sheet: null, trayOpen: false };

  return { picked: opens.guestId, sheet: null, trayOpen: !opens.seated };
}

export type PanelTab = 'arrange' | 'seat';

/** The tablet panel's tab: Seat while a guest is picked, as from a Seat card's Change or Seat (sc-145124), else the one chosen. */
export function panelTab(chosen: PanelTab, picking: boolean): PanelTab {
  return picking ? 'seat' : chosen;
}

/** A chair's tap target on a Tables card: as wide as TARGET allows without reaching the next chair, never smaller than the chair drawn. */
export function chairTarget(
  chairs: readonly { seat: number; x: number; y: number }[],
  seat: number,
  drawnRadius: number,
): { x: number; y: number; side: number } | null {
  const chair = chairs.find((one) => one.seat === seat);

  if (chair == null) return null;
  const nearest = Math.min(
    ...chairs
      .filter((one) => one !== chair)
      .map((one) => Math.hypot(one.x - chair.x, one.y - chair.y)),
  );

  return {
    x: chair.x,
    y: chair.y,
    side: Math.max(2 * drawnRadius, Math.min(TARGET, nearest)),
  };
}
