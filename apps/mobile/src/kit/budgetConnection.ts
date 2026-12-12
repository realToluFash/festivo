import type { Connection } from '@soirely/domain';

/** The Budget's figures stop being Live the moment the app hears the connection is gone, as its Offline band does, and are read again on the first answer or network return after that (sc-1300). */
export function followConnection(
  connection: Pick<Connection, 'subscribe'>,
  { lost, back }: { lost: () => void; back: () => void },
): () => void {
  let gone = false;

  return connection.subscribe((change) => {
    if (change === 'lost') {
      gone = true;
      lost();
      return;
    }
    if (change === 'answered' && !gone) return;
    gone = false;
    back();
  });
}
