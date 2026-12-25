import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { GUESTS_STATES, areaStart, draftNoticeOf, eventOf, guestsHeaderIn } from './GuestsModel.ts';

const notice = readFileSync(join('src', 'demo', 'guests', 'DraftNotice.tsx'), 'utf8');
const screen = readFileSync(join('src', 'demo', 'guests', 'GuestsScreen.tsx'), 'utf8');
const list = readFileSync(join('src', 'demo', 'guests', 'GuestsList.tsx'), 'utf8');
const frJson = JSON.parse(readFileSync(join('src', 'i18n', 'locales', 'fr.json'), 'utf8')) as {
  eventLive: Record<string, string>;
  guestList: Record<string, unknown>;
};
const fr = frJson.eventLive;

describe('a Draft’s notice while the list loads (sc-185025)', () => {
  it('opens on the Draft’s own sample with the list loading, in English and in French', () => {
    expect(GUESTS_STATES).toContain('draftLoading');
    expect(GUESTS_STATES).toContain('draftLoadingFr');
    expect(draftNoticeOf('draftLoading')).toEqual({ locale: 'en' });
    expect(draftNoticeOf('draftLoadingFr')).toEqual({ locale: 'fr' });
    expect(draftNoticeOf('draft')).toBeNull();
    expect(eventOf('draftLoadingFr')).toBe(eventOf('draft'));
    expect(areaStart('draftLoadingFr').phase).toBe('loading');
  });

  it('says the app’s own words, so « Vous ne pourrez inviter personne » is fr.json’s', () => {
    expect(fr['guestsBlocked']).toMatch(/^Vous ne pourrez inviter personne/u);
    expect(notice).toContain("t('eventLive.guestsBlocked')");
    expect(notice).toContain("t('eventLive.makeLive')");
    expect(notice).toContain('i18n.getFixedT(locale)');
    expect(notice).toContain('draftRowLayout(fontScale)');
  });

  it('draws the notice above the loading rows and above the failed list, with Invités as the French title', () => {
    expect(draftNoticeOf('draftFailedFr')).toEqual({ locale: 'fr' });
    expect(areaStart('draftFailedFr').phase).toBe('failed');
    expect(eventOf('draftFailedFr')).toBe(eventOf('draft'));
    expect(screen).toMatch(
      /\{draftNotice != null && phase !== 'ok' && \(\s*<DraftNotice locale=\{draftNotice\.locale\} onMakeLive=\{onMakeLive\} \/>\s*\)\}\s*\{phase === 'loading' \? \(/u,
    );
    expect(guestsHeaderIn('en', 'en', draftNoticeOf('draftFailedFr')!.locale).header).toBe('fr');
    expect(screen).toMatch(/titleRow\.locale,\s*draftNotice\?\.locale \?\? null,\s*\);/u);
    expect(screen).toContain("i18n.getFixedT(headerIn.header)('eventNav.guests')");
  });

  it('writes the French failed list in fr.json’s words, as the product does', () => {
    expect(frJson.guestList['loadFailed']).toMatch(/^Nous n’avons pas pu charger les invités/u);
    expect(list).toContain("fr('guestList.loadFailed')");
    expect(list).toContain("fr('guestList.loadFailedLine')");
    expect(screen).toContain("locale={draftNotice?.locale === 'fr' ? 'fr' : undefined}");
  });
});
