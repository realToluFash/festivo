import { type TFunction, createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import webEn from '../../../../web/src/i18n/locales/en.json';
import webEs from '../../../../web/src/i18n/locales/es.json';
import webFr from '../../../../web/src/i18n/locales/fr.json';
import webPt from '../../../../web/src/i18n/locales/pt.json';
import { cardStep } from '../../kit/eventsList.ts';
import {
  cardWords,
  countsAt,
  eventOf,
  foldedGuests,
  groupRows,
  guestsAt,
  roleOf,
} from '../guests/GuestsModel.ts';
import { W as GW } from '../guests/GuestsWords.ts';
import {
  eventStateOf,
  homeOf,
  listStart,
  listStateOf,
  pausedFirst,
  shownEvent,
} from './EventsModel.ts';
import { CLOCKS, EVENTS, sampleEvent } from './EventsSample.ts';
import { writeSwitchOf } from './GuestsCanWrite.ts';
import {
  READER_LINES,
  READER_STATES,
  createsIn,
  editsIn,
  readerTakes,
  readsOnly,
  withReaderLines,
  writesIn,
} from './Reader.ts';

const i18next = createInstance();
const reader = new Date(CLOCKS.reader);
const WEB = { en: webEn, es: webEs, fr: webFr, pt: webPt } as const;

function shown(id: string) {
  const found = sampleEvent(id);
  if (found == null) throw new Error(`${id} is in the sample.`);

  return shownEvent(found, reader);
}

const lineOf = (id: string, t: TFunction) => {
  const step = cardStep(shown(id), reader, 'en-US', t, () => true);

  return step?.kind === 'button' ? step.line : null;
};

beforeAll(() =>
  i18next.init({
    lng: 'en',
    resources: {
      en: { translation: en },
      es: { translation: es },
      fr: { translation: fr },
      pt: { translation: pt },
    },
    interpolation: { escapeValue: false },
  }),
);

describe('sc-111057: a Can view Member on the app’s demo', () => {
  it('opens the three reader states', () => {
    expect(listStateOf('draftsReader')).toBe('draftsReader');
    expect(listStart('draftsReader').tab).toBe('drafts');
    expect(eventStateOf('draftPastReader')).toBe('draftPastReader');
    expect(eventStateOf('pausedReader')).toBe('pausedReader');
    expect(listStateOf('pausedReader')).toBe('pausedReader');
    expect(listStateOf('pausedCard')).toBe('pausedCard');
    expect(listStart('pausedReader').tab).toBe('upcoming');
    expect(['draftsReader', 'draftPastReader', 'pausedReader'].every(readsOnly)).toBe(true);
    expect(readsOnly('draftPast')).toBe(false);
  });

  it('puts the Paused event as Upcoming’s card, with the events after it as rows', () => {
    const before = homeOf(EVENTS, reader, 'en-US').upcoming;
    const upcoming = homeOf(pausedFirst(EVENTS, reader, 'en-US'), reader, 'en-US').upcoming;
    const at = before.findIndex((event) => event.id === 'evt-party-2');

    expect(at).toBeGreaterThan(0);
    expect(upcoming[0]?.id).toBe('evt-party-2');
    expect(upcoming.map((event) => event.id)).toEqual(before.slice(at).map((event) => event.id));
    expect(lineOf('evt-party-2', withReaderLines(i18next).t)).toBe(READER_LINES.en.paused);
  });

  it('takes no step that changes the event, so no button is drawn', () => {
    expect(readerTakes('changeDates')).toBe(false);
    expect(readerTakes('resume')).toBe(false);
    expect(readerTakes('makeLive')).toBe(false);
  });

  it('offers no New event on Events, as the product offers it only with events.create (QA #112793)', () => {
    for (const state of READER_STATES) expect(createsIn(state)).toBe(false);
    expect(createsIn('draftPast')).toBe(true);
    expect(createsIn(null)).toBe(true);
  });

  it('reads the reader’s lines on the card, and the manager keeps today’s', () => {
    const words = withReaderLines(i18next);

    expect(lineOf('evt-shower-2', words.t)).toBe(READER_LINES.en.endPassed);
    expect(lineOf('evt-party-2', words.t)).toBe(READER_LINES.en.paused);
    expect(lineOf('evt-shower-2', i18next.t)).toBe(en.eventsScreen.nextChangeDates);
    expect(lineOf('evt-party-2', i18next.t)).toBe(en.eventsScreen.nextResume);
  });

  it('uses the web’s words for the same reader in every language', () => {
    for (const [language, web] of Object.entries(WEB)) {
      const lines = READER_LINES[language as keyof typeof READER_LINES];

      expect(lines.endPassed).toBe(web.eventLive.endPassedReader);
      expect(lines.paused).toBe(web.events.nextResumeReader);
      expect(withReaderLines(i18next).t('eventsScreen.nextChangeDates', { lng: language })).toBe(
        lines.endPassed,
      );
    }
  });

  it('draws Guests on the passed Draft, the line by role and no button', () => {
    for (const state of ['draftPast', 'draftPastReader'] as const) {
      expect(eventOf(state)).toBe('evt-shower-2');
      const guests = guestsAt(state);
      const card = cardWords(
        state,
        roleOf(state),
        countsAt(state, eventOf(state), guests, 0),
        false,
        'en-US',
        null,
      );

      expect(card.step).toBeNull();
      expect(card.line).toBe(state === 'draftPast' ? GW.endPassedLine : GW.endPassedReaderLine);
    }
    expect(roleOf('draftPastReader')).toBe('viewer');
    expect(GW.endPassedLine).toBe(en.eventLive.endPassed);
    expect(GW.endPassedReaderLine).toBe(READER_LINES.en.endPassed);
  });
});

describe('the reader states match the product beside them (sc-111057, QA #112792)', () => {
  it('fold Not yet invited on the passed Draft to its first two guests, as the product does', () => {
    const guests = guestsAt('draftPastReader');
    const folded = groupRows(foldedGuests(guests, 'notyet', false), 'notyet', 'en', null, true);
    const open = groupRows(foldedGuests(guests, 'notyet', true), 'notyet', 'en', null, true);

    expect(folded.map((p) => p.name)).toEqual([
      'Funke Bello',
      'Guest of Funke Bello',
      'Leila Mansour',
    ]);
    expect(open).toHaveLength(countsAt('draftPastReader', 'evt-shower-2', guests, 0).notyet);
  });
});

describe('the page below the card for the reader', () => {
  it('opens no edit and leaves Guests can write as it is, as the product does for events.read alone', () => {
    for (const state of READER_STATES) {
      expect(editsIn(state)).toBe(false);
      expect(writesIn(state)).toBe(false);
      expect(writeSwitchOf(state)).toMatchObject({ on: true, canChange: false });
    }
  });

  it('keeps every edit and the switch for the manager beside it', () => {
    for (const state of ['draftPast', 'paused', 'drafts', 'pausedCard', null]) {
      expect(editsIn(state)).toBe(true);
      expect(writesIn(state)).toBe(true);
      expect(writeSwitchOf(state).canChange).toBe(true);
    }
  });
});
