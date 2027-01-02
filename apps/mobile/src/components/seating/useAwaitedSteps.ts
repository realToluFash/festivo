import type { SeatingTable } from '@soirely/api-client';
import { useMemo, useState } from 'react';

import { withOne } from '../../kit/seatingArrange.ts';
import type { ListRow } from '../../kit/seatingList.ts';

export type Step = Partial<Pick<SeatingTable, 'xCm' | 'yCm' | 'rotation' | 'widthCm' | 'lengthCm'>>;

/** Settles once a step is saved or refused, null for one refused before it was sent. */
export type Answer = Promise<void> | null;

/** Each item where the finger left it until its step is answered, so it never jumps back while it saves. */
export function useAwaitedSteps(rows: readonly ListRow[]) {
  const [steps, setSteps] = useState<ReadonlyMap<string, Step>>(new Map());
  const shown = useMemo(
    () =>
      rows.map((row) => {
        const step = steps.get(row.id);

        return step == null ? row : { ...row, item: withOne(row.item, step) };
      }),
    [rows, steps],
  );
  const awaitStep = (id: string, change: Step, answer: Answer) => {
    if (answer == null) return;
    const step = { ...steps.get(id), ...change };
    setSteps((now) => new Map(now).set(id, step));
    void answer.finally(() =>
      setSteps((now) => {
        if (now.get(id) !== step) return now;
        const left = new Map(now);
        left.delete(id);

        return left;
      }),
    );
  };

  return { shown, awaitStep };
}
