import type { TimeZoneOption } from '@soirely/api-client';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from './api.ts';
import { setLanguage } from './i18n/index.ts';
import { usePickerZoneCity } from './zoneCities.ts';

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
