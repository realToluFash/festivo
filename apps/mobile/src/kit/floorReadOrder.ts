import {
  type FloorRead,
  type GuestRequestRead,
  type SectionQueueRead,
  withNewerQueues,
  withSectionQueue,
} from '@soirely/domain';

export type ReadOutcome = 'apply' | 'keepRequests' | 'drop';

export type FloorSeen =
  | { kind: 'loading' }
  | { kind: 'refused' }
  | { kind: 'failed' }
  | { kind: 'shown'; floor: FloorRead };

/** Orders Floor's reads against the requests a take or an add answered with, so a read sent earlier and answered later never puts back a request as it was. */
export function floorReadOrder() {
  let started = 0;
  let applied = 0;
  let wroteRequests = 0;

  return {
    start: (): number => ++started,
    wroteRequests: (): void => {
      wroteRequests = ++started;
    },
    settle: (read: number): ReadOutcome => {
      if (read < applied) return 'drop';
      applied = read;

      return wroteRequests > read ? 'keepRequests' : 'apply';
    },
  };
}

/** What Floor shows, written by its reads and by the requests a take or an add answered with, in the order floorReadOrder settles. */
export function floorSeenOrder(set: (update: (was: FloorSeen) => FloorSeen) => void) {
  const order = floorReadOrder();

  return {
    read: async (fetch: () => Promise<FloorRead>): Promise<FloorRead> => {
      const mine = order.start();
      const floor = await fetch();
      const outcome = order.settle(mine);
      if (outcome !== 'drop')
        set((was) => {
          if (was.kind !== 'shown') return { kind: 'shown', floor };
          const kept = withNewerQueues(floor, was.floor);

          return outcome === 'keepRequests' && was.floor.requests != null
            ? { kind: 'shown', floor: { ...kept, requests: was.floor.requests } }
            : { kind: 'shown', floor: kept };
        });

      return floor;
    },
    /** A lead's change to a section's queue, as the service topic announced it (sc-36033). */
    queue: (queue: SectionQueueRead): void => {
      set((was) =>
        was.kind === 'shown' ? { ...was, floor: withSectionQueue(was.floor, queue) } : was,
      );
    },
    wroteRequests: (requests: GuestRequestRead[]): void => {
      order.wroteRequests();
      set((was) => (was.kind === 'shown' ? { ...was, floor: { ...was.floor, requests } } : was));
    },
  };
}
