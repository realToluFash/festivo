import { createContext, useContext, useEffect, useRef, useState } from 'react';

import { SAMPLE_RETRY_AFTER, askLiftsAt, stillLimited } from './askLimited.ts';
import type { AutoKey } from './automaticMessages.ts';
import {
  type AskState,
  type Warning,
  type Way,
  answerAsk,
  arrive,
  nextShort,
  pressAsk,
  warnStartOf,
} from './creditsWarning.ts';

const ASKING_MS = 900;
const LEAVING_MS = 120;

export interface CreditsWarnings {
  warnings: readonly Warning[];
  arrived: readonly AutoKey[];
  leaving: boolean;
  way: Way;
  ask: AskState;
  /** The minute the last 429 named, while its Not sent line shows (sc-171229). */
  liftsAt: number | null;
  owners: number;
  live: boolean;
  /** The bell lists one item per warned send, under Messages. */
  bell: boolean;
  bellMuted: boolean;
  onAsk: (key: AutoKey) => void;
  onArrive: () => void;
  onClear: () => void;
  /** The bell item's way to its banner: the page is already open, so focus its title. */
  onOpen: (key: AutoKey) => void;
}

export const CreditsWarningContext = createContext<CreditsWarnings | null>(null);

export const useCreditsWarnings = (): CreditsWarnings | null => useContext(CreditsWarningContext);

const titleAt = (key: AutoKey) => `[data-cwn-title="${key}"]`;

function focusSoon(selector: string): void {
  window.requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus());
}

/** The page's warnings, kept while it stays open: reopening or reloading Messages offers Ask an owner again (pm, #164632). */
export function useCreditsWarningState(state: string | null): CreditsWarnings | null {
  const [start] = useState(() => warnStartOf(state));
  const [warnings, setWarnings] = useState(start?.warnings ?? []);
  const [arrived, setArrived] = useState<readonly AutoKey[]>([]);
  const [leaving, setLeaving] = useState(false);
  const [ask, setAsk] = useState<AskState>({
    ask: start?.ask ?? 'ready',
    pressed: start?.pressed ?? null,
  });
  const [opened] = useState(Date.now);
  const limit = start?.limited === true ? opened + Number(SAMPLE_RETRY_AFTER) * 1000 : null;
  const [liftsAt, setLiftsAt] = useState(() =>
    start?.limited === true ? askLiftsAt(SAMPLE_RETRY_AFTER, opened) : null,
  );
  const timer = useRef<number | undefined>(undefined);
  const first = useRef(true);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!first.current) return;
    first.current = false;
    if (start?.ask === 'sent' && start.pressed != null)
      focusSoon(`[data-cwn-asked="${start.pressed}"]`);
  }, [start]);

  if (start == null) return null;

  return {
    warnings,
    arrived,
    leaving,
    way: start.way,
    ask,
    liftsAt,
    owners: start.owners,
    live: start.live,
    bell: start.bell,
    bellMuted: start.bellMuted,
    onAsk(key) {
      const next = pressAsk(ask, key);

      if (next === ask) return;
      setAsk(next);
      setLiftsAt(null);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        const now = Date.now();
        const retryAfter = limit == null ? null : stillLimited(limit, now);
        const sent = retryAfter == null && navigator.onLine;

        if (retryAfter != null) setLiftsAt(askLiftsAt(retryAfter, now));
        setAsk((was) => answerAsk(was, sent));
        if (sent) focusSoon(`[data-cwn-asked="${key}"]`);
      }, ASKING_MS);
    },
    onArrive() {
      const next = nextShort(warnings);

      if (next == null) return;
      setArrived((was) => [...was, next.key]);
      setWarnings(arrive(warnings));
    },
    onClear() {
      const inside = document.activeElement?.closest('.cwn-stack') != null;

      setLeaving(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        setWarnings([]);
        setArrived([]);
        setLeaving(false);
        if (inside) focusSoon('[data-focus="title"]');
      }, LEAVING_MS);
    },
    onOpen(key) {
      focusSoon(titleAt(key));
    },
  };
}

export function useRowMarked(k: AutoKey): boolean {
  const credits = useCreditsWarnings();

  return credits?.leaving !== true && credits?.warnings.some((one) => one.key === k) === true;
}
