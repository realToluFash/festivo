import type { GuestMessageDetails, GuestMessageRow } from '@soirely/api-client';

export function keepsNewCountdown(
  message: Pick<GuestMessageDetails, 'id' | 'state'>,
  listed: ReadonlyMap<string, GuestMessageRow['state']>,
  previous: ReadonlyMap<string, GuestMessageRow['state']> | null,
): boolean {
  const state = listed.get(message.id);

  return (
    message.state === 'countdown' &&
    (state === 'countdown' || (state == null && !previous?.has(message.id)))
  );
}
