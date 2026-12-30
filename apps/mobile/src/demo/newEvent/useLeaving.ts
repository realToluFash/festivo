import { usePreventRemove } from 'expo-router';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { putKeysAway } from '../../components/keyboardWatch.ts';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { type Shell, useShell } from '../../components/settingsShell.ts';

type Way = () => void;

/** Every way off the page. With something typed it is asked about first, and once it is answered nothing holds the page: what was left is gone, wherever it is left for. */
export function useLeaving({
  typed,
  stays,
  asked,
  home,
  ways,
  onAsk,
}: {
  /** There is something to lose. */
  typed: boolean;
  /** No way off for now: the event is being created, or is about to open. */
  stays: boolean;
  /** The question stands from the start. */
  asked: boolean;
  /** Back to where the page was opened from. */
  home: Way;
  /** Ways that leave nothing of the page behind, where the shell's own would keep it under the next. */
  ways: Pick<Shell, 'openSection' | 'toSettings'>;
  onAsk: (from: ScreenReaderTarget | null) => void;
}) {
  const shell = useShell();
  const way = useRef<Way>(home);
  const [asking, setAsking] = useState(asked);
  const [gone, setGone] = useState(false);
  const go = (next: Way) => {
    way.current = next;
    setAsking(false);
    setGone(true);
  };
  const ask = (next: Way, from: ScreenReaderTarget | null = null) => {
    if (stays || gone) return;
    if (!typed) {
      go(next);
      return;
    }
    putKeysAway();
    onAsk(from);
    way.current = next;
    setAsking(true);
  };
  usePreventRemove(!gone && (typed || stays), ({ repeat }) => ask(repeat));
  useEffect(() => {
    if (gone) way.current();
  }, [gone]);

  const latest = useRef(ask);
  useLayoutEffect(() => {
    latest.current = ask;
  });
  const held = useMemo<Shell>(() => {
    const { onTab, openSection, toSettings } = { ...shell, ...ways };

    return {
      ...shell,
      onTab: (tab) => latest.current(() => onTab(tab)),
      openSection: (section, state) => latest.current(() => openSection(section, state)),
      toSettings: () => latest.current(toSettings),
    };
  }, [shell, ways]);

  return {
    asking,
    held,
    ask,
    go,
    keep: () => setAsking(false),
    leave: () => go(way.current),
  };
}
