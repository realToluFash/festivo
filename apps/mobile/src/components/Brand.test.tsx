import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';

import { Brand } from './Brand.tsx';
import { SidebarEventCard, SidebarHead } from './TodaySidebar.tsx';

const native = vi.hoisted(() => ({ os: 'android', views: [] as Record<string, unknown>[] }));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return native.os;
    },
  },
  Pressable: () => null,
  ScrollView: () => null,
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, ...props }: { children?: React.ReactNode }) => {
    native.views.push(props);
    return props['importantForAccessibility' as keyof typeof props] === 'no-hide-descendants' ? (
      <div data-hidden>{children}</div>
    ) : (
      children
    );
  },
}));
vi.mock('react-native-svg', () => ({ default: () => null, G: () => null, Path: () => null }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({}) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../layout/useWindowDimensions.ts', () => ({ useWindowDimensions: () => ({}) }));
vi.mock('../layout/useLayout.ts', () => ({ useNameLines: () => 1 }));
vi.mock('../kit/eventsList.ts', () => ({ cardTags: () => [{ word: 'Happening now' }] }));
vi.mock('./Text.tsx', () => ({
  Text: ({ children }: { children?: React.ReactNode }) => children,
}));
vi.mock('./EventMesh.tsx', () => ({ EventMesh: () => null, eventColour: () => '' }));
vi.mock('./EventThumb.tsx', () => ({ EventThumb: () => null }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./TodayCover.tsx', () => ({ SETTINGS_ID: {} }));
vi.mock('./Initials.tsx', () => ({ Initials: () => null }));
vi.mock('./OrgPill.tsx', () => ({ OrgPill: () => null }));
vi.mock('./sideFit.tsx', () => ({ useSideFit: () => ({}) }));
vi.mock('./todayShell.ts', () => ({ useTodayShell: () => ({ search: false }) }));

beforeEach(() => {
  native.os = 'android';
  native.views = [];
});

function logoIn(node: React.ReactNode) {
  renderToStaticMarkup(node);
  return native.views.find((props) => props['accessibilityLabel'] === 'app.name');
}

it("leaves the sidebar's logo to TalkBack and out of Android's Tab order", () => {
  const logo = logoIn(<SidebarHead org={false} />);

  expect(logo).toMatchObject({ screenReaderFocusable: true });
  expect(logo).not.toHaveProperty('accessible');
});

it("keeps the sidebar's logo for VoiceOver", () => {
  native.os = 'ios';

  expect(logoIn(<SidebarHead org={false} />)).toMatchObject({ accessible: true });
});

it('leaves the logo elsewhere as it was', () => {
  expect(logoIn(<Brand height={24} />)).toMatchObject({ accessible: true });
});

function drawCard() {
  const event = { name: 'Owambe' } as unknown as Parameters<typeof SidebarEventCard>[0]['event'];
  const drawn = renderToStaticMarkup(<SidebarEventCard event={event} now={new Date(0)} />);
  const card = native.views.find((props) => props['testID'] === 'event.side.card');

  return { drawn, card };
}

it("leaves the sidebar's event card, which opens nothing, to TalkBack too", () => {
  const { card } = drawCard();

  expect(card).toMatchObject({ screenReaderFocusable: true });
  expect(card).not.toHaveProperty('accessible');
});

it("says the sidebar's event card once, its drawn name and status hidden (sc-223578)", () => {
  const { drawn, card } = drawCard();

  expect(card).toMatchObject({ accessibilityLabel: 'Owambe. Happening now' });
  expect(drawn).toBe('<div data-hidden="true">OwambeHappening now</div>');
});
