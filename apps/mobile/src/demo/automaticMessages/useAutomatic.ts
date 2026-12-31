import { useCallback, useEffect, useReducer, useRef } from 'react';

import { type Act, type Flow, HELD, reduce, startFlow } from './automaticFlow.ts';
import type { Switch } from './automaticRules.ts';
import type { Start } from './automaticStates.ts';

const READ_MS = 700;
const SAVE_MS = 900;

const comes = (key: number): Act => ({ do: 'who', act: { do: 'comes', key } });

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
  const dating = flow.layer?.kind === 'replyBy' && flow.layer.saving === 'onItsWay';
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
    if (dating) later(saveMs, () => act({ do: 'dateLands' }));
  }, [dating, saveMs, later]);
  const { waits: pressed, resend } = flow.who ?? {};
  const pressedKey = pressed?.key;
  const countKey = resend?.waits?.for === 'count' ? resend.waits.key : null;
  const checkKey = resend?.waits?.for === 'check' ? resend.waits.key : null;
  useEffect(() => {
    if (pressedKey != null) later(saveMs, () => act(comes(pressedKey)));
  }, [pressedKey, saveMs, later]);
  useEffect(() => {
    if (countKey != null) later(READ_MS, () => act(comes(countKey)));
  }, [countKey, later]);
  useEffect(() => {
    if (checkKey != null) later(saveMs, () => act(comes(checkKey)));
  }, [checkKey, saveMs, later]);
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
