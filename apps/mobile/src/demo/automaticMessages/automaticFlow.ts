import type { Channel } from '../writeToGuests/writeRules.ts';
import {
  type Live,
  type Trouble,
  answer,
  letGo,
  paidOf,
  press,
  settle,
  shownOn,
  startLive,
  warningsOf,
} from './automaticPaid.ts';
import { type Load, arrived, asksFor } from './automaticPreview.ts';
import type { Message, Paid, Switch } from './automaticRules.ts';
import type { Start } from './automaticStates.ts';

export type Layer =
  | { kind: 'rules' }
  | { kind: 'preview'; message: Message; channel: Channel | null; read: Load; rules: boolean }
  | {
      kind: 'channels';
      message: Message;
      /** What it opened with: an option turned off in it stays in it. */
      paid: readonly Paid[];
      /** It opened under this message's notice, which the page has already said. */
      warned: boolean;
    };

/** How a save came back, for the screen reader and the focus. */
export interface Landed {
  key: Switch;
  on: boolean;
  trouble: Trouble | null;
}

export interface Flow {
  live: Live;
  screen: Start['screen'];
  loading: boolean;
  layer: Layer | null;
  landed: Landed | null;
  /** Never goes back, so that an answer to an earlier read is not taken for this one's. */
  reads: number;
}

export type Act =
  | { do: 'open' | 'messages' | 'rules' | 'close' | 'fold' | 'again' | 'back' }
  | { do: 'press' | 'settle'; key: Switch }
  | { do: 'answer'; off: boolean }
  | { do: 'preview' | 'channels'; message: Message }
  | { do: 'tab'; channel: Channel }
  | { do: 'read'; key: string; ok: boolean }
  | { do: 'credits'; credits: number };

/** The read a state opens part-way through, which no answer comes to. */
export const HELD = 'held';

function opened({ setup, sheet }: Start): Layer | null {
  if (sheet == null || sheet.kind === 'rules') return sheet;
  const { message } = sheet;
  if (sheet.kind === 'channels') return channelsOf(setup, message);

  return {
    kind: 'preview',
    message,
    channel: sheet.channel ?? null,
    read: { key: HELD, status: sheet.read ?? 'ready' },
    rules: sheet.rules === true,
  };
}

const channelsOf = (setup: Live['setup'], message: Message): Layer => ({
  kind: 'channels',
  message,
  paid: paidOf(setup, message),
  warned: warningsOf(setup).some((one) => one.message === message),
});

export function startFlow(start: Start): Flow {
  const { setup, troubles, asking, screen, loading } = start;

  return {
    live: { ...startLive(setup), troubles, asking },
    screen,
    loading,
    layer: opened(start),
    landed: null,
    reads: 0,
  };
}

const withLive = (flow: Flow, live: Live): Flow => (live === flow.live ? flow : { ...flow, live });

function reads(flow: Flow, message: Message, channel: Channel | null, rules: boolean): Flow {
  const count = flow.reads + 1;

  return {
    ...flow,
    reads: count,
    layer: {
      kind: 'preview',
      message,
      channel,
      read: asksFor(`${message}.${count}`),
      rules,
    },
  };
}

const LEAVES: readonly Act['do'][] = ['messages', 'back', 'rules', 'preview', 'channels'];

export function reduce(was: Flow, act: Act): Flow {
  const flow = LEAVES.includes(act.do) ? withLive(was, letGo(was.live)) : was;
  const { live, layer } = flow;
  switch (act.do) {
    case 'open':
      return { ...flow, screen: 'timeline' };
    case 'messages':
      return { ...flow, screen: 'messages', layer: null, live: answer(live, false) };
    case 'rules':
      return { ...flow, layer: { kind: 'rules' } };
    case 'close':
      return { ...flow, layer: null };
    case 'back':
      return stepBack(flow);
    case 'press':
      return withLive(flow, press(live, act.key));
    case 'answer':
      return withLive(flow, answer(live, act.off));
    case 'settle':
      return land(flow, act.key);
    case 'channels':
      return { ...flow, layer: channelsOf(live.setup, act.message) };
    case 'preview':
      return reads(flow, act.message, null, false);
    case 'again':
      return layer?.kind === 'preview'
        ? reads(flow, layer.message, layer.channel, layer.rules)
        : flow;
    case 'tab':
      return layer?.kind === 'preview'
        ? { ...flow, layer: { ...layer, channel: act.channel } }
        : flow;
    case 'fold':
      return layer?.kind === 'preview'
        ? { ...flow, layer: { ...layer, rules: !layer.rules } }
        : flow;
    case 'read':
      return layer?.kind === 'preview'
        ? { ...flow, layer: { ...layer, read: arrived(layer.read, act.key, act.ok) } }
        : flow;
    case 'credits':
      return live.setup.credits === act.credits
        ? flow
        : withLive(flow, { ...live, setup: { ...live.setup, credits: act.credits } });
  }
}

/** What is on top closes first: the question, then a sheet, then the timeline. */
function stepBack(flow: Flow): Flow {
  if (flow.live.asking != null) return { ...flow, live: answer(flow.live, false) };

  return flow.layer == null ? { ...flow, screen: 'messages' } : { ...flow, layer: null };
}

function land(flow: Flow, key: Switch): Flow {
  const live = settle(flow.live, key);
  if (live === flow.live) return flow;

  return {
    ...flow,
    live,
    landed: { key, on: shownOn(live, key), trouble: live.troubles[key] ?? null },
  };
}
