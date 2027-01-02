import type { AskCount, RoomAlertRead, ServiceFlags } from './serviceFloor.ts';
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
  /** Guests waiting for a choice on an item run out (sc-59384). */
  choice: number;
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
  waiter: { id: string; name: string } | null;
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
  /** An earlier course's item run out, listed after its station's items of this course (sc-59384); null for this course's. */
  course: { id: string; name: string } | null;
  runOut: { at: string; by: { id: string; name: string } | null } | null;
}

/** The choice panel for an item run out (sc-59384). */
export interface RunOutPanelRead {
  item: {
    key: string;
    name: string | null;
    course: { id: string; name: string };
    station: { id: string; name: string } | null;
  };
  runOut: { at: string; by: { id: string; name: string } | null };
  /** `ask` is Ask each guest standing (sc-59426), and then `with` is null. */
  standing: {
    with: string | null;
    ask: boolean;
    at: string;
    by: { id: string; name: string } | null;
  } | null;
  /** The course's other items not run out, in the menu's order, each with the guests a bulk choice would change now, never an asked guest. */
  choices: { key: string; name: string | null; covers: number }[];
  without: { covers: number };
  /** The guests waiting who aren't asked yet, flagged guests too (sc-59426). */
  ask: { covers: number };
  asking: AskCount | null;
  /** Flagged guests first, then by table and seat. */
  waiting: (RunOutGuest & { askedAt: string | null })[];
  changed: (RunOutGuest & {
    with: string | null;
    withName: string | null;
    bulk: boolean;
    /** The guest's own answer at their table (sc-59426). */
    byGuest: boolean;
    at: string;
    by: { id: string; name: string } | null;
    /** While every plate the choice changed is still at To serve. */
    canChoose: boolean;
  })[];
}

export interface RunOutGuest {
  guestId: string;
  name: string;
  table: { key: string; name: string | null } | null;
  seat: string | null;
  flags: ServiceFlags;
  has: string[];
  refused: Record<string, { why: 'allergen'; flag: string } | { why: 'notStated' }>;
  /** Whether Serve without would empty their order, so it is theirs alone to choose. */
  emptied?: boolean;
}

export type AlertButton = 'goToTable' | 'giveTo' | 'team' | 'choose';

/** The alert's one button; the three Team ones show none until Team lands (sc-36034). */
export function alertButton(alert: RoomAlertRead, teamLanded = false): AlertButton | null {
  switch (alert.kind) {
    case 'paused':
      return 'giveTo';
    case 'runOut':
      return 'choose';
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
  tray: { table: string; waiter: string | null },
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

/** Whether the Sections card counts a section: not while nobody is due there on the current course (sc-223966). */
export function countsSection(section: Pick<GoingSection, 'due'>): boolean {
  return section.due > 0;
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
