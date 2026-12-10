import type { Connection } from '@soirely/domain';

/** The Budget's figures stop being Live the moment the app hears the connection is gone, as its Offline band does, and are read again when the device's network returns (sc-1300). */
export function followConnection(
  connection: Pick<Connection, 'subscribe'>,
  { lost, back }: { lost: () => void; back: () => void },
): () => void {
  return connection.subscribe((change) => {
    if (change === 'lost') lost();
    if (change === 'deviceBack') back();
  });
}
