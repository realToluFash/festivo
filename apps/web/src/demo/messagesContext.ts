import { createContext, useContext } from 'react';

import type { Mesh } from '../mesh.ts';
import type { BellState } from './bellFeed.ts';
import {
  type AnswerChange,
  type Change,
  type Delivery,
  type Inbox,
  type Where,
  whereWord,
} from './messages.ts';
import type { ToApi } from './messagesTo.ts';
import type { Tell } from '../components/SettingsParts.tsx';

export interface InboxApi {
  inbox: Inbox;
  act: (change: Change) => void;
  /** Replies on their way, by guest. The inbox holds them, so one lands wherever the host goes meanwhile. */
  going: Partial<Record<AnswerChange['id'], AnswerChange>>;
  sendAnswer: (answer: AnswerChange, said: string) => void;
  tell: Tell;
  /** `lang` where the words are not in the page's language. */
  say: (words: string, lang?: string) => void;
  focus: (key: string) => void;
  mesh: Mesh;
  eventName: string;
  keys: boolean;
  /** The id of the sentence under New on an event that can't send: every composer and send control is off and points at it. */
  whyOff: string | undefined;
  bell: { read: boolean; markRead: () => void; takeFirst: () => boolean; state: BellState };
  /** Who gets it's saved audiences and groups (sc-3957), and whether the reader may send. */
  to: ToApi;
  /** 641 to 1023 px (sc-131250): one pane, whose bell sits in the pane's top row, not in a heading's. */
  onePane: boolean;
  /** What ‹ Messages comes back to once this pane is left. */
  remember: (key: string) => void;
}

export const InboxContext = createContext<InboxApi | null>(null);

export function useInbox(): InboxApi {
  const api = useContext(InboxContext);

  if (api == null) throw new Error('Messages outside its page');

  return api;
}

export interface Bit {
  words: string;
  where?: Where;
  mark?: Delivery;
  clip?: boolean;
  prose?: boolean;
  lang?: string;
}

export function whereBits(where: Where, at: string): Bit[] {
  return [{ words: whereWord(where), where }, { words: at }];
}
