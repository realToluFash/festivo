import { useEffect, useRef, useState } from 'react';

import { HELD_MS } from './handover.ts';
import { CHECK_MS, type CheckStep, type LeadsCheck, nextCheck } from './leadsCheck.ts';

/** The row's check: a moment, or held for a link that opens on it; a retry always gets the list, and a check left behind, or for someone else, opens nothing. */
export function useLeadsCheck(
  held: boolean,
  onIn: () => void,
  about: unknown = null,
): { checking: boolean; tap: () => void } {
  const [check, setCheck] = useState<LeadsCheck>(held ? 'checking' : 'idle');
  const [checked, setChecked] = useState(about);
  const holds = useRef(held);
  const opens = useRef(onIn);
  const step = (to: CheckStep) => setCheck((now) => nextCheck(now, to));

  if (checked !== about) {
    setChecked(about);
    step('left');
  }

  useEffect(() => {
    opens.current = onIn;
  });

  useEffect(() => {
    if (check !== 'checking') return;
    const timer = setTimeout(
      () => {
        holds.current = false;
        setCheck((now) => nextCheck(nextCheck(now, 'in'), 'close'));
        opens.current();
      },
      holds.current ? HELD_MS : CHECK_MS,
    );

    return () => clearTimeout(timer);
  }, [check]);

  return { checking: check === 'checking', tap: () => step('tap') };
}
