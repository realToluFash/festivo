import { Notice } from '../../components/Notice.tsx';
import { W, say } from './GuestsWords.ts';

/** Offline arrivals the device never heard back about (sc-203584): unconfirmed, not lost, as one may be saved with its answer missed. */
export function UnsyncedWarning({ count }: { count: number }) {
  return (
    <Notice tone="attention" mark="!" title={say.unsyncedArrivals(count)} body={W.askCheckCount} />
  );
}
