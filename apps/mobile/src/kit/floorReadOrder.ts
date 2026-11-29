export type ReadOutcome = 'apply' | 'keepRequests' | 'drop';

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
