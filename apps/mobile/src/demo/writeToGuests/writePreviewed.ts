import { type MessageToken, hostsLine, messageSegments } from '@soirely/domain';

import { laterDate } from './writeLines.ts';
import type { Person } from './writeRules.ts';
import { EVENT } from './writeSample.ts';
import { speechIn } from './writeWords.ts';

export interface Run {
  text: string;
  hosts: boolean;
}

export function greetingOf(person: Person): string {
  return person.greetAs ?? person.name;
}

/** The message as one guest reads it: a paragraph a line, every token filled in their language. */
export function paragraphsFor(person: Person, wire: string): readonly (readonly Run[])[] {
  const theirs = speechIn(person.language);
  const filled: Readonly<Record<MessageToken, string>> = {
    greeting: greetingOf(person),
    event: EVENT.name,
    date: `${laterDate(theirs, EVENT.startsAt)} – ${laterDate(theirs, EVENT.endsAt)}`,
    hosts: hostsLine(EVENT.hosts, theirs.locale),
  };
  const paragraphs: Run[][] = [[]];
  for (const segment of messageSegments(wire)) {
    if (segment.kind === 'token') {
      paragraphs.at(-1)?.push({ text: filled[segment.token], hosts: segment.token === 'hosts' });
      continue;
    }
    segment.text.split('\n').forEach((line, at) => {
      if (at > 0) paragraphs.push([]);
      if (line !== '') paragraphs.at(-1)?.push({ text: line, hosts: false });
    });
  }

  return paragraphs.filter((paragraph) => paragraph.some((run) => run.text.trim() !== ''));
}
