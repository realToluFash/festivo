import { ApiError, type StaffReminder } from '@soirely/api-client';

export function staffSendState({
  manages,
  eventFinished,
  concluded,
  refused,
  openedFinished,
}: {
  manages: boolean;
  eventFinished: boolean;
  concluded: StaffReminder['concluded'] | undefined;
  refused: boolean;
  openedFinished: boolean;
}) {
  const finished = eventFinished || concluded != null || refused;
  return { finished, acts: manages && !finished, over: finished && !openedFinished };
}

export type FlipResult =
  | { kind: 'saved'; card: StaffReminder }
  | { kind: 'failed'; card: StaffReminder }
  | { kind: 'over'; card: StaffReminder };

export async function flipReminder(
  card: StaffReminder,
  next: boolean,
  save: (on: boolean) => Promise<StaffReminder>,
): Promise<FlipResult> {
  try {
    return { kind: 'saved', card: await save(next) };
  } catch (error) {
    if (error instanceof ApiError && error.code === 'event_concluded')
      return { kind: 'over', card };

    return { kind: 'failed', card };
  }
}

/** What follows the reminder card's shortfall warning in the app: billing.manage reads that credits cannot be added here (epic 37, Decided, 30 Oct), anyone else gets Ask an owner once their organisation is known. */
export function shortfallWay(
  billing: boolean,
  organisationId: string | null,
): 'notInApp' | 'askOwner' | null {
  if (billing) return 'notInApp';

  return organisationId == null ? null : 'askOwner';
}
