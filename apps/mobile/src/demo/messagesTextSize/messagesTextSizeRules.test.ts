import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  composerScrolls,
  conversationHref,
  UNMATCHED_SENDER,
  listCounts,
  listArrangementOf,
  listAtOf,
  listCountOf,
  listLanguageOf,
  listSenderOf,
  listSizeOf,
  listedGuests,
  newestFirst,
  shownList,
} from './messagesTextSizeRules.ts';

const eventFrame = readFileSync(join('src', 'demo', 'events', 'EventFrame.tsx'), 'utf8');

describe('composerScrolls', () => {
  it('keeps the composer pinned on a phone at the default size', () => {
    expect(composerScrolls('auto', 1, 'phone')).toBe(false);
  });

  it('puts the composer in the scroll on a phone at iOS accessibility XXXL', () => {
    expect(composerScrolls('auto', 3.571, 'phone')).toBe(true);
  });

  it('keeps a tablet pinned at every size', () => {
    expect(composerScrolls('auto', 3.571, 'tabletPortrait')).toBe(false);
    expect(composerScrolls('auto', 3.571, 'tabletLandscape')).toBe(false);
  });
});

describe('listedGuests', () => {
  it('lists sc-191235’s guest alone, with their last question', () => {
    expect(listedGuests('fr', 'one')).toEqual([
      {
        guest: 0,
        name: 'Chiamaka Obi',
        line: 'Merci. Le nouvel horaire change-t-il l’ouverture des portes ?',
        at: '18:12',
      },
    ]);
  });

  it('lists twelve guests newest first', () => {
    const guests = listedGuests('en', 'many');

    expect(guests).toHaveLength(12);
    expect(guests.at(-1)).toMatchObject({ name: 'Élodie Martin', at: '16:55' });
  });

  it('opens each row’s own guest in the list’s language', () => {
    expect(conversationHref('fr', 11)).toBe('/demo/conversation-text-size?lang=fr&guest=11');
  });
});

describe('newestFirst', () => {
  it('puts the unmatched sender second, after the guest who wrote at 18:12', () => {
    expect(UNMATCHED_SENDER.at).toBe('18:09');
    for (const size of ['one', 'many'] as const) {
      const rows = newestFirst(shownList('list', 'en', size, 'shown'));

      expect(rows.findIndex((row) => row.kind === 'sender')).toBe(1);
    }
  });
});

describe('route values', () => {
  it('falls back to English, one guest and the phone’s own size', () => {
    expect(listLanguageOf('de')).toBe('en');
    expect(listSizeOf(undefined)).toBe('one');
    expect(listArrangementOf('sideways')).toBe('auto');
    expect(listSenderOf(undefined)).toBe('none');
    expect(listSenderOf('shown')).toBe('shown');
  });
});

describe('listCounts', () => {
  it('counts each listed guest as waiting, as the tab badge does', () => {
    expect(listCounts(shownList('list', 'en', 'many', 'none'))).toEqual({
      waiting: listedGuests('en', 'many').length,
      notMatched: 0,
    });
  });

  it('counts the unmatched sender apart when shown', () => {
    expect(listCounts(shownList('list', 'en', 'one', 'shown'))).toEqual({
      waiting: 1,
      notMatched: 1,
    });
  });
});

describe('shownList', () => {
  it('lists the rows chosen unless a count is', () => {
    expect(shownList(listCountOf(undefined), 'en', 'many', 'none').guests).toHaveLength(12);
  });

  it('draws the AC’s cases as rows, so Needs you and the badge agree: 12 as 10 waiting and 2 not matched, 10, 1 and none', () => {
    const counted = (raw: string) => listCounts(shownList(listCountOf(raw), 'en', 'one', 'none'));

    expect(counted('mixed')).toEqual({ waiting: 10, notMatched: 2 });
    expect(counted('ten')).toEqual({ waiting: 10, notMatched: 0 });
    expect(counted('one')).toEqual({ waiting: 1, notMatched: 0 });
    expect(counted('none')).toEqual({ waiting: 0, notMatched: 0 });
    expect(new Set(shownList('mixed', 'en', 'one', 'none').senders).size).toBe(2);
  });
});

describe('the Messages tab’s badge figure at XXXL (sc-195847)', () => {
  it('stays 12 on one line on the event demo’s bar', () => {
    expect(eventFrame).toMatch(
      /<Text\s+size=\{BADGE_FIGURE\}\s+weight="bold"\s+allowFontScaling=\{false\}\s+numberOfLines=\{1\}/u,
    );
  });
});

describe('listAtOf', () => {
  it('opens at the top unless the end is asked for', () => {
    expect(listAtOf(undefined)).toBe('top');
    expect(listAtOf('middle')).toBe('top');
    expect(listAtOf('end')).toBe('end');
  });

  it('ends the twelve guests on Zainab Bello then Élodie Martin, the two rows sc-196444 opens', () => {
    const rows = newestFirst(shownList('list', 'en', 'many', 'none'));
    const names = rows.slice(-2).map((row) => (row.kind === 'guest' ? row.guest.name : ''));

    expect(names).toEqual(['Zainab Bello', 'Élodie Martin']);
  });
});

describe('the Messages text-size screen', () => {
  const screen = readFileSync(
    join('src', 'demo', 'messagesTextSize', 'MessagesTextSizeScreen.tsx'),
    'utf8',
  );

  it('ends its scroll with the list, its choices above the title', () => {
    expect(screen.indexOf('{children}')).toBeLessThan(screen.indexOf('{body}'));
  });
});
