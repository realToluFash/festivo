import {
  FULL_REACH,
  type CodeReach,
  codeWording,
  lockLiftsAt,
  meetsPasswordLength,
  proofStands,
} from '@soirely/domain';

import type {
  AccountDeletionRead,
  AccountDeletionReceipt,
  DeletionOrganisation,
  DeletionSession,
} from './accountDeletion.ts';
import type {
  ApiClient,
  DeletionProofBy,
  DeletionSecond,
  HeldFactors,
  PasskeyAnswer,
  PasskeyOptions,
  PhoneCodeRoute,
  Provider,
  ProviderSignInAttempt,
  RecentProof,
} from './client.ts';
import { ProviderCancelled } from './oauth.ts';
import { ApiError, ApiUnreachableError } from './problem.ts';

const SECOND_MS = 1000;
const WATCH_EVERY = 5;
const CODE_LENGTH = 6;

export type DeletionWay = 'password' | Provider | 'sso' | 'phone' | 'setPassword';

export type DeletionTrouble =
  | 'blank'
  | 'wrong'
  | 'short'
  | 'locked'
  | 'closed'
  | 'failed'
  | 'other'
  | 'expired'
  | 'exhausted'
  | 'gone'
  | 'blocked'
  | 'offline';

export type OwnedOrganisation = DeletionOrganisation & { done: 'transferred' | 'deleted' | null };

export interface DeletionElsewhere {
  organisation: string;
  provider: string | null;
  providers: Provider[];
  email: string;
}

export type DeletionStep =
  | { at: 'orgs'; load: 'ready' | 'loading' | 'failed'; missed: string | null; late: boolean }
  | { at: 'prove'; trouble: DeletionTrouble | null; help: boolean }
  | {
      at: 'code';
      trouble: DeletionTrouble | null;
      route: PhoneCodeRoute | null;
      reach: CodeReach;
      wait: number;
    }
  | { at: 'second'; trouble: DeletionTrouble | null; key: boolean }
  | {
      at: 'setPassword';
      trouble: DeletionTrouble | null;
      password: 'blank' | 'short' | { said: string } | null;
    }
  | { at: 'apple'; trouble: DeletionTrouble | null }
  | { at: 'appleSteps' }
  | { at: 'confirm'; trouble: DeletionTrouble | null }
  | { at: 'receipt' }
  | { at: 'pending' }
  | { at: 'start' }
  | { at: 'signIn'; trouble: DeletionTrouble | null }
  | { at: 'number'; trouble: DeletionTrouble | null }
  | { at: 'unknown'; what: 'number' | Provider | 'sso' }
  | { at: 'elsewhere'; to: DeletionElsewhere; trouble: DeletionTrouble | null };

export interface DeletionState {
  open: boolean;
  step: DeletionStep;
  busy: boolean;
  /** One more with each answered press, so a client moves the focus again on each. */
  turn: number;
  account: AccountDeletionRead | null;
  owned: readonly OwnedOrganisation[];
  session: { token: string; expiresAt: string } | null;
  proof: RecentProof | null;
  pending: string | null;
  factors: HeldFactors | null;
  handle: string | null;
  number: string | null;
  lockedUntil: Date | null;
  withoutApple: boolean;
  receipt: AccountDeletionReceipt | null;
  goneBy: string | null;
}

export type DeletionAct =
  | 'continue'
  | 'help'
  | 'retry'
  | 'sendNew'
  | 'textInstead'
  | 'useCode'
  | 'useKey'
  | 'cantApple'
  | 'signIn'
  | 'useNumber'
  | 'back'
  | Provider;

export interface DeletionTyped {
  email?: string;
  password?: string;
  code?: string;
  newPassword?: string;
}

export type DeletionTrip =
  | { provider: Provider; signIn: ProviderSignInAttempt }
  | { sso: { handle: string; codeVerifier: string } }
  | { failed: 'closed' | 'failed' };

export type DeletionApi = Pick<
  ApiClient,
  | 'accountDeletion'
  | 'sendDeletionCode'
  | 'proveDeletion'
  | 'confirmDeletionWithApple'
  | 'forgetDeletionApple'
  | 'deleteAccount'
  | 'deletionReceipt'
  | 'sendPublicDeletionCode'
  | 'startPublicDeletion'
  | 'publicDeletionPasskeyOptions'
  | 'passPublicDeletionFactor'
  | 'phoneSignInOpening'
  | 'resendPhoneSignIn'
  | 'textPhoneSignInInstead'
  | 'passkeyOptions'
  | 'startSettingPassword'
  | 'passPasswordCode'
  | 'setPassword'
>;

export interface DeletionWiring {
  api: DeletionApi;
  as: (token: string) => DeletionApi;
  /** Never answers in a browser, which leaves the page: `state` is what to come back to, through `returned`. */
  provider: (provider: Provider, state: DeletionState) => Promise<ProviderSignInAttempt>;
  sso: (email: string, state: DeletionState) => Promise<{ handle: string; codeVerifier: string }>;
  passkeys: boolean;
  passkey: (options: PasskeyOptions) => Promise<PasskeyAnswer | null>;
  accepted: () => void;
}

const ORGS = { at: 'orgs', load: 'ready', missed: null, late: false } as const;

export function deletionStart(open: boolean): DeletionState {
  return {
    open,
    step: open ? { at: 'start' } : { ...ORGS, load: 'loading' },
    busy: false,
    turn: 0,
    account: null,
    owned: [],
    session: null,
    proof: null,
    pending: null,
    factors: null,
    handle: null,
    number: null,
    lockedUntil: null,
    withoutApple: false,
    receipt: null,
    goneBy: null,
  };
}

export function deletionWay({ ways }: AccountDeletionRead): DeletionWay {
  if (ways.password) return 'password';
  if (ways.sso != null) return 'sso';
  // Not Apple while there is another: somebody who cannot use that Apple Account still has a way.
  const provider = ways.providers.find((one) => one !== 'apple') ?? ways.providers[0];

  return provider ?? (ways.phone == null ? 'setPassword' : 'phone');
}

export function toSettle(owned: readonly OwnedOrganisation[]): readonly OwnedOrganisation[] {
  return owned.filter((one) => one.done == null);
}

/** Without a password to type into a transfer, the proof comes first and the transfer uses it, so nobody makes the same trip twice. */
function provesFirst(state: DeletionState): boolean {
  return state.open || (state.account != null && deletionWay(state.account) !== 'password');
}

function merged(
  held: readonly OwnedOrganisation[],
  read: readonly DeletionOrganisation[],
): OwnedOrganisation[] {
  const kept = held.flatMap((one): OwnedOrganisation[] => {
    const now = read.find((each) => each.id === one.id);
    if (now != null) return [{ ...now, done: null }];

    return one.done == null ? [] : [one];
  });

  return [
    ...kept,
    ...read
      .filter((one) => !held.some((each) => each.id === one.id))
      .map((one) => ({ ...one, done: null })),
  ];
}

const is = (error: unknown, code: string): boolean => error instanceof ApiError && error.is(code);

/** One account's deletion, step by step, the same in the app and on the web; each client draws it and makes the trips. */
export class DeletionFlow {
  private readonly listeners = new Set<() => void>();
  private left = false;

  constructor(
    private readonly wiring: DeletionWiring,
    private now: DeletionState,
  ) {}

  readonly state = (): DeletionState => this.now;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  };

  start(): () => void {
    let beats = 0;
    const timer = setInterval(() => {
      const { step, handle } = this.now;
      if (step.at !== 'code') return;
      beats += 1;
      if (step.wait > 0) this.set({ step: { ...step, wait: step.wait - 1 } });
      if (handle != null && beats % WATCH_EVERY === 0 && codeWording(step.route, step.reach).watch)
        void this.follow(handle);
    }, SECOND_MS);

    return () => clearInterval(timer);
  }

  async begin(): Promise<void> {
    await this.run(async () => {
      await this.read();
      this.arrive();
    }, this.unread);
  }

  leave(): void {
    this.left = true;
    if (this.now.account?.apple === 'confirmed' && this.now.receipt == null)
      void this.api.forgetDeletionApple().catch(() => undefined);
  }

  restored(): void {
    this.set({ busy: false });
  }

  expired(): void {
    this.toProve('expired');
  }

  settled(id: string, how: 'transferred' | 'deleted'): void {
    this.go(ORGS, {
      owned: this.now.owned.map((one) => (one.id === id ? { ...one, done: how } : one)),
    });
  }

  proof(): string | null {
    const { proof } = this.now;

    return proof != null && proofStands(proof.expiresAt) ? proof.proof : null;
  }

  async sendTo(country: string, number: string, masked: string): Promise<void> {
    await this.run(
      async () => {
        const { handle, cooldownSeconds } = await this.wiring.api.sendPublicDeletionCode(
          country,
          number,
        );
        this.toCode(handle, cooldownSeconds, { number: masked });
      },
      (error) => this.go({ at: 'number', trouble: this.trouble(error, 'short') }),
    );
  }

  async throughSingleSignOn(email: string): Promise<void> {
    await this.trip(async () => ({ sso: await this.wiring.sso(email, this.now) }));
  }

  async returned(trip: DeletionTrip): Promise<void> {
    if ('failed' in trip) {
      this.stay(trip.failed);
      return;
    }
    await this.run(() => this.take(trip), this.tripRefused(trip));
  }

  async press(act: DeletionAct, typed: DeletionTyped = {}): Promise<void> {
    const { step } = this.now;
    if (this.now.busy) return;
    switch (act) {
      case 'help':
        if (step.at === 'prove') this.set({ step: { ...step, help: !step.help } });
        return;
      case 'useCode':
      case 'useKey':
        this.go({ at: 'second', trouble: null, key: act === 'useKey' });
        return;
      case 'cantApple':
        this.go({ at: 'appleSteps' });
        return;
      case 'signIn':
        this.go({ at: 'signIn', trouble: null });
        return;
      case 'useNumber':
        this.go({ at: 'number', trouble: null });
        return;
      case 'back':
        this.go({ at: 'start' });
        return;
      case 'google':
      case 'apple':
        await this.trip(() => this.fromProvider(act));
        return;
      case 'retry':
        this.set({ step: { ...ORGS, load: 'loading' } });
        await this.run(async () => {
          await this.read();
          if (this.proof() == null) this.arrive();
          else this.carryOn();
        }, this.unread);
        return;
      case 'sendNew':
        await this.sendNew();
        return;
      case 'textInstead':
        await this.textInstead();
        return;
      case 'continue':
        await this.carry(step, typed);
    }
  }

  private async carry(step: DeletionStep, typed: DeletionTyped): Promise<void> {
    switch (step.at) {
      case 'orgs':
        await this.organisationsSettled(step);
        return;
      case 'signIn':
        await this.run(
          () => this.take({ email: (typed.email ?? '').trim(), password: typed.password ?? '' }),
          (error) => this.refused(error, (trouble) => this.go({ at: 'signIn', trouble }), 'wrong'),
        );
        return;
      case 'prove':
        await this.prove(step, typed);
        return;
      case 'code':
        await this.checkCode(step, typed.code ?? '');
        return;
      case 'second':
        await this.passSecond(step, typed.code ?? '');
        return;
      case 'setPassword':
        await this.choosePassword(typed);
        return;
      case 'apple':
        await this.trip(() => this.fromProvider('apple'));
        return;
      case 'appleSteps':
        this.go({ at: 'confirm', trouble: null }, { withoutApple: true });
        return;
      case 'confirm':
        await this.accept();
        return;
      case 'elsewhere':
        await this.throughSingleSignOn(step.to.email);
        return;
      default:
    }
  }

  private async organisationsSettled(step: Extract<DeletionStep, { at: 'orgs' }>): Promise<void> {
    await this.run(async () => {
      await this.read();
      const [first] = toSettle(this.now.owned);
      if (first != null) this.go({ ...step, load: 'ready', missed: first.id });
      else if (this.proof() == null) this.toProve(this.now.proof == null ? null : 'expired');
      else this.carryOn();
    }, this.unread);
  }

  private async prove(
    step: Extract<DeletionStep, { at: 'prove' }>,
    { password = '' }: DeletionTyped,
  ): Promise<void> {
    const { account } = this.now;
    if (account == null) return;
    const way = deletionWay(account);
    const stay = (trouble: DeletionTrouble) => this.go({ ...step, trouble });

    if (way === 'password') {
      if (password === '') stay('blank');
      else
        await this.run(
          () => this.take({ password }),
          (error) => this.refused(error, stay, 'wrong'),
        );
    } else if (way === 'phone')
      await this.run(
        async () => {
          const { handle, cooldownSeconds } = await this.api.sendDeletionCode();
          this.toCode(handle, cooldownSeconds);
        },
        (error) =>
          this.refused(
            error,
            (trouble) => stay(is(error, 'phone_code_undeliverable') ? 'blocked' : trouble),
            'failed',
          ),
      );
    else if (way === 'setPassword') await this.sendPasswordCode();
    else if (way === 'sso') await this.throughSingleSignOn(account.ways.email ?? '');
    else await this.trip(() => this.fromProvider(way));
  }

  private async checkCode(
    step: Extract<DeletionStep, { at: 'code' }>,
    typed: string,
  ): Promise<void> {
    const { handle } = this.now;
    if (handle == null) return;
    if (step.trouble === 'expired' || step.trouble === 'exhausted') {
      await this.sendNew();
      return;
    }
    const code = typed.trim();
    const stay = (trouble: DeletionTrouble) => {
      const { step: held } = this.now;
      this.go({ ...(held.at === 'code' ? held : step), trouble });
    };
    if (code === '') stay('blank');
    else if (!/^\d+$/u.test(code) || code.length !== CODE_LENGTH) stay('short');
    else
      await this.run(
        () => this.take({ phone: { handle, code } }),
        (error) => {
          if (is(error, 'no_such_account')) this.go({ at: 'unknown', what: 'number' });
          else this.refused(error, stay, 'other');
        },
      );
  }

  private async sendNew(): Promise<void> {
    const { step, handle } = this.now;
    if (step.at === 'setPassword') {
      await this.sendPasswordCode();
      return;
    }
    if (step.at !== 'code' || handle == null || step.wait > 0) return;
    await this.run(
      async () => {
        const wait = await this.wiring.api.resendPhoneSignIn(handle);
        this.go({ ...step, trouble: null, wait, reach: { ...step.reach, whatsAppFailed: false } });
        void this.follow(handle);
      },
      (error) => {
        const wait = retryAfter(error);
        // Its handle outlived its own life: only a code to a number asked for again can follow.
        if (is(error, 'verification_code_expired')) this.askAgain();
        else if (wait != null) this.go({ ...step, trouble: null, wait });
        else
          this.go({
            ...step,
            trouble: is(error, 'phone_code_undeliverable') ? 'blocked' : unanswered(error),
          });
      },
    );
  }

  private askAgain(): void {
    if (this.now.open) this.go({ at: 'number', trouble: null });
    else this.toProve(null);
  }

  private async textInstead(): Promise<void> {
    const { step, handle } = this.now;
    if (step.at !== 'code' || handle == null) return;
    await this.run(
      async () => {
        await this.wiring.api.textPhoneSignInInstead(handle);
        this.go({ ...step, trouble: null, route: 'sms_chosen' });
      },
      (error) =>
        this.go(
          is(error, 'phone_code_undeliverable')
            ? { ...step, trouble: 'blocked', reach: { ...step.reach, textAvailable: false } }
            : { ...step, trouble: unanswered(error) },
        ),
    );
  }

  private async passSecond(
    step: Extract<DeletionStep, { at: 'second' }>,
    typed: string,
  ): Promise<void> {
    const { pending, open, session } = this.now;
    const stay = (trouble: DeletionTrouble | null) => this.go({ ...step, trouble });
    if (pending == null) return;
    if (!step.key && typed.trim() === '') {
      stay('blank');
      return;
    }
    await this.run(
      async () => {
        let second: DeletionSecond = { code: typed.trim() };
        if (step.key) {
          const options =
            open && session == null
              ? await this.wiring.api.publicDeletionPasskeyOptions(pending)
              : await this.api.passkeyOptions('proof');
          const passkey = await this.wiring.passkey(options);
          if (passkey == null) {
            stay(null);
            return;
          }
          second = { passkey };
        }
        await this.take({ pendingProof: pending }, second);
      },
      (error) => {
        if (error instanceof ApiError)
          this.set({ pending: error.problem.pendingProof ?? this.now.pending });
        if (is(error, 'proof_required')) this.lapsed();
        else this.refused(error, stay, 'wrong');
      },
    );
  }

  private async sendPasswordCode(): Promise<void> {
    await this.run(
      async () => {
        await this.api.startSettingPassword();
        this.go({ at: 'setPassword', trouble: null, password: null });
      },
      (error) => {
        if (retryAfter(error) != null)
          this.go({ at: 'setPassword', trouble: null, password: null });
        else this.stay(unanswered(error));
      },
    );
  }

  private async choosePassword({ code = '', newPassword = '' }: DeletionTyped): Promise<void> {
    const { step } = this.now;
    if (step.at !== 'setPassword') return;
    if (step.trouble === 'expired') {
      await this.sendPasswordCode();
      return;
    }
    const digits = code.trim();
    const trouble = digits === '' ? 'blank' : /^\d{6}$/u.test(digits) ? null : 'short';
    const password =
      newPassword === '' ? 'blank' : meetsPasswordLength(newPassword) ? null : 'short';
    if (trouble != null || password != null) {
      this.go({ at: 'setPassword', trouble, password });
      return;
    }
    await this.run(
      async () => {
        await this.api.setPassword(newPassword, await this.api.passPasswordCode(digits));
        await this.read();
        this.toProve(null);
      },
      (error) => {
        const said =
          error instanceof ApiError
            ? error.problem.violations?.find((one) => one.propertyPath === 'newPassword')?.message
            : undefined;
        this.go({
          at: 'setPassword',
          trouble:
            said != null
              ? null
              : is(error, 'verification_code_invalid')
                ? 'wrong'
                : is(error, 'verification_code_expired') || is(error, 'verification_code_exhausted')
                  ? 'expired'
                  : unanswered(error),
          password: said == null ? null : { said },
        });
      },
    );
  }

  private async accept(): Promise<void> {
    const { proof, withoutApple } = this.now;
    if (proof == null) {
      this.toProve(null);
      return;
    }
    await this.run(
      async () => this.done(await this.api.deleteAccount(proof.proof, withoutApple)),
      async (error) => {
        if (is(error, 'proof_required')) this.toProve('expired');
        else if (is(error, 'ownership_first')) await this.soleOwnerAgain();
        else if (is(error, 'apple_confirmation_required')) this.go({ at: 'apple', trouble: null });
        else await this.lostAnswer(error, proof.proof);
      },
    );
  }

  /** Accepting ends the session it was sent with, so an answer that never came is asked for by its proof. */
  private async lostAnswer(error: unknown, proof: string): Promise<void> {
    try {
      const receipt = await this.wiring.api.deletionReceipt(proof);
      if (receipt != null) {
        this.done(receipt);
        return;
      }
      if (error instanceof ApiError && error.status === 401) this.lapsed();
      else this.go({ at: 'confirm', trouble: unanswered(error) });
    } catch (unread) {
      this.go({ at: 'confirm', trouble: unanswered(unread) });
    }
  }

  private async soleOwnerAgain(): Promise<void> {
    try {
      await this.read();
      this.go({ ...ORGS, late: true });
    } catch {
      this.unread();
    }
  }

  private done(receipt: AccountDeletionReceipt): void {
    this.go({ at: 'receipt' }, { receipt, proof: null, session: null });
    this.wiring.accepted();
  }

  private async take(
    by: DeletionProofBy | Exclude<DeletionTrip, { failed: string }>,
    second?: DeletionSecond,
  ): Promise<void> {
    const { open, session, step } = this.now;
    if (step.at === 'apple' && 'provider' in by) {
      await this.api.confirmDeletionWithApple(by.signIn);
      await this.proved();
      return;
    }
    if (open && session == null) {
      const started: DeletionSession =
        'pendingProof' in by && second != null
          ? await this.wiring.api.passPublicDeletionFactor(by.pendingProof, second)
          : await this.wiring.api.startPublicDeletion(by);
      this.set({
        session: { token: started.accessToken, expiresAt: started.expiresAt },
        proof: { proof: started.proof, expiresAt: started.proofExpiresAt },
      });
    } else this.set({ proof: await this.api.proveDeletion(by, second) });
    this.set({ pending: null });
    await this.proved();
  }

  private async proved(): Promise<void> {
    try {
      await this.read();
      this.carryOn();
    } catch {
      this.unread();
    }
  }

  private carryOn(): void {
    const { account, owned, withoutApple } = this.now;
    if (toSettle(owned).length > 0) this.go(ORGS);
    else if (account?.apple === 'needed' && !withoutApple) this.go({ at: 'apple', trouble: null });
    else this.go({ at: 'confirm', trouble: null });
  }

  private arrive(): void {
    if (toSettle(this.now.owned).length > 0 && !provesFirst(this.now)) this.go(ORGS);
    else this.toProve(null);
  }

  private toProve(trouble: DeletionTrouble | null): void {
    const { account } = this.now;
    const gone = account != null && deletionWay(account) === 'setPassword';
    this.go(
      { at: 'prove', trouble: trouble ?? (gone ? 'gone' : null), help: false },
      { proof: null, pending: null },
    );
  }

  private toCode(handle: string, wait: number, more: Partial<DeletionState> = {}): void {
    this.go(
      { at: 'code', trouble: null, route: 'whatsapp', reach: FULL_REACH, wait },
      { handle, ...more },
    );
    void this.follow(handle);
  }

  private async follow(handle: string): Promise<void> {
    const opening = await this.wiring.api.phoneSignInOpening(handle).catch(() => null);
    const { step } = this.now;
    if (opening == null || step.at !== 'code' || this.now.handle !== handle) return;
    const { cooldownSeconds, codeState, route, textAvailable, whatsAppFailed } = opening;
    this.set({
      step: {
        ...step,
        route,
        wait: cooldownSeconds,
        reach: { textAvailable, whatsAppFailed },
        trouble: step.trouble ?? (codeState === 'live' ? null : codeState),
      },
    });
  }

  private async fromProvider(provider: Provider): Promise<DeletionTrip> {
    return { provider, signIn: await this.wiring.provider(provider, this.now) };
  }

  private async trip(make: () => Promise<DeletionTrip>): Promise<void> {
    let trip: DeletionTrip | null = null;
    await this.run(
      async () => {
        trip = await make();
        if (!('failed' in trip)) await this.take(trip);
      },
      (error) => {
        if (trip == null)
          this.stay(error instanceof ProviderCancelled ? 'closed' : unanswered(error));
        else this.tripRefused(trip)(error);
      },
    );
  }

  private tripRefused(trip: DeletionTrip): (error: unknown) => void {
    return (error) => {
      if (is(error, 'no_such_account'))
        this.go({ at: 'unknown', what: 'provider' in trip ? trip.provider : 'sso' });
      else this.refused(error, (trouble) => this.stay(trouble), 'other');
    };
  }

  private stay(trouble: DeletionTrouble): void {
    const { step } = this.now;
    if (step.at === 'start' || step.at === 'unknown') this.go({ at: 'signIn', trouble });
    else this.go('trouble' in step ? ({ ...step, trouble } as DeletionStep) : step);
  }

  private refused(
    error: unknown,
    stay: (trouble: DeletionTrouble) => void,
    wrong: DeletionTrouble,
  ): void {
    if (!(error instanceof ApiError)) {
      stay(unanswered(error));
      return;
    }
    const { problem } = error;
    if (error.is('two_factor_required')) {
      const factors = problem.factors ?? this.now.account?.twoFactor ?? null;
      this.go(
        {
          at: 'second',
          trouble: null,
          key: this.wiring.passkeys && factors?.passkeys === true,
        },
        { pending: problem.pendingProof ?? null, factors },
      );
    } else if (error.is('account_being_deleted'))
      this.go({ at: 'pending' }, { goneBy: problem.by ?? null });
    else if (error.is('sso_sign_in_required') || error.is('oauth_only'))
      this.go({
        at: 'elsewhere',
        trouble: null,
        to: {
          organisation: problem.organisation ?? '',
          provider: problem.provider ?? null,
          providers: (problem.providers ?? []).filter(
            (one): one is Provider => one === 'google' || one === 'apple',
          ),
          email: problem.email ?? '',
        },
      });
    else if (error.is('proof_required')) this.lapsed();
    else if (this.now.session != null && error.status === 401 && !error.is('invalid_credentials'))
      this.lapsed();
    else stay(this.trouble(error, wrong));
  }

  private lapsed(): void {
    const { open, session } = this.now;
    if (open && (session == null || Date.parse(session.expiresAt) <= Date.now()))
      this.go(
        { at: 'signIn', trouble: 'expired' },
        { session: null, proof: null, pending: null, account: null },
      );
    else this.toProve('expired');
  }

  private trouble(error: unknown, wrong: DeletionTrouble): DeletionTrouble {
    if (!(error instanceof ApiError)) return unanswered(error);
    if (error.is('too_many_attempts')) {
      this.set({ lockedUntil: lockLiftsAt(retryAfter(error) ?? 0) });

      return 'locked';
    }
    if (error.is('verification_code_invalid')) return 'wrong';
    if (error.is('verification_code_expired')) return 'expired';
    if (error.is('verification_code_exhausted')) return 'exhausted';
    if (error.is('phone_code_undeliverable')) return 'blocked';
    if (
      error.is('invalid_credentials') ||
      error.is('two_factor_code_invalid') ||
      error.is('recovery_code_used') ||
      error.is('passkey_refused') ||
      error.is('validation_failed')
    )
      return wrong;

    return 'failed';
  }

  private readonly unread = (): void => this.go({ ...ORGS, load: 'failed' });

  private async read(): Promise<void> {
    const account = await this.api.accountDeletion();
    this.set({
      account,
      factors: account.twoFactor,
      owned: merged(this.now.owned, account.organisations),
    });
  }

  private get api(): DeletionApi {
    const { session } = this.now;

    return session == null ? this.wiring.api : this.wiring.as(session.token);
  }

  /** One at a time; what is refused lands on a step, and nothing lands once they have left. */
  private async run(
    work: () => Promise<void>,
    refused: (error: unknown) => void | Promise<void>,
  ): Promise<void> {
    if (this.now.busy) return;
    this.set({ busy: true });
    try {
      await work();
    } catch (error) {
      if (!this.left) await refused(error);
    } finally {
      this.set({ busy: false });
    }
  }

  private go(step: DeletionStep, more: Partial<DeletionState> = {}): void {
    this.set({ ...more, step, turn: this.now.turn + 1 });
  }

  private set(change: Partial<DeletionState>): void {
    if (this.left) return;
    this.now = { ...this.now, ...change };
    for (const listener of this.listeners) listener();
  }
}

function retryAfter(error: unknown): number | null {
  const seconds =
    error instanceof ApiError ? Number(error.response?.headers.get('Retry-After')) : Number.NaN;

  return seconds > 0 ? seconds : null;
}

function unanswered(error: unknown): DeletionTrouble {
  return error instanceof ApiUnreachableError ? 'offline' : 'failed';
}
