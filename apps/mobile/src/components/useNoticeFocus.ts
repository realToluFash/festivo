import { useEffect, useRef } from 'react';
import type { ViewInstance } from 'react-native';

import { SETTLED_MS } from '../kit/keyboard.ts';
import { moveOnto } from './ReadOut.tsx';
import { focusScreenReaderWithFallback } from './screenReaderFocus.ts';

export interface Notice {
  id: string;
  /** When the request it is about was closed: a later close is a new notice. */
  at: string;
  /** All that the screen reader says as it lands. */
  words: string;
}

/** Lands the screen reader once on each refusal notice that appears at a table, which reads it, and never on one already there as the table opens (sc-219938). The returned ref goes on each notice. */
export function useNoticeFocus(
  table: string,
  notices: readonly Notice[],
): (id: string) => (node: ViewInstance | null) => void {
  const nodes = useRef(new Map<string, ViewInstance | null>());
  const heard = useRef<{ table: string; keys: Set<string> } | null>(null);
  const landing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shown = JSON.stringify(notices);

  useEffect(() => {
    const now = JSON.parse(shown) as Notice[];
    const keyOf = (one: Notice) => `${one.id} ${one.at}`;
    const before = heard.current;
    heard.current = { table, keys: new Set(now.map(keyOf)) };
    if (before?.table !== table) {
      clearTimeout(landing.current);

      return;
    }
    const fresh = now.find((one) => !before.keys.has(keyOf(one)));
    if (fresh == null) return;
    const notice = () => nodes.current.get(fresh.id) ?? null;
    clearTimeout(landing.current);
    // TalkBack moves itself off the pressed button as it goes, and would take the focus back from a notice given it then.
    landing.current = setTimeout(() => {
      if (notice() == null) return;
      moveOnto(fresh.words, () => void focusScreenReaderWithFallback(notice(), notice));
    }, SETTLED_MS);
  }, [table, shown]);

  useEffect(() => () => clearTimeout(landing.current), []);

  return (id) => (node) => {
    if (node == null) nodes.current.delete(id);
    else nodes.current.set(id, node);
  };
}
