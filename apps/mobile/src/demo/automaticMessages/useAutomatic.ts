import { useCallback, useEffect, useReducer, useRef } from 'react';

import { type Act, type Flow, HELD, reduce, startFlow } from './automaticFlow.ts';
import type { Switch } from './automaticRules.ts';
import type { Start } from './automaticStates.ts';

const READ_MS = 700;
const SAVE_MS = 900;

/** One live schedule: a save and a read each come back a little later, and to whatever is open by then. */
export function useAutomatic(
  start: Start,
  beforeLanding: (key: Switch, land: (seen: boolean) => void) => void,
): { flow: Flow; act: (one: Act) => void } {
  const [flow, act] = useReducer(reduce, start, startFlow);
  const waits = useRef(new Set<ReturnType<typeof setTimeout>>());
  const out = useRef(new Set<Switch>());
  const later = useCallback((ms: number, then: () => void) => {
    const wait = setTimeout(() => {
      waits.current.delete(wait);
      then();
    }, ms);
    waits.current.add(wait);
  }, []);
  const { saving, setup } = flow.live;
  const saveMs = start.saveMs ?? SAVE_MS;
  const read = flow.layer?.kind === 'preview' ? flow.layer.read : null;
  const asked = read?.status === 'loading' && read.key !== HELD ? read.key : null;

  useEffect(() => {
    const all = waits.current;

    return () => all.forEach(clearTimeout);
  }, []);
  useEffect(() => {
    if (asked == null) return;
    later(READ_MS, () => act({ do: 'read', key: asked, ok: setup.connected }));
  }, [asked, setup.connected, later]);
  useEffect(() => {
    for (const key of Object.keys(saving) as Switch[]) {
      if (out.current.has(key)) continue;
      out.current.add(key);
      later(saveMs, () => {
        out.current.delete(key);
        beforeLanding(key, (seen) => act({ do: 'settle', key, seen }));
      });
    }
  }, [saving, saveMs, beforeLanding, later]);

  return { flow, act };
}
