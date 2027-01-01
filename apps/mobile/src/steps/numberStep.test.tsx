// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Phone from '../../app/phone.tsx';
import { api } from '../api.ts';
import { signOutHere } from '../signedIn.ts';
import { skipPhone } from './skipPhone.ts';

type Child = { children?: ReactNode };
type Side = { label: string; onPress: () => void } | null;

const route = vi.hoisted(() => ({
  params: {} as { from?: string },
  options: [] as { gestureEnabled?: boolean }[],
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (sheet: unknown) => sheet },
  View: ({ children }: Child) => <div>{children}</div>,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('expo-localization', () => ({
  getLocales: () => [{ regionCode: 'NG', languageTag: 'en-NG' }],
}));
vi.mock('expo-router', () => ({
  Redirect: () => null,
  router: { push: vi.fn(), replace: vi.fn() },
  Stack: {
    Screen: ({ options }: { options: { gestureEnabled?: boolean } }) => {
      route.options.push(options);
      return null;
    },
  },
  useLocalSearchParams: () => route.params,
}));
vi.mock('../api.ts', () => ({ api: { me: vi.fn() } }));
vi.mock('../signedIn.ts', () => ({ signOutHere: vi.fn() }));
vi.mock('./skipPhone.ts', () => ({ skipPhone: vi.fn(async () => {}) }));
vi.mock('./StepScreen.tsx', () => ({
  StepScreen: ({ nav, children }: Child & { nav: ReactNode }) => (
    <div>
      {nav}
      {children}
    </div>
  ),
  NavBar: ({ left, right }: { left: Side | 'back'; right: Side }) => (
    <nav>
      {[left, right].map((side) =>
        side == null || side === 'back' ? null : (
          <button key={side.label} onClick={side.onPress}>
            {side.label}
          </button>
        ),
      )}
    </nav>
  ),
}));
vi.mock('./InsideField.tsx', () => ({ InsideField: () => null }));
vi.mock('./Lines.tsx', () => ({ Heading: () => null, Plain: () => null, Says: () => null }));
vi.mock('../components/AuthFrame.tsx', () => ({
  AuthFrame: ({ children }: Child) => <div>{children}</div>,
  AuthHeading: () => null,
}));
vi.mock('../components/Buttons.tsx', () => ({
  PrimaryButton: () => null,
  QuietButton: () => null,
}));
vi.mock('../components/CountryPicker.tsx', () => ({ CountryPicker: () => null }));
vi.mock('../components/Field.tsx', () => ({}));
vi.mock('../components/Notice.tsx', () => ({ Notice: () => null }));
vi.mock('../components/PhoneEntry.tsx', () => ({ PhoneEntry: () => null }));
vi.mock('../components/ReadOut.tsx', () => ({ useSendingWords: () => async () => {} }));
vi.mock('../components/Screen.tsx', () => ({
  AboveKeyboardView: ({ children }: Child) => <div>{children}</div>,
  AnswerInView: ({ children }: Child) => <div>{children}</div>,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const host = document.createElement('div');
let root: ReturnType<typeof createRoot>;

const open = async (params: { from?: string }) => {
  route.params = params;
  await act(async () => root.render(<Phone />));
};
const words = () => [...host.querySelectorAll('nav button')].map((button) => button.textContent);

beforeEach(() => {
  root = createRoot(host);
  route.options.length = 0;
  vi.mocked(api.me).mockResolvedValue({ phoneNumbers: [], providers: [] } as never);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.clearAllMocks();
});

it('says Sign out on the left of Your mobile number and Skip on the right, with the back swipe off', async () => {
  await open({ from: 'onboarding' });

  expect(words()).toEqual(['steps.signOut', 'steps.skip']);
  expect(route.options.at(-1)).toEqual({ gestureEnabled: false });
});

it('signs out from the left, saving nothing', async () => {
  await open({ from: 'onboarding' });
  await act(async () => host.querySelector<HTMLElement>('nav button')?.click());

  expect(signOutHere).toHaveBeenCalledOnce();
  expect(skipPhone).not.toHaveBeenCalled();
});

it('keeps the back swipe on Change your mobile number, which has a page to go back to', async () => {
  await open({});

  expect(words()).toEqual([]);
  expect(route.options).toEqual([]);
});
