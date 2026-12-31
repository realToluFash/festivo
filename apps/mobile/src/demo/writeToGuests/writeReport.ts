import type { Setup } from '../automaticMessages/automaticRules.ts';
import { guestOf } from '../automaticMessages/automaticSample.ts';
import type { Flow, Message } from './writeFlow.ts';
import type { EventFacts } from './writeSample.ts';

/** One sent message as Who it reached reads it: its own guests, channels and time. */
export function reportOf(
  { people, saved }: Flow,
  { written, sentAt, outcome }: Message,
  { startsAt, zone, now }: EventFacts,
  language: Setup['event']['language'],
  title: string,
): Pick<Setup, 'now' | 'event' | 'guests' | 'written'> | null {
  if (sentAt == null || outcome == null) return null;
  const { channels, to: audience } = written;

  return {
    now,
    event: { startsAt, zone, language },
    guests: people.map(guestOf),
    written: { ...outcome, title, at: sentAt, channels, audience, saved },
  };
}
