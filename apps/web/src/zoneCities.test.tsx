import type { TimeZoneOption } from '@soirely/api-client';
import { act, render } from '@testing-library/react';
import { useTranslation } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from './api.ts';
import { setLanguage } from './i18n/index.ts';
import { zoneWords } from './routes/app/events/messagesLater.ts';
import { startZoneCities, useZoneCity } from './zoneCities.ts';

const LISBON: Record<string, string> = { en: 'Lisbon', fr: 'Lisbonne' };

function Line({ seen }: { seen: string[] }) {
  const { t } = useTranslation();
  const city = useZoneCity('Europe/Lisbon');
  seen.push(zoneWords(t, 'Europe/Lisbon', city, '2026-11-05T09:00:00Z', true));

  return null;
}

describe('the event’s city after a language change (sc-120018)', () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await setLanguage(null);
  });

  it('never shows the line in the new language with the old language’s city', async () => {
    let answer: () => void = () => {};
    vi.spyOn(api, 'timezones').mockImplementation(async (language = 'en') => {
      if (language === 'fr') await new Promise<void>((done) => (answer = done));

      return [{ id: 'Europe/Lisbon', city: LISBON[language] }] as TimeZoneOption[];
    });
    await setLanguage('en');
    await startZoneCities();
    const seen: string[] = [];
    render(<Line seen={seen} />);
    expect(seen.at(-1)).toBe('Lisbon time');

    const changing = setLanguage('fr');
    await act(async () => {
      answer();
      await changing;
    });

    expect(api.timezones).toHaveBeenCalledWith('fr');
    expect(seen.at(-1)).toBe('heure de Lisbonne');
    expect(seen).not.toContain('heure de Lisbon');
  });
});
