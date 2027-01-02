import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import {
  backLanguageOf,
  backName,
  backScreenOf,
  backWordsOf,
  tabBackGoesTo,
} from '../events/opener.ts';
import { type AssistantState, type FrameIn, startOf } from './assistantModel.ts';
import { type SeatStateName, seatStart } from './seatProposal.ts';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: {
      en: { translation: en },
      es: { translation: es },
      fr: { translation: fr },
      pt: { translation: pt },
    },
    lng: 'en',
    interpolation: { escapeValue: false },
  });
});

const wordsIn = (frameIn: FrameIn) => i18n.getFixedT(backLanguageOf(false, frameIn));

/** What ‹ on a phone's Guests is heard as and where it goes, from a state's frame language and tabBack, as EventPage draws it. */
function backOn(frameIn: FrameIn, tabBack: 'opener' | 'overview', layout: 'phone' | 'portrait') {
  const words = wordsIn(frameIn);
  const goes = tabBackGoesTo(tabBack, layout, 'guests');
  const name =
    goes === 'overview'
      ? words('eventNav.overview')
      : backName(backScreenOf('events', layout), words);
  return { goes, ...backWordsOf(name, words) };
}

const assistant = (state: AssistantState) => {
  const start = startOf(state);
  return (layout: 'phone' | 'portrait') => backOn(start.titleIn, start.tabBack, layout);
};

const seating = (state: SeatStateName) => {
  const start = seatStart(state);
  return (layout: 'phone' | 'portrait') =>
    backOn(start.fr ? 'fr' : 'en', start.overviewBack ? 'overview' : 'opener', layout);
};

describe('a French frame names its opener in French (sc-3983, qa3’s #192295)', () => {
  it('reads Retour à Événements in /demo/assistant?state=closedFr and seatClosedFr', () => {
    for (const back of [assistant('closedFr'), seating('seatClosedFr')])
      expect(back('phone')).toMatchObject({
        goes: 'opener',
        name: 'Événements',
        short: 'Retour',
        heard: 'Retour à Événements',
      });
  });

  it('stays English in ?state=closed and seatClosed', () => {
    for (const back of [assistant('closed'), seating('seatClosed')])
      expect(back('phone')).toMatchObject({ name: 'Events', heard: 'Back to Events' });
  });

  it('lets the demo’s Spanish win over the frame’s language', () => {
    expect(backLanguageOf(true, 'fr')).toBe('es');
    expect(backLanguageOf(false, 'pt')).toBe('pt');
  });
});

describe('a phone tab root’s ‹ Overview as the product has it today (sc-3983, Clarified 18 Dec)', () => {
  it('reads Back to Overview and opens Overview in closedOverview and seatClosedOverview', () => {
    for (const back of [assistant('closedOverview'), seating('seatClosedOverview')])
      expect(back('phone')).toMatchObject({
        goes: 'overview',
        name: 'Overview',
        heard: 'Back to Overview',
      });
  });

  it('reads Retour à Aperçu and opens Aperçu in the French ones', () => {
    for (const back of [assistant('closedOverviewFr'), seating('seatClosedOverviewFr')])
      expect(back('phone')).toMatchObject({
        goes: 'overview',
        name: 'Aperçu',
        short: 'Retour',
        heard: 'Retour à Aperçu',
      });
  });

  it('keeps the opener’s ‹ on a tablet, on Overview itself, and in ?state=closed', () => {
    expect(assistant('closedOverview')('portrait')).toMatchObject({
      goes: 'opener',
      heard: 'Back to Events',
    });
    expect(tabBackGoesTo('overview', 'phone', 'overview')).toBe('opener');
    expect(assistant('closed')('phone')).toMatchObject({ goes: 'opener', heard: 'Back to Events' });
  });
});

describe('EventPage draws ‹ from these, so taking a line out goes red', () => {
  const page = readFileSync(join('src', 'demo', 'events', 'EventPage.tsx'), 'utf8');

  it('speaks the frame’s language, read from the assistant’s titleIn', () => {
    expect(page).toMatch(/const frameIn = useAssistant\(\)\?\.titleIn \?\? 'en';/u);
    expect(page).toMatch(/const language = backLanguageOf\(spanish, frameIn\);/u);
    expect(page).toMatch(/i18n\.getFixedT\(language\)/u);
  });

  it('goes back in that language, to Events and to every other opener (sc-190507)', () => {
    expect(page).toMatch(/const way = wayBack\(screen, over, opened, language\);/u);
    expect(page).toMatch(/if \(way === 'events'\) backToEventsIn\(language\);/u);
    expect(page).toMatch(/way === 'back' \? backHref\(screen, language\) : way/u);
  });

  it('sends a phone tab root’s ‹ to Overview by the state’s tabBack', () => {
    expect(page).toMatch(/const tabBack = useAssistant\(\)\?\.tabBack \?\? 'opener';/u);
    expect(page).toMatch(
      /tabBackGoesTo\(tabBack, shell\.layout, at\) === 'overview'\s*\? \{ \.\.\.top\.overview, onPress: \(\) => setAt\('overview'\) \}\s*: original != null\s*\? \{ \.\.\.top\.original, onPress: toOriginal \}\s*: top\.behind;/u,
    );
    expect(page).toMatch(
      /overview: \{ \.\.\.backWordsOf\(words\('eventNav\.overview'\), words\), screen: 'events' as const \}/u,
    );
    expect(page.match(/behind=\{behind\}/gu)).toHaveLength(3);
    expect(page).toMatch(/<EventBehindAt\.Provider value=\{behind\}>/u);
  });

  it('gives the seating demo its ‹ Overview from overviewBack', () => {
    const route = readFileSync(join('src', 'demo', 'assistant', 'SeatRoute.tsx'), 'utf8');
    expect(route).toMatch(/tabBack: start\.overviewBack \? 'overview' : 'opener'/u);
  });
});

describe('EventFrame refits ‹ when Assistant moves under, as the app’s EventHeaderRow does (qa3’s #193606)', () => {
  const frame = readFileSync(join('src', 'demo', 'events', 'EventFrame.tsx'), 'utf8');

  it('remounts the named ‹ on Assistant’s row and draws it at full size', () => {
    expect(frame).toMatch(
      /<NameOrBack\s+key=\{assistantUnder \? 'back-beside-bell' : 'back'\}\s+place=\{behind\.name\}\s+plain=\{behind\.short\}\s+onPress=\{behind\.onPress\}\s+fullSize\s/u,
    );
  });

  it('counts the short form at full size', () => {
    expect(frame).toMatch(
      /<NameOrBack place=\{null\} plain=\{behind\.short\} onPress=\{behind\.onPress\} fullSize \/>/u,
    );
  });
});
