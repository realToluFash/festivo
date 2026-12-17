import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { GUESTS_STATES, areaStart, draftNoticeOf, eventOf } from './GuestsModel.ts';

const notice = readFileSync(join('src', 'demo', 'guests', 'DraftNotice.tsx'), 'utf8');
const screen = readFileSync(join('src', 'demo', 'guests', 'GuestsScreen.tsx'), 'utf8');
const fr = (
  JSON.parse(readFileSync(join('src', 'i18n', 'locales', 'fr.json'), 'utf8')) as {
    eventLive: Record<string, string>;
  }
).eventLive;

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
  });

  it('keeps the circle and its sentence on a row of their own, the sentence taking what is left', () => {
    expect(notice).toMatch(
      /<View style=\{\[styles\.says, !stacked && styles\.saysBeside\]\}>\s*<View style=\{stacked && styles\.markTop\}>\s*<GlyphMark mark=\{tokens\.marks\.notStarted\} \/>/u,
    );
    expect(notice).toContain('line: { flex: 1, minWidth: 0 },');
    expect(notice).toContain('saysBeside: { flexGrow: 1, flexShrink: 1, flexBasis: 180 },');
  });

  it('puts Make live under the sentence from the accessibility sizes, the circle by the first line', () => {
    expect(notice).toContain('const stacked = atAccessibilitySizes(fontScale);');
    expect(notice).toContain("stacked: { flexDirection: 'column', alignItems: 'stretch' },");
    expect(notice).toContain("markTop: { alignSelf: 'flex-start', marginTop: tokens.spaceXxs },");
    expect(notice).toContain('grow={stacked}');
  });

  it('draws the notice above the loading rows, with Invités as the French title', () => {
    expect(screen).toMatch(
      /\{draftNotice != null && phase === 'loading' && \(\s*<DraftNotice locale=\{draftNotice\.locale\} onMakeLive=\{onMakeLive\} \/>\s*\)\}\s*\{phase === 'loading' \? \(/u,
    );
    expect(screen).toContain("i18n.getFixedT('fr')('eventNav.guests')");
  });
});
