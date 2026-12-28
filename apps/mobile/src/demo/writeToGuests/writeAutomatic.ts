import {
  STARTS as AUTOMATIC,
  type Start as AutomaticStart,
} from '../automaticMessages/automaticStates.ts';
import type { Start } from './writeStates.ts';

/** This event's automatic messages. Board 24's member turns nothing, and sees both on as it is drawn. */
export function automaticOf({ stage, sends }: Pick<Start, 'stage' | 'sends'>): AutomaticStart {
  const from = AUTOMATIC[stage === 'draft' ? 'draft' : 'messages']();
  const { may } = sends ? from.setup : AUTOMATIC['view-only']().setup;

  return { ...from, screen: 'messages', setup: { ...from.setup, may } };
}
