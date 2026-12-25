// @vitest-environment jsdom
import { type Account, ApiError, type OpenedDoorCode } from '@soirely/api-client';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { dropChallenge, nextAfterSignIn, resumeAfterCode } from '../challenge.ts';
import { SignInSecondFactor } from '../steps/SignInSecondFactor.tsx';
import { Redeem } from './Redeem.tsx';

const moves = vi.hoisted(() => [] as unknown[]);
const api = vi.hoisted(() => ({
  openDoorCode: vi.fn(),
  redeemDoorCode: vi.fn(),
  sendDoorCodeSignIn: vi.fn(),
  verifyTwoFactor: vi.fn(),
}));
const seen = vi.hoisted(() => ({
  leave: (_: unknown): void => undefined,
  verify: async (_: unknown): Promise<string> => '',
  pass: (_: string): void => undefined,
  back: (): void => undefined,
}));

vi.mock('expo-router', () => ({
  router: {
    push: (to: unknown) => void moves.push(['push', to]),
    replace: (to: unknown) => void moves.push(['replace', to]),
    dismiss: (count: number) => void moves.push(['dismiss', count]),
    back: () => void moves.push('back'),
    canGoBack: () => true,
    canDismiss: () => true,
  },
  Redirect: ({ href }: { href: string }) => <p>redirected {href}</p>,
  useIsFocused: () => true,
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { name?: string }) =>
      options?.name == null ? key : `${key} ${options.name}`,
  }),
}));
vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock('expo-secure-store', () => ({ isAvailableAsync: async () => false }));
vi.mock('../api.ts', () => ({ api, meAtLaunch: async () => ({ error: null, ended: true }) }));
vi.mock('../accountLanguage.ts', () => ({ followAccount: async () => {} }));
vi.mock('../i18n/index.ts', () => ({ currentLocale: () => 'en', dateLocale: () => 'en-GB' }));
vi.mock('../passkey.ts', () => ({ passkeysHere: () => false, askPasskey: vi.fn() }));
vi.mock('../providerSignIn.ts', () => ({ codePassed: (signedIn: unknown) => signedIn }));
vi.mock('../signedIn.ts', () => ({ reloadSignedIn: async () => {}, signOutThen: vi.fn() }));
vi.mock('../layout/useLayout.ts', () => ({ useAccessibilitySizes: () => false }));
vi.mock('../steps/PasskeyStep.tsx', () => ({ PasskeyStep: () => null }));
vi.mock('../steps/leaveTimedOutSignIn.ts', () => ({ leaveTimedOutSignIn: vi.fn() }));
vi.mock('../steps/TwoFactorStep.tsx', () => ({
  TwoFactorStep: (step: {
    onVerify: typeof seen.verify;
    onPassed: typeof seen.pass;
    onBack: typeof seen.back;
  }) => {
    seen.verify = step.onVerify;
    seen.pass = step.onPassed;
    seen.back = step.onBack;

    return null;
  },
}));
vi.mock('../steps/StepScreen.tsx', () => ({
  NavBar: () => null,
  StepScreen: ({ children, foot }: { children: ReactNode; foot?: ReactNode }) => (
    <main>
      {children}
      {foot}
    </main>
  ),
}));
vi.mock('../steps/Lines.tsx', () => ({
  Heading: ({ title }: { title: string }) => <h1>{title}</h1>,
  Says: ({ words }: { words: string }) => <p>{words}</p>,
  stepTitle: () => ({}),
  useStepTitleSize: () => 28,
}));
vi.mock('../steps/InsideField.tsx', () => ({
  InsideField: ({
    defaultValue,
    onChangeText,
    testID,
  }: {
    defaultValue: string;
    onChangeText: (text: string) => void;
    testID: string;
  }) => (
    <input
      data-testid={testID}
      defaultValue={defaultValue}
      ref={(node) => {
        node?.addEventListener('typed', () => onChangeText(node.value));
      }}
    />
  ),
}));
vi.mock('./RedeemPhone.tsx', () => ({
  shownNumber: () => '',
  NumberFields: ({ number, onNumber }: { number?: string; onNumber: (typed: string) => void }) => (
    <input
      data-testid="number"
      defaultValue={number ?? ''}
      ref={(node) => {
        node?.addEventListener('typed', () => onNumber(node.value));
      }}
    />
  ),
  PhoneCodeScreen: ({ onLeave }: { onLeave: typeof seen.leave }) => {
    seen.leave = onLeave;

    return <p>phone code</p>;
  },
}));
vi.mock('./AdultConfirm.tsx', () => ({
  AdultConfirm: ({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) => (
    <button data-testid="adult" data-on={on} onClick={() => onChange(!on)} />
  ),
}));
vi.mock('./Buttons.tsx', () => {
  const Button = ({
    label,
    onPress,
    testID,
  }: {
    label: string;
    onPress: () => void;
    testID: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {label}
    </button>
  );

  return { PrimaryButton: Button, QuietButton: Button };
});
vi.mock('./FieldsAboveSend.tsx', () => ({
  FieldsAboveSend: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useStatusInView: vi.fn(),
}));
vi.mock('./Screen.tsx', () => ({
  AnswerInView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SETTLED_MS: 0,
}));
vi.mock('./Text.tsx', () => ({
  Text: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));
vi.mock('./EventThumb.tsx', () => ({ EventThumb: () => null }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./Field.tsx', () => ({ focusChecked: vi.fn() }));
vi.mock('./CreateWalkWindow.tsx', () => ({ deviceNow: () => ({ country: 'PT' }) }));
vi.mock('./SingleSignOnContinue.tsx', () => ({ SingleSignOnContinue: () => null }));
vi.mock('./LegalLinks.tsx', () => ({ PrivacyLink: () => null }));
vi.mock('./ProviderSignIn.tsx', () => ({ ProviderButtons: () => null, failedOver: vi.fn() }));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: vi.fn() }));
vi.mock('./StatusMark.tsx', () => ({ ShapeMark: () => null }));
vi.mock('./SummaryRows.tsx', () => ({ TextAction: () => null }));
vi.mock('./keyboardWatch.ts', () => ({ putKeysAway: vi.fn() }));
vi.mock('./screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));

const CODE = 'K7P2QX9M';
const OPENED: OpenedDoorCode = {
  role: 'can_check_in',
  jobLabel: 'Bar and drinks',
  event: {
    id: '0193a5c2-0000-7000-8000-000000000001',
    name: 'Owambe',
    startsAt: '2026-11-14T15:00:00+00:00',
    endsAt: '2026-11-14T23:30:00+00:00',
    timeZone: 'Europe/Lisbon',
    organisation: 'Lumen Feiras',
    country: 'PT',
  },
  standing: null,
};
/** Its email still unproved, so an ordinary sign-in would land on Verify your email. */
const KEMI = {
  id: 'kemi',
  name: 'Kemi Okafor',
  verified: false,
  complete: true,
  emailAddresses: [],
  phoneNumbers: [],
} as unknown as Account;
const CHALLENGE = {
  kind: 'twoFactor' as const,
  challenge: 'c1',
  expiresAt: '2030-11-14T15:05:00+00:00',
  email: 'kemi.okafor@example.com',
  phone: null,
  factors: { app: true, passkeys: false },
};
const refusal = (status: number) =>
  new ApiError(
    { type: 'https://soirely.com/errors/door_code_invalid', title: 'No', status },
    new Response(null, { status }),
  );

let door: Root;
let steps: Root;
let doorPage: HTMLElement;
let stepsPage: HTMLElement;

const at = (testID: string) => doorPage.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const value = (testID: string) => (at(testID) as HTMLInputElement | null)?.value;

async function type(testID: string, words: string): Promise<void> {
  await act(async () => {
    const field = at(testID) as HTMLInputElement;
    field.value = words;
    field.dispatchEvent(new Event('typed'));
  });
}

async function press(testID: string): Promise<void> {
  await act(async () => at(testID)?.click());
}

/** From the link to the authenticator step, over the door code. */
async function toTwoFactor(recovery = false): Promise<void> {
  await act(async () => door.render(<Redeem code={CODE} />));
  await type('redeem.name.field', 'Kemi');
  await type('number', '914 220 365');
  await press('adult');
  await press('redeem.event.send');
  expect(doorPage.textContent).toContain('phone code');
  await act(async () =>
    seen.leave({ kind: 'signedIn', signedIn: { outcome: CHALLENGE, redeemed: null } }),
  );
  await act(async () => steps.render(<SignInSecondFactor recovery={recovery} />));
}

async function pass(factor: unknown = { code: '714302' }): Promise<void> {
  await act(async () => {
    seen.pass(await seen.verify(factor));
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  moves.length = 0;
  vi.resetAllMocks();
  api.openDoorCode.mockResolvedValue(OPENED);
  api.sendDoorCodeSignIn.mockResolvedValue({ handle: 'h1', cooldownSeconds: 60 });
  api.verifyTwoFactor.mockResolvedValue({ tokens: {}, account: KEMI, linked: false });
  doorPage = document.createElement('div');
  stepsPage = document.createElement('div');
  door = createRoot(doorPage);
  steps = createRoot(stepsPage);
});

afterEach(async () => {
  await act(async () => {
    door.unmount();
    steps.unmount();
  });
  dropChallenge();
});

it.each([
  ['an authenticator code', false, { code: '714302' }, 1],
  ['a recovery code', true, { recoveryCode: 'vtxp-rh7y' }, 2],
])(
  'after %s, goes back to the same door code to join as the account, with nothing joined yet (sc-209382)',
  async (_, recovery, factor, screens) => {
    await toTwoFactor(recovery);
    await pass(factor);

    expect(moves).toEqual([
      ['push', '/sign-in-code'],
      ['dismiss', screens],
    ]);
    expect(api.openDoorCode.mock.calls).toEqual([[CODE], [CODE]]);
    expect(at('redeem.joinAs')?.textContent).toBe('redeem.joinAs Kemi Okafor');
    expect(at('redeem.joinAs.signOut')).not.toBeNull();
    expect(at('adult')).toBeNull();
    expect(api.redeemDoorCode).not.toHaveBeenCalled();
  },
);

it('keeps the name and the number under the authenticator step, the 18+ box clear, for Back', async () => {
  await toTwoFactor();

  expect(value('redeem.name.field')).toBe('Kemi');
  expect(value('number')).toBe('914 220 365');
  expect(at('adult')?.dataset.on).toBe('false');

  act(() => seen.back());
  expect(moves).toEqual([['push', '/sign-in-code'], 'back']);

  await press('redeem.event.send');
  expect(api.sendDoorCodeSignIn).toHaveBeenCalledTimes(1);
});

it('stays on the step after a wrong code, and still goes back to the door code after the right one', async () => {
  await toTwoFactor();
  api.verifyTwoFactor.mockRejectedValueOnce(refusal(422));

  await expect(seen.verify({ code: '000000' })).rejects.toBeInstanceOf(ApiError);
  expect(moves).toEqual([['push', '/sign-in-code']]);

  await pass();
  expect(at('redeem.joinAs')).not.toBeNull();
});

it('refuses a code stopped during two-factor on Enter a door code, the code kept', async () => {
  await toTwoFactor();
  api.openDoorCode.mockRejectedValueOnce(refusal(404));
  await pass();

  expect(value('redeem.enter.code')).toBe(CODE);
  expect(doorPage.textContent).toContain('redeem.line.refused');
  expect(at('redeem.joinAs')).toBeNull();
});

it('refuses a code stopped once Join as shows, and keeps Join as and Sign out', async () => {
  await toTwoFactor();
  await pass();
  api.redeemDoorCode.mockRejectedValueOnce(refusal(404));
  await press('redeem.joinAs');

  expect(doorPage.textContent).toContain('redeem.refused');
  expect(at('redeem.joinAs')).not.toBeNull();
  expect(at('redeem.joinAs.signOut')).not.toBeNull();
});

it('left by Back while the code was being checked, does not close the door code too', async () => {
  await toTwoFactor();
  const { pass: passed, verify } = seen;
  const next = await verify({ code: '714302' });
  await act(async () => steps.unmount());
  await act(async () => passed(next));

  expect(moves).toEqual([['push', '/sign-in-code']]);
  expect(at('redeem.joinAs')).not.toBeNull();
});

it('an ordinary sign-in begun after leaving two-factor does not go back to the door code', async () => {
  await toTwoFactor();
  await nextAfterSignIn(CHALLENGE);

  expect(await resumeAfterCode(KEMI)).toBeNull();
});
