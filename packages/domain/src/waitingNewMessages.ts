export type WaitingNewMessage<Draft> = {
  id: string;
  draft: Draft;
  cancelledAt?: string;
};

export function hasMessageWords(subject: string, message: string): boolean {
  return subject.trim() !== '' || message.trim() !== '';
}

export function keepWaitingNew<Draft>(
  rows: readonly WaitingNewMessage<Draft>[],
  row: WaitingNewMessage<Draft>,
): WaitingNewMessage<Draft>[] {
  const others = rows.filter((one) => one.id !== row.id);

  const rowsNewestFirst = [row, ...others];
  const sentTime = (one: WaitingNewMessage<Draft>) =>
    one.cancelledAt == null ? 0 : Date.parse(one.cancelledAt);

  return rowsNewestFirst.sort((one, other) => sentTime(other) - sentTime(one));
}

export function latestWaitingNew<Draft>(
  rows: readonly WaitingNewMessage<Draft>[],
): WaitingNewMessage<Draft> | undefined {
  return rows.find((one) => one.cancelledAt == null);
}

let rowsMade = 0;

/** Unique while the client runs: rows outlive the page that made them, so a count that starts again with the page would replace one with another. */
export function waitingNewId(): string {
  rowsMade += 1;

  return `new:${rowsMade}`;
}

export type LeaveMessages<Draft> = (rows: readonly WaitingNewMessage<Draft>[]) => void;

/** What a New message left behind when Messages was left for the list that opened it (sc-216604), by event, until Messages opens again. */
export function leftMessages<Draft>(): {
  of: (eventId: string) => readonly WaitingNewMessage<Draft>[];
  /** Messages has opened with what was left. The answer leaves rows for next time, and does nothing once signed out: a page can close after its account has gone. */
  taken: (eventId: string) => LeaveMessages<Draft>;
  forget: () => void;
} {
  let left = new Map<string, readonly WaitingNewMessage<Draft>[]>();

  return {
    of: (eventId) => left.get(eventId) ?? [],
    taken: (eventId) => {
      const mine = left;
      mine.delete(eventId);

      return (rows) => void mine.set(eventId, rows);
    },
    forget: () => {
      left = new Map();
    },
  };
}
