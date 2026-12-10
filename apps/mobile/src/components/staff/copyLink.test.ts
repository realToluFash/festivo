import type { StaffEntry } from '@soirely/api-client';
import { init, t } from 'i18next';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../../i18n/locales/en.json';
import { copies, offersMark } from '../../kit/staffBriefing.ts';
import { copyDelivered } from './copyLink.ts';

const { setStringAsync } = vi.hoisted(() => ({
  setStringAsync: vi.fn<(text: string) => Promise<boolean>>(),
}));
vi.mock('expo-clipboard', () => ({ setStringAsync }));

beforeAll(() =>
  init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  }),
);

beforeEach(() => {
  setStringAsync.mockReset();
});

const url = 'https://soirely.test/s/abc123';
const answer = {
  url,
  staff: { id: 'st_1', fullName: 'Kunle Ajayi', link: 'copied' } as StaffEntry,
};

describe('copyDelivered', () => {
  it('holds the link in the field labelled for the person when the clipboard refuses', async () => {
    setStringAsync.mockImplementation(() => Promise.reject(new Error('refused')));

    const outcome = await copyDelivered(t, answer);

    expect(setStringAsync).toHaveBeenCalledWith(url);
    expect(outcome.held).toEqual({ label: 'Link for Kunle Ajayi', url });
    expect(outcome.said).toBe('The link could not be copied. Copy it from the link field.');
    expect(outcome.toast).toBeNull();
    expect(outcome.said).not.toBe('Link copied.');
    expect(outcome.staff.link).toBe('copied');
  });

  it('says the link was copied when the clipboard takes it', async () => {
    setStringAsync.mockResolvedValue(true);

    const outcome = await copyDelivered(t, answer);

    expect(outcome.held).toBeNull();
    expect(outcome.said).toBe('Link copied.');
    expect(outcome.toast).toBe('Link copied.');
    expect(outcome.staff.link).toBe('copied');
  });
});

describe("Copy a person's link, on the tablet and the phone (sc-95654, sc-138190)", () => {
  const copiedNow = { by: 'Ada Obi', at: '2026-11-30T06:30:00+01:00', marked: false };
  const row = (briefing: StaffEntry['briefing']) => ({
    url,
    staff: {
      id: 'st_2',
      fullName: 'Kemi Bello',
      mobile: '+2348012345678',
      contactsErased: false,
      briefing,
      briefingCopy: copiedNow,
    } as StaffEntry,
  });

  const source = (file: string) => readFileSync(join('src', 'components', 'staff', file), 'utf8');

  it('copies through the same clipboard step as the link screen, and draws what it holds', () => {
    const copying = source('BriefingCopy.tsx');

    expect(copying).toContain('copyDelivered(t, answer)');
    expect(copying).not.toContain('setStringAsync');
    expect(copying).toContain('<Field label={heldHere.label}>');
    expect(copying).toContain('value={heldHere.url}');
    expect(copying).toContain('editable={false}');
    expect(source('BriefingPanel.tsx')).not.toContain('setStringAsync');
  });

  it("gives a changed row on the roster its own Copy link, sharing the list's copy", () => {
    const roster = source('StaffRosterList.tsx');

    expect(roster).toContain("const changed = entry.briefing === 'changed';");
    expect(roster).toContain('{changed && offersCopy(entry, acts, copying) && (');
    expect(roster).toContain('<CopyOutcomeLines one={entry} state={copying} />');
    expect(roster).toContain('copying={copying}');
  });

  it.each(['none', 'changed'] as const)(
    'holds the link and offers Mark as sent when the clipboard refuses, on a %s row',
    async (briefing) => {
      setStringAsync.mockImplementation(() => Promise.reject(new Error('refused')));

      const outcome = await copyDelivered(t, row(briefing));

      expect(outcome.held).toEqual({ label: 'Link for Kemi Bello', url });
      expect(outcome.said).toBe('The link could not be copied. Copy it from the link field.');
      expect(outcome.said).not.toBe('Link copied.');
      expect(outcome.toast).toBeNull();
      expect(outcome.staff.briefingCopy).toEqual(copiedNow);
      expect(copies(outcome.staff, true)).toBe(true);
      expect(offersMark(outcome.staff)).toBe(true);
    },
  );
});
