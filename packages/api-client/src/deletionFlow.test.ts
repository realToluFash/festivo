import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AccountDeletionRead } from './accountDeletion.ts';
import {
  type DeletionApi,
  DeletionFlow,
  type DeletionState,
  type DeletionWiring,
  deletionStart,
  deletionWay,
} from './deletionFlow.ts';
import { deletionView } from './deletionView.ts';
import { ProviderCancelled } from './oauth.ts';
import { ApiError, ApiUnreachableError, type Problem } from './problem.ts';

const NOW = new Date('2027-01-17T12:00:00Z');
const PROOF = { proof: 'p1', expiresAt: '2027-01-17T12:05:00Z' };
const RECEIPT = {
  by: '2027-02-16',
  contact: 'f•••@ire.events',
  canTell: true,
  apple: 'not_linked',
  terms: true,
} as const;
const ORG = {
  id: 'org-1',
  name: 'Ire Events',
  events: 4,
  guests: 512,
  members: 8,
  canTransfer: true,
};

function account(more: Partial<AccountDeletionRead> = {}): AccountDeletionRead {
  return {
    ways: { password: true, providers: [], sso: null, phone: null, email: 'folake@ire.events' },
    twoFactor: null,
    contact: 'f•••@ire.events',
    canTell: true,
    apple: 'not_linked',
    member: true,
    leads: false,
    terms: true,
    organisations: [],
    ...more,
  };
}

function refusal(code: string, more: Partial<Problem> = {}, retryAfter?: string): ApiError {
  return new ApiError(
    { type: `https://soirely.com/errors/${code}`, title: code, status: 409, ...more },
    retryAfter == null
      ? undefined
      : new Response(null, { status: 429, headers: { 'Retry-After': retryAfter } }),
  );
}

function fakes() {
  return {
    accountDeletion: vi.fn<DeletionApi['accountDeletion']>().mockResolvedValue(account()),
    sendDeletionCode: vi
      .fn<DeletionApi['sendDeletionCode']>()
      .mockResolvedValue({ handle: 'h1', cooldownSeconds: 60 }),
    proveDeletion: vi.fn<DeletionApi['proveDeletion']>().mockResolvedValue(PROOF),
    confirmDeletionWithApple: vi
      .fn<DeletionApi['confirmDeletionWithApple']>()
      .mockResolvedValue(undefined),
    forgetDeletionApple: vi.fn<DeletionApi['forgetDeletionApple']>().mockResolvedValue(undefined),
    deleteAccount: vi.fn<DeletionApi['deleteAccount']>().mockResolvedValue(RECEIPT),
    deletionReceipt: vi.fn<DeletionApi['deletionReceipt']>().mockResolvedValue(null),
    sendPublicDeletionCode: vi
      .fn<DeletionApi['sendPublicDeletionCode']>()
      .mockResolvedValue({ handle: 'h2', cooldownSeconds: 60 }),
    startPublicDeletion: vi.fn<DeletionApi['startPublicDeletion']>().mockResolvedValue({
      accessToken: 'only-deletes',
      expiresAt: '2027-01-17T12:30:00Z',
      proof: PROOF.proof,
      proofExpiresAt: PROOF.expiresAt,
    }),
    publicDeletionPasskeyOptions: vi.fn<DeletionApi['publicDeletionPasskeyOptions']>(),
    passPublicDeletionFactor: vi.fn<DeletionApi['passPublicDeletionFactor']>(),
    phoneSignInOpening: vi.fn<DeletionApi['phoneSignInOpening']>().mockResolvedValue({
      cooldownSeconds: 60,
      codeState: 'live',
      route: 'whatsapp',
      textAvailable: true,
      whatsAppFailed: false,
    }),
    resendPhoneSignIn: vi.fn<DeletionApi['resendPhoneSignIn']>().mockResolvedValue(60),
    textPhoneSignInInstead: vi
      .fn<DeletionApi['textPhoneSignInInstead']>()
      .mockResolvedValue(undefined),
    passkeyOptions: vi.fn<DeletionApi['passkeyOptions']>().mockResolvedValue({}),
    startSettingPassword: vi.fn<DeletionApi['startSettingPassword']>().mockResolvedValue(60),
    passPasswordCode: vi.fn<DeletionApi['passPasswordCode']>().mockResolvedValue('step-up'),
    setPassword: vi.fn<DeletionApi['setPassword']>().mockResolvedValue(undefined),
  };
}

function made(open = false, start: DeletionState = deletionStart(open)) {
  const api = fakes();
  const wiring = {
    api,
    as: vi.fn<DeletionWiring['as']>(() => api),
    provider: vi.fn<DeletionWiring['provider']>().mockResolvedValue({ idToken: 'id', nonce: 'n' }),
    sso: vi.fn<DeletionWiring['sso']>().mockResolvedValue({ handle: 's', codeVerifier: 'v' }),
    passkeys: true,
    passkey: vi.fn<DeletionWiring['passkey']>().mockResolvedValue({ id: 'key' }),
    accepted: vi.fn<DeletionWiring['accepted']>(),
  };

  return { api, wiring, flow: new DeletionFlow(wiring, start) };
}

const keys = (flow: DeletionFlow) => {
  const view = deletionView(flow.state(), true);

  return [view.title.key, view.notice?.title.key ?? null];
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe('deleting an account from inside it', () => {
  it('goes from the password to the last question to the receipt, and signs this client out', async () => {
    const { flow, api, wiring } = made();
    await flow.begin();
    expect(keys(flow)).toEqual(['prove', null]);

    await flow.press('continue', { password: 'right' });
    expect(api.proveDeletion).toHaveBeenCalledWith({ password: 'right' }, undefined);
    expect(keys(flow)).toEqual(['confirm', null]);

    await flow.press('continue');
    expect(api.deleteAccount).toHaveBeenCalledWith('p1', false);
    expect(keys(flow)).toEqual(['receipt', null]);
    expect(wiring.accepted).toHaveBeenCalledOnce();
  });

  it('stops the only owner until each organisation is settled', async () => {
    const { flow, api } = made();
    api.accountDeletion.mockResolvedValue(account({ organisations: [ORG] }));
    await flow.begin();
    expect(keys(flow)).toEqual(['organisation', null]);

    await flow.press('continue');
    expect(flow.state().step).toMatchObject({ at: 'orgs', missed: 'org-1' });

    api.accountDeletion.mockResolvedValue(account());
    flow.settled('org-1', 'transferred');
    expect(flow.state().owned).toMatchObject([{ id: 'org-1', done: 'transferred' }]);
    await flow.press('continue');
    expect(flow.state().step.at).toBe('prove');
  });

  it('goes back to the organisations when they became an only owner at the last moment', async () => {
    const { flow, api } = made();
    await flow.begin();
    await flow.press('continue', { password: 'right' });
    api.accountDeletion.mockResolvedValue(account({ organisations: [ORG] }));
    api.deleteAccount.mockRejectedValue(refusal('ownership_first'));
    await flow.press('continue');

    expect(keys(flow)).toEqual(['organisation', 'late']);
  });

  it('says a wrong password on its field, and leaves everything as it was', async () => {
    const { flow, api } = made();
    api.proveDeletion.mockRejectedValue(refusal('invalid_credentials'));
    await flow.begin();
    await flow.press('continue', { password: 'wrong' });

    expect(deletionView(flow.state(), true).fields[0]?.error).toEqual({ key: 'passwordWrong' });
    expect(api.deleteAccount).not.toHaveBeenCalled();
  });

  it('asks again once the proof has run out', async () => {
    const { flow, api } = made();
    await flow.begin();
    await flow.press('continue', { password: 'right' });
    api.deleteAccount.mockRejectedValue(refusal('proof_required'));
    await flow.press('continue');

    expect(keys(flow)).toEqual(['prove', 'proofExpired']);
  });

  it('finds the receipt by its proof when the answer was lost', async () => {
    const { flow, api } = made();
    await flow.begin();
    await flow.press('continue', { password: 'right' });
    api.deleteAccount.mockRejectedValue(new ApiUnreachableError());
    await flow.press('continue');
    expect(keys(flow)).toEqual(['confirm', 'offline']);

    api.deletionReceipt.mockResolvedValue(RECEIPT);
    await flow.press('continue');
    expect(keys(flow)).toEqual(['receipt', null]);
  });

  it('asks for the second factor, a passkey first where there is one', async () => {
    const { flow, api } = made();
    api.proveDeletion.mockRejectedValueOnce(
      refusal('two_factor_required', {
        pendingProof: 'waiting',
        factors: { app: true, passkeys: true },
      }),
    );
    await flow.begin();
    await flow.press('continue', { password: 'right' });
    expect(keys(flow)).toEqual(['passkey', null]);

    await flow.press('useCode');
    await flow.press('continue', { code: '482913' });
    expect(api.proveDeletion).toHaveBeenLastCalledWith(
      { pendingProof: 'waiting' },
      { code: '482913' },
    );
    expect(flow.state().step.at).toBe('confirm');
  });

  it('asks for Apple after a password, and takes "can’t use it" for an answer', async () => {
    const { flow, api } = made();
    api.accountDeletion.mockResolvedValue(account({ apple: 'needed' }));
    await flow.begin();
    await flow.press('continue', { password: 'right' });
    expect(keys(flow)).toEqual(['apple', null]);

    api.confirmDeletionWithApple.mockRejectedValue(refusal('invalid_credentials'));
    await flow.press('continue');
    expect(keys(flow)).toEqual(['apple', 'otherApple']);

    await flow.press('cantApple');
    await flow.press('continue');
    await flow.press('continue');
    expect(api.deleteAccount).toHaveBeenCalledWith('p1', true);
  });

  it('forgets Apple’s authorisation when they keep the account', async () => {
    const { flow, api } = made();
    api.accountDeletion.mockResolvedValue(account({ apple: 'confirmed' }));
    await flow.begin();
    flow.leave();

    expect(api.forgetDeletionApple).toHaveBeenCalledOnce();
  });

  it('says when Google was closed, and moves nothing', async () => {
    const { flow, api, wiring } = made();
    api.accountDeletion.mockResolvedValue(
      account({
        ways: { password: false, providers: ['google'], sso: null, phone: null, email: null },
      }),
    );
    wiring.provider.mockRejectedValue(new ProviderCancelled());
    await flow.begin();
    await flow.press('continue');

    expect(keys(flow)).toEqual(['prove', 'tripClosed']);
    expect(api.proveDeletion).not.toHaveBeenCalled();
  });

  it('sets a password first when nothing signs them in any more', async () => {
    const { flow, api } = made();
    api.accountDeletion.mockResolvedValue(
      account({ ways: { password: false, providers: [], sso: null, phone: null, email: 'a@b.c' } }),
    );
    await flow.begin();
    expect(keys(flow)).toEqual(['prove', 'ssoGone']);
    await flow.press('continue');
    await flow.press('continue', { code: '482913', newPassword: 'short' });
    expect(flow.state().step).toMatchObject({ at: 'setPassword', password: 'short' });

    api.accountDeletion.mockResolvedValue(account());
    await flow.press('continue', { code: '482913', newPassword: 'a long enough one' });
    expect(api.setPassword).toHaveBeenCalledWith('a long enough one', 'step-up');
    expect(keys(flow)).toEqual(['prove', null]);
  });
});

describe('a code to a phone', () => {
  const PHONE = account({
    ways: { password: false, providers: [], sso: null, phone: '+44 ••• ••• 3456', email: null },
    member: false,
    terms: false,
  });

  it('counts the wait down, follows the code to a text, and sends another only after', async () => {
    const { flow, api } = made();
    api.accountDeletion.mockResolvedValue(PHONE);
    await flow.begin();
    const stop = flow.start();
    await flow.press('continue');
    await vi.advanceTimersByTimeAsync(0);
    expect(keys(flow)).toEqual(['code_titleWhatsApp', null]);
    await flow.press('sendNew');
    expect(api.resendPhoneSignIn).not.toHaveBeenCalled();

    api.phoneSignInOpening.mockResolvedValue({
      cooldownSeconds: 0,
      codeState: 'live',
      route: 'sms_fallback',
      textAvailable: true,
      whatsAppFailed: false,
    });
    await vi.advanceTimersByTimeAsync(5000);
    expect(keys(flow)).toEqual(['code_titleText', null]);
    await flow.press('sendNew');
    expect(api.resendPhoneSignIn).toHaveBeenCalledWith('h1');
    stop();
  });

  it('keeps the host’s line only for somebody who never accepted the Terms', async () => {
    const { flow, api } = made();
    api.accountDeletion.mockResolvedValue(PHONE);
    await flow.begin();
    await flow.press('continue');
    await flow.press('continue', { code: '48291' });
    expect(deletionView(flow.state(), true).fields[0]?.error).toEqual({ key: 'codeShort' });
    await flow.press('continue', { code: '482913' });

    expect(deletionView(flow.state(), true).lines).toEqual([{ key: 'keptStaff' }]);
  });
});

describe('the public page', () => {
  it('signs in to the deletion alone, and proves before the organisations', async () => {
    const { flow, api, wiring } = made(true);
    api.accountDeletion.mockResolvedValue(account({ organisations: [ORG] }));
    await flow.press('signIn');
    await flow.press('continue', { email: ' folake@ire.events ', password: 'right' });

    expect(api.startPublicDeletion).toHaveBeenCalledWith({
      email: 'folake@ire.events',
      password: 'right',
    });
    expect(wiring.as).toHaveBeenCalledWith('only-deletes');
    expect(flow.state().step.at).toBe('orgs');
    expect(flow.proof()).toBe('p1');

    api.accountDeletion.mockResolvedValue(account());
    flow.settled('org-1', 'deleted');
    await flow.press('continue');
    expect(flow.state().step.at).toBe('confirm');
  });

  it('says a number signs nobody in only after its code was right', async () => {
    const { flow, api } = made(true);
    await flow.press('useNumber');
    await flow.sendTo('GB', '7400 123456', '+44 ••• ••• 3456');
    expect(flow.state().step.at).toBe('code');
    api.startPublicDeletion.mockRejectedValue(refusal('no_such_account'));
    await flow.press('continue', { code: '482913' });

    expect(flow.state().step).toEqual({ at: 'unknown', what: 'number' });
  });

  it('sends somebody whose organisation asks for its own sign-in there', async () => {
    const { flow, api, wiring } = made(true);
    api.startPublicDeletion.mockRejectedValueOnce(
      refusal('sso_sign_in_required', {
        organisation: 'Ire Events',
        provider: 'Okta',
        email: 'ade@ire.events',
      }),
    );
    await flow.press('signIn');
    await flow.press('continue', { email: 'ade@ire.events', password: 'x' });
    expect(keys(flow)).toEqual(['elsewhere', null]);
    await flow.press('continue');

    expect(wiring.sso).toHaveBeenCalledWith('ade@ire.events', expect.anything());
    expect(flow.state().step.at).toBe('confirm');
  });

  it('tells somebody already being deleted the day, and nothing else', async () => {
    const { flow, api } = made(true);
    api.startPublicDeletion.mockRejectedValue(
      refusal('account_being_deleted', { by: '2027-02-16' }),
    );
    await flow.press('signIn');
    await flow.press('google');

    expect(deletionView(flow.state(), true).lines).toEqual([{ key: 'goneBy', day: '2027-02-16' }]);
  });

  it('carries on from a trip that left the page', async () => {
    const before = made(true);
    before.wiring.provider.mockReturnValue(new Promise(() => undefined));
    await before.flow.press('signIn');
    void before.flow.press('google');
    const [, kept] = before.wiring.provider.mock.calls[0] ?? [];
    if (kept == null) throw new Error('nothing was kept for the way back');

    const { flow } = made(true, { ...kept, busy: false });
    await flow.returned({ provider: 'google', signIn: { idToken: 'id', nonce: 'n' } });
    expect(flow.state().step.at).toBe('confirm');
  });

  it('starts again once its half hour is over', async () => {
    const { flow, api } = made(true);
    await flow.press('signIn');
    await flow.press('google');
    vi.setSystemTime(new Date('2027-01-17T12:31:00Z'));
    api.deleteAccount.mockRejectedValue(refusal('unauthenticated', { status: 401 }));
    await flow.press('continue');

    expect(keys(flow)).toEqual(['public.title', 'proofExpired']);
  });

  it('says too many codes on the number', async () => {
    const { flow, api } = made(true);
    api.sendPublicDeletionCode.mockRejectedValue(refusal('too_many_attempts', {}, '600'));
    await flow.press('useNumber');
    await flow.sendTo('GB', '7400123456', '+44');

    expect(flow.state().step).toEqual({ at: 'number', trouble: 'locked' });
  });
});

describe('the way an account confirms', () => {
  it('takes the password first, then the organisation’s, then a provider that is not Apple', () => {
    const ways = { password: false, sso: null, phone: null, email: null };
    expect(deletionWay(account({ ways: { ...ways, password: true, providers: ['apple'] } }))).toBe(
      'password',
    );
    expect(deletionWay(account({ ways: { ...ways, providers: ['apple', 'google'] } }))).toBe(
      'google',
    );
    expect(deletionWay(account({ ways: { ...ways, providers: ['apple'] } }))).toBe('apple');
    expect(
      deletionWay(
        account({
          ways: { ...ways, providers: ['google'], sso: { organisation: 'Ire', provider: 'Okta' } },
        }),
      ),
    ).toBe('sso');
  });
});
