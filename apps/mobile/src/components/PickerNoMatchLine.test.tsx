// @vitest-environment jsdom
import { act, type ReactNode, type Ref, useImperativeHandle } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PickerList } from './OrganisationPicker.tsx';
import { useReadOut } from './ReadOut.tsx';
import { ZonePickerList } from './ZoneLists.tsx';

const scrollToOffset = vi.hoisted(() => vi.fn());

vi.mock('react-native', () => ({
  FlatList: ({
    data,
    initialScrollIndex,
    ListEmptyComponent,
    automaticallyAdjustKeyboardInsets,
    ref,
  }: {
    data: { name?: string }[];
    initialScrollIndex?: number;
    ListEmptyComponent?: ReactNode;
    automaticallyAdjustKeyboardInsets?: boolean;
    ref?: Ref<unknown>;
  }) => {
    useImperativeHandle(ref, () => ({ scrollToOffset }));

    return (
      <div
        data-testid="results"
        data-initial-scroll-index={initialScrollIndex}
        data-keyboard-inset={automaticallyAdjustKeyboardInsets}
      >
        {data.length === 0 ? ListEmptyComponent : data.map(({ name }) => name).join(', ')}
      </div>
    );
  },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children?: ReactNode }) => children ?? null,
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, { typed }: { typed: string }) => `${key} ${typed}` }),
}));
vi.mock('../i18n/index.ts', () => ({ currentLocale: () => 'en' }));
vi.mock('../zoneCities.ts', () => ({ useNamedZones: vi.fn() }));
vi.mock('./Field.tsx', () => ({
  TextField: ({
    defaultValue,
    onChangeText,
  }: {
    defaultValue: string;
    onChangeText: (value: string) => void;
  }) => (
    <input
      defaultValue={defaultValue}
      onInput={(event) => onChangeText(event.currentTarget.value)}
    />
  ),
}));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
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

  it('replaces the scrollable results with the message', () => {
    const markup = renderToStaticMarkup(list());

    expect(markup).toContain(`<span>${message}</span>`);
    expect(markup).not.toContain('data-testid="results"');
  });

  it('passes the message and the raw query to the readout', () => {
    renderToStaticMarkup(list());

    expect(useReadOut).toHaveBeenCalledWith(message, { afterTyping: typed, quietAtMount: true });
  });
});

it('replaces the deep Country results with a visible line without remounting the search', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);

  try {
    act(() => {
      root.render(
        <PickerList
          field="countryCode"
          choices={[
            { code: 'AL', name: 'Albania' },
            { code: 'BR', name: 'Brazil' },
            { code: 'FR', name: 'France' },
            { code: 'NG', name: 'Nigeria' },
            { code: 'GB', name: 'United Kingdom' },
          ]}
          search="Search countries"
          testID="organisation.country"
          value="GB"
          onChoose={() => {}}
        />,
      );
    });

    const results = () => host.querySelector('[data-testid="results"]');
    expect(results()?.getAttribute('data-initial-scroll-index')).toBe('2');
    const input = host.querySelector('input')!;
    input.focus();
    const type = (value: string) => {
      act(() => {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    };

    type(typed);
    expect(results()).toBeNull();
    expect(host.textContent).toContain(countryMessage);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe(typed);

    type('Nigeria');
    expect(results()?.textContent).toBe('Nigeria');
    expect(results()?.hasAttribute('data-initial-scroll-index')).toBe(false);
    expect(host.textContent).not.toContain(countryMessage);
    expect(document.activeElement).toBe(input);
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

describe.each([
  [
    'Country',
    (wanted: string) => (
      <PickerList
        field="countryCode"
        choices={['Albania', 'Brazil', 'France', 'Nigeria', 'United Kingdom'].map((name) => ({
          code: name,
          name,
        }))}
        search="Search countries"
        startTyped={wanted}
        testID="organisation.country"
        value="United Kingdom"
        onChoose={() => {}}
      />
    ),
  ],
  [
    'Time zone',
    (wanted: string) => (
      <ZonePickerList
        rows={[{ id: 'Europe/Paris', title: 'Paris', line: null }]}
        search="Search time zones"
        typed={wanted}
        testID="organisation.timezone"
        value="Europe/London"
        onType={() => {}}
        onChoose={() => {}}
      />
    ),
  ],
] as const)('a matching search in the %s list', (name, list) => {
  it('goes to its first row, with no keyboard inset of its own to hide it under', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    scrollToOffset.mockClear();
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);

    try {
      act(() => root.render(list('')));
      const results = host.querySelector('[data-testid="results"]');
      expect(results?.getAttribute('data-keyboard-inset')).toBe('false');
      expect(scrollToOffset).not.toHaveBeenCalled();

      if (name === 'Country') {
        const input = host.querySelector('input')!;
        act(() => {
          input.value = 'France';
          input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        expect(results?.textContent).toBe('France');
      } else {
        act(() => root.render(list('Paris')));
      }

      expect(scrollToOffset).toHaveBeenCalledExactlyOnceWith({ offset: 0, animated: false });
    } finally {
      act(() => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    }
  });
});

it.each([
  ['countryCode', ['Albania', 'Brazil', 'France', 'Nigeria', 'Zambia']],
  ['currency', ['Angolan Kwanza', 'Euro', 'Mexican Peso', 'Nigerian Naira', 'Zambian Kwacha']],
] as const)(
  'goes to the first %s match once an unmatched search is deleted',
  (field, [first, ...others]) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const names = [first, ...others];
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);

    try {
      act(() =>
        root.render(
          <PickerList
            field={field}
            choices={names.map((name) => ({ code: name, name }))}
            search="Search"
            testID="organisation.picker"
            value={names[4]!}
            onChoose={() => {}}
          />,
        ),
      );
      const results = () => host.querySelector('[data-testid="results"]');
      const input = host.querySelector('input')!;
      const type = (value: string) =>
        act(() => {
          input.value = value;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        });

      type('zzqq');
      expect(results()).toBeNull();

      type('');
      expect(results()?.textContent).toBe(names.join(', '));
      expect(results()?.getAttribute('data-initial-scroll-index')).toBe('2');

      scrollToOffset.mockClear();
      type('an');
      expect(results()?.textContent?.startsWith(first)).toBe(true);
      expect(results()?.hasAttribute('data-initial-scroll-index')).toBe(false);
      expect(scrollToOffset).toHaveBeenCalledExactlyOnceWith({ offset: 0, animated: false });
    } finally {
      act(() => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    }
  },
);
