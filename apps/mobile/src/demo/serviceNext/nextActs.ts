import type { HeldChoice, NextAsk, NextStop, SentBackReason } from '@soirely/domain';

/** What the page's presses do. */
export interface NextActs {
  back: () => void;
  elsewhere: (what: string) => void;
  retry: () => void;
  closeMoved: () => void;
  start: () => void;
  perTrip: (by: 1 | -1) => void;
  mark: (plate: string, item: string, to: 'on' | 'notOn') => void;
  bringAfter: (plate: string, item: string) => void;
  takeOff: (plate: string) => void;
  openStop: (stop: NextStop) => void;
  check: () => void;
  take: () => void;
  setDown: () => void;
  tick: (plate: string) => void;
  allServed: () => void;
  openSendBack: (plate: string | null) => void;
  sendBack: (plate: string, reason: SentBackReason) => void;
  pause: () => void;
  carryOn: () => void;
  choose: (plate: string, choice: HeldChoice) => void;
  goOn: () => void;
  undo: () => void;
  takeRequest: (id: string) => void;
  doneRequest: (id: string) => void;
  startDecline: (id: string) => void;
  keepRequest: () => void;
  writeReason: (reason: string) => void;
  decline: () => void;
  openAsk: (ask: NextAsk) => void;
  closeAsk: () => void;
  answer: (guest: string, choice: string | null) => void;
}
