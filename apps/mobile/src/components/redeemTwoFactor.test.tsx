// @vitest-environment jsdom
import { type Account, ApiError, type OpenedDoorCode } from '@soirely/api-client';
import { act, type ReactNode, useInsertionEffect, useSyncExternalStore } from 'react';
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
interface CodeScreen {
  onVerify: (factor: unknown) => Promise<string>;
  onPassed: (next: string) => void;
  onBack: () => void;
  onOtherWay: () => void;
  onLostBoth: () => void;
}
const seen = vi.hoisted(() => ({
  leave: (_: unknown): void => undefined,
  codes: {} as Record<'app' | 'recovery', CodeScreen>,
}));
/** The root stack, the door code opened over Welcome. */
const stack = vi.hoisted(() => {
  const drawn = new Set<() => void>();
  let routes: { key: string; name: string }[] = [];
  let committed: typeof routes = [];
  let made = 0;
  const show = (next: typeof routes) => {
    routes = next;
    for (const draw of drawn) draw();
  };
  const route = (name: string) => ({ key: `${name}-${++made}`, name });

  return {
    routes: () => routes,
    commit: (shown: typeof routes) => {
      committed = shown;
    },
    /** As expo-router answers: a screen's own first draw comes before the stack that holds it is committed. */
    state: () => ({ routes: committed, index: committed.length - 1 }),
    names: () => routes.map(({ name }) => name),
    open: (...names: string[]) => show(names.map(route)),
    push: (href: string) => show([...routes, route(href.slice(1))]),
    pop: (count = 1) => show(routes.slice(0, Math.max(1, routes.length - count))),
    watch: (draw: () => void) => {
      drawn.add(draw);
      return () => void drawn.delete(draw);
    },
  };
});
const navigation = vi.hoisted(() => ({ getState: stack.state }));
const headings = vi.hoisted(() => [] as { title: string; answer: unknown }[]);

vi.mock('expo-router', () => ({
  router: {
    push: (to: string) => {
      moves.push(['push', to]);
      stack.push(to);
    },
    replace: (to: unknown) => void moves.push(['replace', to]),
    dismiss: (count: number) => {
      moves.push(['dismiss', count]);
      stack.pop(count);
    },
    back: () => {
      moves.push('back');
      stack.pop();
    },
    canGoBack: () => stack.routes().length > 1,
    canDismiss: () => stack.routes().length > 1,
  },
  Redirect: ({ href }: { href: string }) => <p>redirected {href}</p>,
  useIsFocused: () => useSyncExternalStore(stack.watch, () => stack.names().at(-1) === DOOR),
  useNavigation: () => navigation,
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
  TwoFactorStep: ({ mode, ...screen }: CodeScreen & { mode: 'app' | 'recovery' }) => {
    seen.codes[mode] = screen;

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
  Heading: ({ title, answer }: { title: string; answer?: unknown }) => {
    headings.push({ title, answer });

    return <h1>{title}</h1>;
  },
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

const DOOR = 'd/[code]';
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

/** The code screens the stack holds, each drawn while it is there. */
function CodeScreens() {
  const routes = useSyncExternalStore(stack.watch, stack.routes);
  useInsertionEffect(() => stack.commit(routes), [routes]);

  return routes.map(({ key, name }) =>
    name === 'sign-in-code' || name === 'sign-in-recovery' ? (
      <SignInSecondFactor key={key} recovery={name === 'sign-in-recovery'} />
    ) : null,
  );
}

/** From the link to the authenticator step, over the door code. */
async function toTwoFactor(): Promise<void> {
  await act(async () => {
    door.render(<Redeem code={CODE} />);
    steps.render(<CodeScreens />);
  });
  await type('redeem.name.field', 'Kemi');
  await type('number', '914 220 365');
  await press('adult');
  await press('redeem.event.send');
  expect(doorPage.textContent).toContain('phone code');
  await act(async () =>
    seen.leave({ kind: 'signedIn', signedIn: { outcome: CHALLENGE, redeemed: null } }),
  );
}

/** The code sent from a screen, and what that screen does once it is taken, however late. */
async function check(mode: 'app' | 'recovery'): Promise<() => Promise<void>> {
  const { onVerify, onPassed } = seen.codes[mode];
  const next = await act(async () =>
    onVerify(mode === 'app' ? { code: '714302' } : { recoveryCode: 'vtxp-rh7y' }),
  );

  return () => act(async () => onPassed(next));
}

async function pass(mode: 'app' | 'recovery' = 'app'): Promise<void> {
  const taken = await check(mode);
  await taken();
}

function expectJoinAs(): void {
  expect(stack.names().at(-1)).toBe(DOOR);
  expect(at('redeem.joinAs')?.textContent).toBe('redeem.joinAs Kemi Okafor');
  expect(at('redeem.joinAs.signOut')).not.toBeNull();
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  moves.length = 0;
  headings.length = 0;
  stack.open('welcome', DOOR);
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

it.each(['app', 'recovery'] as const)(
  'after a code on the %s screen, goes back to the same door code to join as the account, with nothing joined yet (sc-209382)',
  async (mode) => {
    await toTwoFactor();
    if (mode === 'recovery') await act(async () => seen.codes.app.onOtherWay());
    await pass(mode);

    expectJoinAs();
    expect(stack.names()).toEqual(['welcome', DOOR]);
    expect(api.openDoorCode.mock.calls).toEqual([[CODE], [CODE]]);
    expect(at('adult')).toBeNull();
    expect(api.redeemDoorCode).not.toHaveBeenCalled();
  },
);

it('keeps the name and the number under the authenticator step, the 18+ box clear, for Back', async () => {
  await toTwoFactor();

  expect(value('redeem.name.field')).toBe('Kemi');
  expect(value('number')).toBe('914 220 365');
  expect(at('adult')?.dataset.on).toBe('false');

  act(() => seen.codes.app.onBack());
  expect(moves).toEqual([['push', '/sign-in-code'], 'back']);

  await press('redeem.event.send');
  expect(api.sendDoorCodeSignIn).toHaveBeenCalledTimes(1);
});

it('stays on the step after a wrong code, and still goes back to the door code after the right one', async () => {
  await toTwoFactor();
  api.verifyTwoFactor.mockRejectedValueOnce(refusal(422));

  await expect(seen.codes.app.onVerify({ code: '000000' })).rejects.toBeInstanceOf(ApiError);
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

it('keeps the same field, and so its focus and the keys, when a code typed there is refused', async () => {
  await act(async () => door.render(<Redeem code="" />));
  const field = at('redeem.enter.code');
  await type('redeem.enter.code', CODE);

  for (const [status, said] of [
    [404, 'redeem.line.refused'],
    [500, 'redeem.line.failed'],
  ] as const) {
    api.openDoorCode.mockRejectedValueOnce(refusal(status));
    await press('redeem.enter.continue');

    expect(doorPage.textContent).toContain(said);
    expect(at('redeem.enter.code')).toBe(field);
    expect(value('redeem.enter.code')).toBe(CODE);
  }

  await type('redeem.enter.code', 'K7P2QX9N');
  expect(doorPage.textContent).not.toContain('redeem.line');

  await press('redeem.enter.continue');
  expect(api.openDoorCode).toHaveBeenLastCalledWith('K7P2QX9N');
  expect(at('redeem.name.field')).not.toBeNull();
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

it.each([
  ['over Welcome', ['welcome', DOOR]],
  ['opened alone from a link', [DOOR]],
])('left by Back while the code was being checked, keeps the door code %s', async (_, under) => {
  stack.open(...under);
  await toTwoFactor();
  const taken = await check('app');
  await act(async () => seen.codes.app.onBack());
  await taken();

  expect(stack.names()).toEqual(under);
  expect(moves).toEqual([['push', '/sign-in-code'], 'back']);
  expectJoinAs();
});

it('closes Enter your code too when Back leaves the recovery code while it is being checked', async () => {
  await toTwoFactor();
  await act(async () => seen.codes.app.onOtherWay());
  const taken = await check('recovery');
  await act(async () => seen.codes.recovery.onBack());
  expect(stack.names().at(-1)).toBe('sign-in-code');
  await taken();

  expect(stack.names()).toEqual(['welcome', DOOR]);
  expectJoinAs();
});

it.each([
  ['a recovery code', 'onOtherWay', 'sign-in-recovery'],
  ['the lost-both link', 'onLostBoth', 'lost-two-factor'],
] as const)(
  'closes both code screens when %s is opened while the authenticator code is being checked',
  async (_, way, over) => {
    await toTwoFactor();
    const taken = await check('app');
    await act(async () => seen.codes.app[way]());
    expect(stack.names().at(-1)).toBe(over);
    await taken();

    expect(stack.names()).toEqual(['welcome', DOOR]);
    expectJoinAs();
  },
);

it('moves the screen reader to the event only once the door code is in front', async () => {
  await toTwoFactor();
  const answers = () => headings.filter(({ title }) => title === 'Owambe').map((h) => h.answer);
  expect(answers().at(-1)).toBeUndefined();

  headings.length = 0;
  const taken = await check('app');
  expect(answers().filter((answer) => answer !== undefined)).toEqual([]);

  await taken();
  expect(answers().at(-1)).toMatchObject({ kind: 'event', code: CODE });
});

it('an ordinary sign-in begun after leaving two-factor does not go back to the door code', async () => {
  await toTwoFactor();
  await nextAfterSignIn(CHALLENGE);

  expect(await resumeAfterCode(KEMI)).toBeNull();
});
