import { createContext, useContext } from 'react';

import { CITY, EVENT_DAY, EVENT_NAME, SW, VENUE, eventDay, readerLocale, say } from './seating.ts';

export interface PaperEvent {
  name: string;
  venue: string;
  city: string;
}

export const SAMPLE_PAPER_EVENT: PaperEvent = { name: EVENT_NAME, venue: VENUE, city: CITY };

/** sc-137985: the longest the event form accepts (sc-3589), a name and a venue of 120 characters each with no space, hyphen, slash or dot in either. */
export const LONG_WORD_EVENT: PaperEvent = {
  name: 'AdaezeAndTundesWeddingReceptionAndAfterPartyWithFamilyFriendsAndEveryoneWhoCameFromLagosAbujaLondonTorontoAndAccraToDine',
  venue:
    'TheLandmarkLondonGrandBallroomAndWinterGardenOnMaryleboneRoadOppositeMaryleboneStationNearRegentsParkInCityOfWestminster',
  city: CITY,
};

/** sc-138040: the longest a table's name may be (`SeatingTable::NAME_MAXIMUM`), 30 characters with no space. */
export const LONG_TABLE_NAME = 'GrandparentsAuntiesAndUncles12';

/** sc-134110: 30 Chinese characters, which no 72 pt card holds whole, and 30 Korean characters and 30 characters in words, which it does. */
export const CARD_CJK_NAME = '新娘大学时代的同窗好友与从远方赶来的家人朋友们一同欢聚于此桌';
export const CARD_HANGUL_NAME = '신부의대학교동기들과멀리서찾아온가족과친구들이다함께앉는자리';
export const CARD_WORDS_NAME = 'The bride’s university friends';

/** sc-138040: the card's made line under LONG_WORD_EVENT takes three lines, as its board measured. */
export const LONG_WORD_MADE_LINES = 3;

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

/** The foot's file name: the event's name, the document and the extension. */
export function footLineOf(event: PaperEvent, doc: string, ext = 'pdf'): string {
  return say(SW.paperFile, { event: event.name, document: doc, ext });
}

export interface PaperLines {
  head: string;
  foot: string;
}

/** About 56 average Latin characters of Instrument Sans 500 at 12px fit the head's left column on an upright A4 or Letter page, beside "As of …" and the count; about 68 fit the foot's, beside "Page n of m". */
const HEAD_CHARS = 56;
const FOOT_CHARS = 68;
const HEAD_LINE_PX = 12 * 1.4;
const FOOT_LINE_PX = 12 * 1.3;
const WHO_ROW_PX = 12 * 1.5 + 2.5;

function linesOf(line: string, chars: number): number {
  return Math.max(1, Math.ceil(line.length / chars));
}

/** An estimate, for the demo's page breaks only, of the rows of Who sits where a head and a foot longer than the sample's take from a page; the product measures the rendered head and foot instead. */
export function rowsTaken(paper: PaperLines, usual: PaperLines): number {
  const head = Math.max(0, linesOf(paper.head, HEAD_CHARS) - linesOf(usual.head, HEAD_CHARS));
  const foot = Math.max(0, linesOf(paper.foot, FOOT_CHARS) - linesOf(usual.foot, FOOT_CHARS));

  return Math.ceil((head * HEAD_LINE_PX + foot * FOOT_LINE_PX) / WHO_ROW_PX);
}
