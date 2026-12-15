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
