import { createContext, useContext } from 'react';

import { CITY, EVENT_DAY, EVENT_NAME, SW, VENUE, eventDay, readerLocale, say } from './seating.ts';

export interface PaperEvent {
  name: string;
  venue: string;
  city: string;
}

export const SAMPLE_PAPER_EVENT: PaperEvent = { name: EVENT_NAME, venue: VENUE, city: CITY };

/** sc-137985: the longest the event form accepts (sc-3589), a name and a venue of 120 characters each with no space in either. */
export const LONG_WORD_EVENT: PaperEvent = {
  name: 'AdaezeAndTundesWeddingReceptionAndAfterPartyWithFamilyFriendsAndEveryoneWhoCameFromLagosAbujaLondonTorontoAndAccraToDine',
  venue:
    'https://www.thelandmarklondon.co.uk/weddings/the-grand-ballroom-and-winter-garden/222-marylebone-road-london-nw1-6jq-way',
  city: CITY,
};

/** sc-138040: the longest a table's name may be (`SeatingTable::NAME_MAXIMUM`), 30 characters with no space. */
export const LONG_TABLE_NAME = 'GrandparentsAuntiesAndUncles12';

/** The head's event line: the event's name, its day, and the venue with its city. */
export function headLineOf(event: PaperEvent): string {
  return say(SW.paperHead, {
    event: event.name,
    date: eventDay(EVENT_DAY, readerLocale()),
    venue: `${event.venue}, ${event.city}`,
  });
}

export const PaperEventContext = createContext<PaperEvent>(SAMPLE_PAPER_EVENT);

export function usePaperEvent(): PaperEvent {
  return useContext(PaperEventContext);
}

/** About 56 average Latin characters of Instrument Sans 500 at 12px fit the head's left column on an upright A4 or Letter page, beside "As of …" and the count. */
const HEAD_CHARS = 56;
const HEAD_LINE_PX = 12 * 1.4;
const WHO_ROW_PX = 12 * 1.5 + 2.5;

function headLines(line: string): number {
  return Math.max(1, Math.ceil(line.length / HEAD_CHARS));
}

/** An estimate, for the demo's page breaks only, of the rows of Who sits where a head longer than the sample's takes from a page; the product measures the rendered head instead. */
export function headRowsTaken(line: string, usual: string): number {
  const extra = Math.max(0, headLines(line) - headLines(usual));

  return Math.ceil((extra * HEAD_LINE_PX) / WHO_ROW_PX);
}
