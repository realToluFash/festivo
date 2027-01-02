import type { QueueMove, RoomAlertRead, RoomSortKey } from '@soirely/domain';

import type { FireAsk } from './leadActs.ts';
import type { Course } from './leadEvening.ts';
import type { Bulk, View } from './leadNow.ts';

/** What can be pressed on the floor lead's service. */
export interface LeadActs {
  back: () => void;
  retry: () => void;
  tab: (name: string) => void;
  start: () => void;
  openFire: () => void;
  changeFire: (change: Partial<FireAsk>) => void;
  tick: (table: string) => void;
  fire: () => void;
  ask: (step: 'next' | 'end') => void;
  confirm: () => void;
  checkAgain: () => void;
  fireNow: () => void;
  notYet: () => void;
  notNow: () => void;
  thresholds: () => void;
  threshold: (course: Course, by: 1 | -1) => void;
  view: (view: View) => void;
  sort: (key: RoomSortKey) => void;
  section: (id: string) => void;
  alert: (alert: RoomAlertRead) => void;
  pause: (tray: string) => void;
  give: (to: string) => void;
  move: (section: string, table: string, to: QueueMove) => void;
  build: (section: string) => void;
  pick: (table: string) => void;
  leaveBuild: () => void;
  save: () => void;
  openRunOut: () => void;
  askAll: (choice: Bulk) => void;
  chooseAll: () => void;
  openGuest: (guest: string) => void;
  choose: (dish: string | null) => void;
  askOne: (guest: string) => void;
  available: () => void;
  table: (key: string) => void;
  requests: (table: string) => void;
  close: () => void;
}
