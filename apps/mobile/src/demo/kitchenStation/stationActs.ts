import type { Roll, Which } from '../../kit/passPrinting.ts';
import type { Dish } from './stationEvening.ts';
import type { Eta } from './stationNow.ts';

export type Sheet = 'stations' | 'tickets' | 'printing';

export interface StationActs {
  back: () => void;
  retry: () => void;
  open: (sheet: Sheet) => void;
  close: () => void;
  openStation: (id: string) => void;
  openTimes: (dish: Dish) => void;
  mark: (dish: Dish, to: 'ready' | 'preparing', readyIn?: Eta) => void;
  undo: (dish: Dish) => void;
  askRunOut: (dish: Dish) => void;
  keepDish: () => void;
  runOut: () => void;
  markAvailable: (dish: Dish) => void;
  checkAgain: (dish: Dish) => void;
  putAway: (dish: Dish) => void;
  showUpdate: (dish: Dish) => void;
  gotIt: () => void;
  print: (trays: readonly string[]) => void;
  which: (which: Which) => void;
  roll: (roll: Roll) => void;
  printNew: (on: boolean) => void;
  elsewhere: (what: string) => void;
}
