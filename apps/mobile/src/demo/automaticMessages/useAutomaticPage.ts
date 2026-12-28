import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { ViewInstance } from 'react-native';

import { readOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import type { Act, Flow } from './automaticFlow.ts';
import { landedSaid } from './automaticLines.ts';
import { questionOf } from './automaticPaid.ts';
import type { Hold, Way } from './AutomaticParts.tsx';
import type { OffQuestion, Switch } from './automaticRules.ts';
import { useWords } from './AutomaticSpeech.tsx';
import type { Start } from './automaticStates.ts';
import type { Scroller } from './AutomaticTimeline.tsx';
import { useAutomatic } from './useAutomatic.ts';

export interface AutomaticPage {
  flow: Flow;
  act: (one: Act) => void;
  hold: Hold;
  title: RefObject<TextHandle | null>;
  rulesLink: RefObject<ViewInstance | null>;
  scroller: RefObject<Scroller | null>;
  question: OffQuestion | null;
  covered: boolean;
  /** The timeline is in sight, beside the list or over it. */
  shown: boolean;
  over: boolean;
}

/** Where a press's own switch, or the way into its sheet, stood as its save came back. */
interface Held {
  way: Way;
  view: ViewInstance;
  y: number;
}

/** Automatic messages for as long as a page of the Messages tab is open: its schedule, what is open over it, and where the screen reader goes back to. */
export function useAutomaticPage(
  start: Start,
  {
    rests,
    credits,
    away = false,
  }: {
    /** The timeline is what is beside the list whenever nothing else is. */
    rests: boolean;
    credits?: number;
    /** Something else was opened from the list, and takes the screen reader itself. */
    away?: boolean;
  },
): AutomaticPage {
  const { t } = useWords();
  const title = useRef<TextHandle>(null);
  const rulesLink = useRef<ViewInstance>(null);
  const scroller = useRef<Scroller>(null);
  const ways = useRef(new Map<Way, ViewInstance>());
  const held = useRef<Held | null>(null);
  const hold = useCallback<Hold>(
    (way) => (view) => {
      if (way === 'rules') rulesLink.current = view;
      if (view == null) ways.current.delete(way);
      else ways.current.set(way, view);
    },
    [],
  );
  const beforeLanding = useCallback((key: Switch, land: () => void) => {
    const way = wayOf(key);
    const view = ways.current.get(way);
    if (view == null) land();
    else
      view.measureInWindow((_x, y) => {
        held.current = { way, view, y };
        land();
      });
  }, []);
  const { flow, act } = useAutomatic(start, beforeLanding);
  const { live, layer, screen, landed } = flow;
  const question = questionOf(live);
  const covered = layer != null || question != null;
  const over = !rests && screen === 'timeline';

  useSystemBack(covered || over, () => act({ do: 'back' }));
  useReturns(flow, ways, title, away);
  useEffect(() => {
    if (credits != null) act({ do: 'credits', credits });
  }, [credits, act]);
  useLayoutEffect(() => {
    const was = held.current;
    held.current = null;
    if (landed == null) return;
    const view = was == null ? undefined : ways.current.get(was.way);
    if (was != null) view?.measureInWindow((_x, y) => scroller.current?.by(y - was.y));
    if (landed.trouble == null && view != null && view !== was?.view && !covered)
      setTimeout(() => moveScreenReaderFocus(view), SETTLED_MS);
    else readOut(landedSaid(t, landed.key, landed.on, landed.trouble));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landed]);

  return {
    flow,
    act,
    hold,
    title,
    rulesLink,
    scroller,
    question,
    covered,
    shown: rests || over,
    over,
  };
}

const PAID_WAY = {
  remindersSms: 'reminders.channels',
  remindersWhatsApp: 'reminders.channels',
  beforeTexts: 'before.channels',
} as const;

const wayOf = (key: Switch): Way =>
  key === 'reminders' || key === 'before' ? `${key}.switch` : PAID_WAY[key];

function topOf({ live, layer, screen }: Flow): Way | Flow['screen'] {
  if (live.asking != null) return `${live.asking}.switch`;
  if (layer == null) return screen;

  return layer.kind === 'rules' ? 'rules' : `${layer.message}.${layer.kind}`;
}

const isScreen = (top: string): top is Flow['screen'] => top === 'messages' || top === 'timeline';

/** The screen reader goes back to what opened a layer, to the timeline's title as it opens, and to the way in as it closes. */
function useReturns(
  flow: Flow,
  ways: RefObject<ReadonlyMap<Way, ViewInstance>>,
  title: RefObject<TextHandle | null>,
  away: boolean,
): void {
  const top = topOf(flow);
  const was = useRef(top);

  useEffect(() => {
    const before = was.current;
    was.current = top;
    if (before === top || !isScreen(top) || away) return undefined;
    const target = (): ScreenReaderTarget | null => {
      if (top === 'messages') return ways.current.get('summary') ?? null;
      if (isScreen(before)) return title.current;
      const message = before.split('.')[0];

      return (
        ways.current.get(before) ?? ways.current.get(`${message}.preview` as Way) ?? title.current
      );
    };
    const wait = setTimeout(() => moveScreenReaderFocus(target()), SETTLED_MS);

    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top]);
}
