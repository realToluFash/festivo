import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PickerList } from './OrganisationPicker.tsx';
import { useReadOut } from './ReadOut.tsx';
import { ZonePickerList } from './ZoneLists.tsx';

vi.mock('react-native', () => ({
  FlatList: ({ data, ListEmptyComponent }: { data: unknown[]; ListEmptyComponent?: ReactNode }) =>
    data.length === 0 ? ListEmptyComponent : null,
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children?: ReactNode }) => children ?? null,
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, { typed }: { typed: string }) => `${key} ${typed}` }),
}));
vi.mock('../i18n/index.ts', () => ({ currentLocale: () => 'en' }));
vi.mock('../zoneCities.ts', () => ({ useNamedZones: vi.fn() }));
vi.mock('./Field.tsx', () => ({ TextField: () => null }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./keyboardWatch.ts', () => ({ LIFT: { adjustScrollInsets: false } }));
vi.mock('./RadioMark.tsx', () => ({ RadioMark: () => null }));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: vi.fn() }));
vi.mock('./Summary.tsx', () => ({
  Line: ({ text }: { text: string }) => <span>{text}</span>,
  Row: () => null,
  RowList: () => null,
}));

const typed = ' ZzQq ';
const countryMessage = 'orgGeneral.noCountryMatch ZzQq';
const zoneMessage = 'timeZone.noneMatch ZzQq';

function countryList() {
  return (
    <PickerList
      field="countryCode"
      choices={[{ code: 'NG', name: 'Nigeria' }]}
      search="Search countries"
      startTyped={typed}
      testID="organisation.country"
      value="NG"
      onChoose={() => {}}
    />
  );
}

function zoneList() {
  return (
    <ZonePickerList
      rows={[]}
      search="Search time zones"
      startTyped={typed}
      typed={typed}
      testID="organisation.timezone"
      value="Africa/Lagos"
      onType={() => {}}
      onChoose={() => {}}
    />
  );
}

describe.each([
  ['organisation choice list', countryList, countryMessage],
  ['organisation time zone list', zoneList, zoneMessage],
] as const)('an unmatched search in the %s', (_name, list, message) => {
  beforeEach(() => {
    vi.mocked(useReadOut).mockClear();
  });

  it('puts the message in the empty results area', () => {
    expect(renderToStaticMarkup(list())).toContain(`<span>${message}</span>`);
  });

  it('passes the message and the raw query to the readout', () => {
    renderToStaticMarkup(list());

    expect(useReadOut).toHaveBeenCalledWith(message, { afterTyping: typed, quietAtMount: true });
  });
});
