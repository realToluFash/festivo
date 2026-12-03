import type { TimeZoneOption } from '@soirely/api-client';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from './api.ts';
import { setLanguage } from './i18n/index.ts';
import { zoneWords } from './routes/app/events/messagesLater.ts';
import { startZoneCities, usePickerZoneCity, useZoneCity } from './zoneCities.ts';

const LISBON: Record<string, string> = { en: 'Lisbon', es: 'Lisboa', fr: 'Lisbonne', pt: 'Lisboa' };

function Line({ seen }: { seen: string[] }) {
  seen.push(zoneWords(useZoneCity('Europe/Lisbon'), '2026-11-05T09:00:00Z', true));

  return null;
}

function Said() {
  const zone = useZoneCity('Europe/Lisbon');

  return <p lang={zone.lang}>{zoneWords(zone, '2026-11-05T09:00:00Z', true)}</p>;
}

describe('the event’s city after a language change (sc-120018)', () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.useRealTimers();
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

  it('keeps the line wholly in the language it has the city in while the new list is slow or refused', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let refuse = true;
    vi.spyOn(api, 'timezones').mockImplementation(async (language = 'en') => {
      if (language === 'es' && refuse) throw new Error('503');

      return [{ id: 'Europe/Lisbon', city: LISBON[language] }] as TimeZoneOption[];
    });
    await setLanguage('en');
    await startZoneCities();
    const seen: string[] = [];
    render(<Line seen={seen} />);

    await act(async () => {
      await setLanguage('es');
    });
    expect(seen.at(-1)).toBe('Lisbon time');

    refuse = false;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });

    expect(seen.at(-1)).toBe('hora de Lisboa');
    expect(seen.filter((one) => one !== 'Lisbon time' && one !== 'hora de Lisboa')).toEqual([]);
  });

  it('declares the line’s own language while it differs from the screen’s, and drops it once they match', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let refuse = true;
    vi.spyOn(api, 'timezones').mockImplementation(async (language = 'en') => {
      if (language === 'pt' && refuse) throw new Error('503');

      return [{ id: 'Europe/Lisbon', city: LISBON[language] }] as TimeZoneOption[];
    });
    await setLanguage('en');
    await startZoneCities();
    const { container } = render(<Said />);
    expect(container.querySelector('p')?.hasAttribute('lang')).toBe(false);

    await act(async () => {
      await setLanguage('pt');
    });
    expect(container.querySelector('p')?.textContent).toBe('Lisbon time');
    expect(container.querySelector('p')?.getAttribute('lang')).toBe('en');

    refuse = false;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });

    expect(container.querySelector('p')?.textContent).toContain('Lisboa');
    expect(container.querySelector('p')?.hasAttribute('lang')).toBe(false);
  });
});

describe('Organisation General’s zone picker (sc-122966)', () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await setLanguage(null);
  });

  function Row({ seen }: { seen: string[] }) {
    seen.push(usePickerZoneCity()('America/New_York'));

    return null;
  }

  it('names the city as Account does in Portuguese, and by IANA in Spanish', async () => {
    const NEW_YORK: Record<string, string> = { es: 'Nueva York', pt: 'Nova Iorque' };
    vi.spyOn(api, 'timezones').mockImplementation(
      async (language = 'en') =>
        [{ id: 'America/New_York', city: NEW_YORK[language] ?? 'New York' }] as TimeZoneOption[],
    );
    const seen: string[] = [];

    await setLanguage('pt');
    const { unmount } = render(<Row seen={seen} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(seen.at(-1)).toBe('Nova Iorque');
    unmount();

    await setLanguage('es');
    render(<Row seen={seen} />);
    expect(seen.at(-1)).toBe('New York');
  });
});
