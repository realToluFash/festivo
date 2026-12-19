import { type SeatingNumbers, asSeatingNumbers, isSeatingNumbers } from '@soirely/api-client';
import { useEffect, useState } from 'react';
import { api } from '../../../api.ts';

/** The room in numbers (sc-103) for the summary line: fetched once, then replaced by each push on the seating topic. `null` until the first answer, and after a refusal. */
export function useSeatingNumbers(
  eventId: string,
  refetch: unknown,
): [SeatingNumbers | null, (raw: unknown) => boolean] {
  const [numbers, setNumbers] = useState<SeatingNumbers | null>(null);

  useEffect(() => {
    let current = true;

    api.seatingNumbers(eventId).then(
      (now) => current && setNumbers(now),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId, refetch]);

  const take = (raw: unknown): boolean => {
    if (!isSeatingNumbers(raw)) return false;
    const now = asSeatingNumbers(raw);

    if (now != null) setNumbers(now);
    return true;
  };

  return [numbers, take];
}
