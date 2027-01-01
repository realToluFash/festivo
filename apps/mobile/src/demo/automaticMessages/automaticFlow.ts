import type { Opens, Saving } from '../replyBy/ReplyBySheet.tsx';
import type { Channel } from '../writeToGuests/writeRules.ts';
import {
  type Live,
  type Trouble,
  answer,
  isMessage,
  letGo,
  messageOf,
  paidOf,
  press,
  settle,
  shownOn,
  startLive,
  warningsOf,
} from './automaticPaid.ts';
import { type Load, arrived, asksFor } from './automaticPreview.ts';
import { isCounted } from './automaticReceipt.ts';
import { type Message, type Paid, type Setup, type Switch, withReplyBy } from './automaticRules.ts';
import type { Meanwhile, Start } from './automaticStates.ts';
import {
  type Who,
  type WhoAct,
  type WhoLanded,
  checked,
  leaveWho,
  openedAt,
  stepWho,
} from './automaticWhoFlow.ts';

export type Layer =
  | { kind: 'rules' | 'filter' | 'lists' }
  | { kind: 'replyBy'; opens?: Opens | undefined; saving: Saving; day: string | null }
  | { kind: 'preview'; message: Message; channel: Channel | null; read: Load; rules: boolean }
  | {
      kind: 'channels';
      message: Message;
      /** What it opened with: an option turned off in it stays in it. */
      paid: readonly Paid[];
      /** It opened under this message's notice, which the page has already said. */
      warned: boolean;
      /** What a row said until it saved. The row keeps that line's room, so the switch under it stays under the finger. */
      kept: Readonly<Partial<Record<Paid, Trouble>>>;
    };

/** How a save came back, for the screen reader and the focus. */
export interface Landed {
  key: Switch;
  on: boolean;
  trouble: Trouble | null;
  /** Of a paid option: the planner was where its line comes. */
  seen?: boolean;
}

export interface Flow {
  live: Live;
  screen: Start['screen'];
  loading: boolean;
  layer: Layer | null;
  landed: Landed | null;
  /** The options that did not save where the planner could not see it, the first still to be told of first. */
  untold: readonly Paid[];
  /** The page says that the reply-by date was saved. */
  dated: boolean;
  /** The next save of the reply-by date does not come through. */
  losesDate: boolean;
  /** Who it reached stands over the page it was opened from. */
  who: Who | null;
  whoLanded: WhoLanded | null;
  /** The next send to one guest again does not go. */
  losesSend: boolean;
  /** What the last check before a resend will find others did. */
  meanwhile: Meanwhile | null;
  /** Never goes back, so that an answer to an earlier read is not taken for this one's. */
  reads: number;
}

export type Act =
  | { do: 'open' | 'messages' | 'rules' | 'close' | 'fold' | 'again' | 'back' | 'told' }
  | { do: 'setDate' | 'dateLands' }
  | { do: 'saveDate'; day: string | null }
  | { do: 'press'; key: Switch }
  | { do: 'settle'; key: Switch; seen?: boolean }
  | { do: 'answer'; off: boolean }
  | { do: 'preview' | 'channels'; message: Message }
  | { do: 'tab'; channel: Channel }
  | { do: 'read'; key: string; ok: boolean }
  | { do: 'credits'; credits: number }
  | { do: 'report'; sent: Pick<Setup, 'now' | 'event' | 'guests' | 'written'> }
  | { do: 'filter' | 'lists' }
  | { do: 'who'; act: WhoAct };

/** The read a state opens part-way through, which no answer comes to. */
export const HELD = 'held';

function opened({ setup, sheet, who }: Start): Layer | null {
  if (who?.filter === true) return { kind: 'filter' };
  if (who?.resend?.lists === true) return { kind: 'lists' };
  if (sheet == null || sheet.kind === 'rules') return sheet;
  if (sheet.kind === 'replyBy')
    return { kind: 'replyBy', opens: sheet.opens, saving: sheet.saving ?? 'none', day: null };
  const { message } = sheet;
  if (sheet.kind === 'channels') return channelsOf(setup, message, sheet.kept);

  return {
    kind: 'preview',
    message,
    channel: sheet.channel ?? null,
    read: { key: HELD, status: sheet.read ?? 'ready' },
    rules: sheet.rules === true,
  };
}

const REPLY_BY: Layer = { kind: 'replyBy', saving: 'none', day: null };

const channelsOf = (setup: Live['setup'], message: Message, kept = {}): Layer => ({
  kind: 'channels',
  message,
  paid: paidOf(setup, message),
  warned: warningsOf(setup).some((one) => one.message === message),
  kept,
});

export function startFlow(start: Start): Flow {
  const { setup, troubles, asking, screen, loading, saving = {}, loses = [] } = start;
  const flow: Flow = {
    live: { ...startLive(setup), troubles, asking, saving, loses },
    screen,
    loading,
    layer: opened(start),
    landed: null,
    untold: [],
    dated: start.dated === true,
    losesDate: start.losesDate === true,
    who: openedAt(setup, start.who),
    whoLanded: null,
    losesSend: start.losesSend === true,
    meanwhile: start.meanwhile ?? null,
    reads: 0,
  };

  return start.who?.resend?.checked === true ? checked(flow) : flow;
}

export const covers = ({ layer, live }: Flow): boolean => layer != null || live.asking != null;

/** The option the brief notice names now: it waits under a sheet or a question, and is not said once it is no longer so. */
export const noticeOf = (flow: Flow): Paid | null =>
  covers(flow) ? null : (flow.untold.find((paid) => flow.live.troubles[paid] != null) ?? null);

const told = (flow: Flow, had: (paid: Paid) => boolean): Flow =>
  flow.untold.some(had) ? { ...flow, untold: flow.untold.filter((paid) => !had(paid)) } : flow;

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

const LEAVES: readonly Act['do'][] = [
  'messages',
  'back',
  'rules',
  'preview',
  'channels',
  'setDate',
];

function withRoomKept(flow: Flow, had: Live['troubles']): Flow {
  const { layer, live } = flow;
  if (layer?.kind !== 'channels') return flow;
  const gone = layer.paid.filter((paid) => had[paid] != null && live.troubles[paid] == null);
  if (gone.length === 0) return flow;
  const kept = Object.fromEntries(gone.map((paid) => [paid, had[paid]]));

  return { ...flow, layer: { ...layer, kept: { ...layer.kept, ...kept } } };
}

/** A notice does not come back from under what is opened over it. */
export function reduce(was: Flow, act: Act): Flow {
  const flow = withRoomKept(step(was, act), was.live.troubles);
  const shown = noticeOf(was);

  return shown != null && covers(flow) ? told(flow, (paid) => paid === shown) : flow;
}

function step(was: Flow, act: Act): Flow {
  const opensWho = act.do === 'who' && act.act.do === 'open';
  const flow = opensWho || LEAVES.includes(act.do) ? withLive(was, letGo(was.live)) : was;
  const { live, layer } = flow;
  switch (act.do) {
    case 'open':
      return { ...leaveWho(flow), screen: 'timeline' };
    case 'messages':
      return leaveWho({
        ...flow,
        screen: 'messages',
        layer: null,
        dated: false,
        live: answer(live, false),
      });
    case 'rules':
      return { ...flow, layer: { kind: 'rules' } };
    case 'close':
      return { ...flow, layer: null };
    case 'back':
      return stepBack(flow);
    case 'setDate':
      return { ...flow, layer: REPLY_BY, dated: false };
    case 'saveDate':
      return layer?.kind === 'replyBy' && layer.saving !== 'onItsWay'
        ? { ...flow, layer: { ...layer, saving: 'onItsWay', day: act.day } }
        : flow;
    case 'dateLands':
      return landDate(flow);
    case 'press':
      return withLive(flow, press(live, act.key));
    case 'answer':
      return withLive(flow, answer(live, act.off));
    case 'settle':
      return land(flow, act.key, act.seen === true);
    case 'told':
      return told(flow, (paid) => paid === noticeOf(flow));
    case 'channels':
      return {
        ...told(flow, (paid) => messageOf(paid) === act.message),
        layer: channelsOf(live.setup, act.message),
      };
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
    case 'filter':
      return flow.who == null ? flow : { ...flow, layer: { kind: 'filter' } };
    case 'lists': {
      const { says, found, waits } = flow.who?.resend ?? {};

      return says != null && found != null && waits == null && isCounted(says, found)
        ? { ...flow, layer: { kind: 'lists' } }
        : flow;
    }
    case 'who':
      return stepWho(flow, act.act);
    case 'report': {
      const left = leaveWho(flow);
      const setup = { ...left.live.setup, ...act.sent };

      return stepWho(
        { ...left, live: { ...left.live, setup } },
        { do: 'open', receipt: 'written', from: 'messages' },
      );
    }
    case 'credits':
      return live.setup.credits === act.credits
        ? flow
        : withLive(flow, { ...live, setup: { ...live.setup, credits: act.credits } });
  }
}

/** What is on top closes first: the question, then a sheet, then a resend, then who it reached, then the timeline. */
function stepBack(flow: Flow): Flow {
  if (flow.live.asking != null) return { ...flow, live: answer(flow.live, false) };
  if (flow.layer != null) return { ...flow, layer: null };
  if (flow.who?.resend != null) return stepWho(flow, { do: 'resendBack' });

  return flow.who == null ? { ...flow, screen: 'messages', dated: false } : leaveWho(flow);
}

/** The timeline is worked out from the setup, so the date is all that changes. */
function landDate(flow: Flow): Flow {
  const { live, layer } = flow;
  if (layer?.kind !== 'replyBy' || layer.saving !== 'onItsWay') return flow;
  if (flow.losesDate || !live.setup.connected)
    return { ...flow, losesDate: false, layer: { ...layer, saving: 'failed' } };

  return {
    ...flow,
    layer: null,
    dated: true,
    live: { ...live, setup: withReplyBy(live.setup, layer.day) },
  };
}

/** Its own Channels says it in the row that was pressed. */
export const isInChannels = ({ layer }: Flow, paid: Paid): boolean =>
  layer?.kind === 'channels' && layer.message === messageOf(paid);

function land(flow: Flow, key: Switch, seen: boolean): Flow {
  const live = settle(flow.live, key);
  if (live === flow.live) return flow;
  const trouble = live.troubles[key] ?? null;
  const landed = { key, on: shownOn(live, key), trouble };
  if (isMessage(key)) return { ...flow, live, landed };
  const rest = told({ ...flow, live, landed: { ...landed, seen } }, (paid) => paid === key);

  return trouble == null || seen || isInChannels(flow, key)
    ? rest
    : { ...rest, untold: [...rest.untold, key] };
}
