import type { RoomAlertRead } from './serviceFloor.ts';
import type { ServicePhase } from './serviceFreshness.ts';
import type { ItemState, PlateStage } from './serviceStages.ts';

/** How it's going (sc-34107), as the API works it out for service.manage: every figure is the API's, never counted on a device. */
export interface HowItsGoingRead {
  phase: ServicePhase;
  course: { id: string; name: string } | null;
  counts: GoingCounts | null;
  sections: GoingSection[];
  kitchen: GoingItem[];
  alerts: RoomAlertRead[];
  earlier: { course: { id: string; name: string }; served: number; due: number; minutes: number }[];
  tables: GoingTable[];
}

export interface GoingCounts {
  due: number;
  served: number;
  onTray: number;
  kitchen: number;
  toServe: number;
  notHere: number;
}

export interface GoingTable {
  key: string;
  kind: 'table' | 'row' | 'block';
  name: string | null;
  seats: string[];
  section: string | null;
}

export interface GoingSection {
  id: string;
  name: string;
  people: number;
  due: number;
  served: number;
  toServe: number;
  behind: boolean;
  leftEach: number | null;
  waiters: GoingWaiter[];
}

export interface GoingWaiter {
  id: string;
  name: string;
  /** The account the roster entry is, which a tray can be given to; null until they have one. */
  user: string | null;
  trays: GoingTray[];
}

export interface GoingTray {
  id: string;
  table: string;
  plates: number;
  stage: PlateStage | null;
  paused: boolean;
  waiter: { id: string; name: string };
  /** Every plate on it as it stands, for the lead's Pause the tray. */
  expected: Record<string, PlateStage>;
}

export interface GoingItem {
  key: string;
  name: string | null;
  station: { id: string; name: string } | null;
  people: string[];
  state: ItemState;
  readyIn: number | null;
  waiting: number;
  /** Minutes since it was marked Preparing, while it is Held up. */
  heldUp: number | null;
}

export type AlertButton = 'goToTable' | 'giveTo' | 'team';

/** The alert's one button; the three Team ones show none until Team lands (sc-36034). */
export function alertButton(alert: RoomAlertRead, teamLanded = false): AlertButton | null {
  switch (alert.kind) {
    case 'paused':
      return 'giveTo';
    case 'nobody':
    case 'heldUp':
    case 'stationNobody':
      return teamLanded ? 'team' : null;
    default:
      return 'goToTable';
  }
}

/** The place an alert's Team opens on (sc-36034): its section or station, and the Pass for an item held up there. */
export function alertTeamPlace(alert: RoomAlertRead, passId: string | null): string | null {
  switch (alert.kind) {
    case 'nobody':
      return alert.section.id;
    case 'stationNobody':
      return alert.station.id;
    case 'heldUp':
      return alert.station?.id ?? passId;
    default:
      return null;
  }
}

export interface GiveCandidate {
  user: string;
  name: string;
  inHand: string | null;
}

/** The other waiters on the paused tray's section who can take it, by name as the section lists them. */
export function giveCandidates(
  read: HowItsGoingRead,
  tray: { table: string; waiter: string },
): GiveCandidate[] {
  const section = read.tables.find((one) => one.key === tray.table)?.section ?? null;
  const waiters = read.sections.find((one) => one.id === section)?.waiters ?? [];

  return waiters.flatMap((one) =>
    one.user == null || one.user === tray.waiter
      ? []
      : [{ user: one.user, name: one.name, inHand: one.trays[0]?.table ?? null }],
  );
}

export function goingSectionOf(read: HowItsGoingRead, table: string): GoingSection | null {
  const id = read.tables.find((one) => one.key === table)?.section ?? null;

  return read.sections.find((one) => one.id === id) ?? null;
}

export type ServiceView = 'going' | 'plan' | 'list' | 'team';

/** With service.manage the page opens on How it's going, then on the view last chosen on this device; without it, as sc-4026 has it. */
export function openingServiceView(
  stored: string | null,
  hasPlan: boolean,
  manage: boolean,
): ServiceView {
  if (manage && (stored == null || stored === 'going')) return 'going';
  if (manage && stored === 'team') return 'team';
  if (!hasPlan) return 'list';

  return stored === 'list' ? 'list' : 'plan';
}
