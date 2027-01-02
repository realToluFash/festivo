import { PASSWORD_MINIMUM_LENGTH, codeWording, formatCountdown } from '@soirely/domain';

import type { Provider } from './client.ts';
import {
  type DeletionAct,
  type DeletionState,
  type DeletionStep,
  type DeletionTrouble,
  deletionWay,
  toSettle,
} from './deletionFlow.ts';

const PROOF_MINUTES = 5;
const NAMES: Record<Provider, string> = { google: 'Google', apple: 'Apple' };

/** Words under `deleteAccount` in either client's catalogue; `day` and `time` are written by the client. */
export interface DeletionPhrase {
  key: string;
  values?: Record<string, string | number>;
  day?: string;
  time?: Date;
}

export interface DeletionField {
  key: 'password' | 'code' | 'newPassword';
  label: DeletionPhrase;
  secret: boolean;
  /** Six figures and nothing else, so a client can open the number keys. */
  figures: boolean;
  help: DeletionPhrase | null;
  error: DeletionPhrase | { said: string } | null;
}

export interface DeletionView {
  title: DeletionPhrase;
  lines: readonly DeletionPhrase[];
  notice: { title: DeletionPhrase; body: DeletionPhrase | null } | null;
  fields: readonly DeletionField[];
  providers: readonly Provider[];
  verb: DeletionPhrase | null;
  quiet: readonly { label: DeletionPhrase; act: DeletionAct; off: boolean }[];
  facts: readonly DeletionPhrase[];
  link: 'privacy' | 'apple' | 'appleRemove' | null;
  help: boolean;
}

const say = (key: string, values?: DeletionPhrase['values']): DeletionPhrase =>
  values == null ? { key } : { key, values };
const told = (title: DeletionPhrase, body: DeletionPhrase | null = null) => ({ title, body });

const NOTHING = say('nothing');
const AGAIN = say('nothingAgain');

const EMPTY: Omit<DeletionView, 'title'> = {
  lines: [],
  notice: null,
  fields: [],
  providers: [],
  verb: null,
  quiet: [],
  facts: [],
  link: null,
  help: false,
};

type At<Name extends DeletionStep['at']> = Extract<DeletionStep, { at: Name }>;

function unreached(trouble: DeletionTrouble | null): DeletionView['notice'] {
  if (trouble === 'offline') return told(say('offline'), say('offlineBody'));

  return trouble === 'failed' ? told(say('failed'), say('failedBody')) : null;
}

function locked({ lockedUntil }: DeletionState): NonNullable<DeletionView['notice']> {
  return told(
    say('locked'),
    lockedUntil == null ? say('lockedSoon') : { key: 'lockedUntil', time: lockedUntil },
  );
}

function tripNotice(
  trouble: DeletionTrouble | null,
  name: string,
  other: DeletionPhrase,
): DeletionView['notice'] {
  switch (trouble) {
    case 'closed':
      return told(say('tripClosed', { name }), AGAIN);
    case 'failed':
      return told(say('tripFailed', { name }), AGAIN);
    case 'other':
      return told(other, say('otherBody'));
    default:
      return unreached(trouble);
  }
}

const EXPIRED = told(say('proofExpired'), say('proofExpiredBody', { count: PROOF_MINUTES }));

function proveView(state: DeletionState, step: At<'prove'>): DeletionView {
  const { account } = state;
  const { trouble } = step;
  const way = account == null ? 'password' : deletionWay(account);
  const sso = account?.ways.sso ?? null;
  const contact = account?.ways.phone ?? '';
  const name = way === 'google' || way === 'apple' ? NAMES[way] : (sso?.provider ?? '');
  const base: DeletionView = {
    ...EMPTY,
    title: say('prove'),
    quiet: [{ label: say('stuck'), act: 'help', off: false }],
    help: step.help || trouble === 'blocked',
    notice:
      trouble === 'expired'
        ? EXPIRED
        : trouble === 'locked'
          ? locked(state)
          : trouble === 'blocked'
            ? told(say('noCode', { contact }), NOTHING)
            : way === 'password' || way === 'phone'
              ? unreached(trouble)
              : trouble === 'gone'
                ? told(say('ssoGone'), say('ssoGoneBody'))
                : tripNotice(
                    trouble,
                    name,
                    say(way === 'sso' ? 'otherWork' : 'otherAccount', { name }),
                  ),
  };

  switch (way) {
    case 'password':
      return {
        ...base,
        lines: [say('provePassword')],
        fields: [
          {
            key: 'password',
            label: say('password'),
            secret: true,
            figures: false,
            help: null,
            error:
              trouble === 'blank'
                ? say('passwordBlank')
                : trouble === 'wrong'
                  ? say('passwordWrong')
                  : null,
          },
        ],
        verb: trouble === 'locked' ? null : say('continue'),
      };
    case 'phone':
      return trouble === 'blocked'
        ? base
        : { ...base, lines: [say('provePhone', { contact })], verb: say('sendCode') };
    case 'sso':
      return {
        ...base,
        lines: [say('proveSso', { organisation: sso?.organisation ?? '', provider: name })],
        verb: say('continueTo', { provider: name }),
      };
    case 'setPassword':
      return { ...base, verb: say('goSetPassword') };
    default:
      return {
        ...base,
        lines: [
          say('proveProvider', { provider: name }),
          ...(way === 'apple' ? [say('proveApple')] : []),
        ],
        providers: [way],
      };
  }
}

function codeView(state: DeletionState, step: At<'code'>): DeletionView {
  const { trouble, wait } = step;
  const wording = codeWording(step.route, step.reach);
  const on = wording.fromWhatsApp ? 'WhatsApp' : 'Text';
  const contact = state.number ?? state.account?.ways.phone ?? '';
  const spent = trouble === 'expired' || trouble === 'exhausted';
  const error =
    trouble === 'blank' || trouble === 'wrong'
      ? say(`code_${trouble}${on}`)
      : trouble === 'short'
        ? say('codeShort')
        : null;

  return {
    ...EMPTY,
    title: say(`code_title${on}`),
    lines: [say(`code_sent${on}`, { contact })],
    notice:
      trouble === 'blocked' || wording.undelivered
        ? told(say('noCode', { contact }), NOTHING)
        : trouble === 'expired'
          ? told(say('codeExpired'), say('sendNewNothing'))
          : trouble === 'exhausted'
            ? told(say('codeExhausted'), say('codeExhaustedBody'))
            : trouble === 'locked'
              ? locked(state)
              : trouble === 'other'
                ? told(say('otherNumber'), NOTHING)
                : unreached(trouble),
    fields: spent
      ? []
      : [
          {
            key: 'code',
            label: say(`code_from${on}`),
            secret: false,
            figures: true,
            help: null,
            error,
          },
        ],
    verb: spent ? say('sendNew') : say('continue'),
    quiet: spent
      ? []
      : [
          ...(wording.offerText
            ? [{ label: say('textInstead'), act: 'textInstead' as const, off: false }]
            : []),
          {
            label: wait > 0 ? say('sendNewIn', { time: formatCountdown(wait) }) : say('sendNew'),
            act: 'sendNew',
            off: wait > 0,
          },
        ],
  };
}

function secondView(state: DeletionState, step: At<'second'>, passkeys: boolean): DeletionView {
  const { trouble } = step;
  const app = state.factors?.app !== false;
  const notice = trouble === 'locked' ? locked(state) : unreached(trouble);
  if (step.key)
    return {
      ...EMPTY,
      title: say('passkey'),
      lines: [say('passkeyLine')],
      notice: trouble === 'wrong' ? told(say('passkeyWrong'), AGAIN) : notice,
      verb: say('usePasskey'),
      quiet: [{ label: say('useCode'), act: 'useCode', off: false }],
    };

  return {
    ...EMPTY,
    title: say('second'),
    lines: [say('secondLine')],
    notice,
    fields: [
      {
        key: 'code',
        label: say('secondCode'),
        secret: false,
        figures: false,
        help: say(app ? 'secondHelp' : 'secondHelpRecovery'),
        error:
          trouble === 'blank'
            ? say('secondBlank')
            : trouble === 'wrong'
              ? say('secondWrong')
              : null,
      },
    ],
    verb: say('continue'),
    quiet:
      passkeys && state.factors?.passkeys === true
        ? [{ label: say('useKey'), act: 'useKey', off: false }]
        : [],
  };
}

function setPasswordView(state: DeletionState, step: At<'setPassword'>): DeletionView {
  const { trouble, password } = step;
  const expired = trouble === 'expired';

  return {
    ...EMPTY,
    title: say('setPassword'),
    lines: [say('setPasswordLine', { contact: state.account?.ways.email ?? '' })],
    notice: expired
      ? told(say('codeExpired'), say('sendNewNothing'))
      : trouble === 'locked'
        ? locked(state)
        : unreached(trouble),
    fields: expired
      ? []
      : [
          {
            key: 'code',
            label: say('emailCode'),
            secret: false,
            figures: true,
            help: null,
            error:
              trouble === 'blank'
                ? say('emailCodeBlank')
                : trouble === 'short'
                  ? say('codeShort')
                  : trouble === 'wrong'
                    ? say('emailCodeWrong')
                    : null,
          },
          {
            key: 'newPassword',
            label: say('newPassword'),
            secret: true,
            figures: false,
            help: say('newPasswordHelp', { count: PASSWORD_MINIMUM_LENGTH }),
            error:
              password === 'blank'
                ? say('newPasswordBlank')
                : password === 'short'
                  ? say('newPasswordShort', { count: PASSWORD_MINIMUM_LENGTH })
                  : password,
          },
        ],
    verb: say(expired ? 'sendNew' : 'savePassword'),
  };
}

function confirmView(state: DeletionState, step: At<'confirm'>): DeletionView {
  const { account } = state;

  return {
    ...EMPTY,
    title: say('confirm'),
    facts: [
      say('factAccess'),
      ...(account?.member === true ? [say('factMember')] : []),
      ...(account?.leads === true ? [say('factLeads')] : []),
      say('factGone'),
      say('factUndone'),
    ],
    lines: [say(account?.terms === true ? 'kept' : 'keptStaff')],
    link: 'privacy',
    notice: unreached(step.trouble),
    verb: say(state.busy ? 'going' : 'go'),
  };
}

function receiptView({ receipt }: DeletionState): DeletionView {
  const day = receipt?.by ?? '';
  const contact = receipt?.contact ?? '';
  const tells = receipt?.canTell === true;

  return {
    ...EMPTY,
    title: say('receipt'),
    lines: [
      ...(tells || contact === '' ? [{ key: 'goneBy', day }] : []),
      say('signedOut'),
      ...(tells
        ? [say('willTell', { contact })]
        : contact === ''
          ? []
          : [{ key: 'cantTell', values: { contact }, day }]),
    ],
    link: receipt == null || receipt.apple === 'not_linked' ? null : 'appleRemove',
  };
}

function organisationsView(state: DeletionState, step: At<'orgs'>): DeletionView {
  const { owned } = state;
  const left = toSettle(owned);
  const [only] = owned;
  const one = step.load === 'ready' && owned.length === 1 && only != null;

  return {
    ...EMPTY,
    title: say(one ? 'organisation' : 'organisations'),
    lines:
      step.load !== 'ready'
        ? []
        : [
            left.length === 0
              ? say('allSorted')
              : one
                ? say(only.canTransfer ? 'onlyOwner' : 'onlyOwnerAlone', {
                    organisation: only.name,
                  })
                : say('onlyOwnerMany'),
          ],
    notice:
      step.late && left[0] != null
        ? told(say('late', { organisation: left[0].name }), say('lateBody'))
        : null,
    verb: step.load === 'ready' ? say('continue') : null,
  };
}

/** What a step shows, in the order the demo draws it; the public page's own first pages are its own. */
export function deletionView(state: DeletionState, passkeys: boolean): DeletionView {
  const { step } = state;
  switch (step.at) {
    case 'orgs':
      return organisationsView(state, step);
    case 'prove':
      return proveView(state, step);
    case 'code':
      return codeView(state, step);
    case 'second':
      return secondView(state, step, passkeys);
    case 'setPassword':
      return setPasswordView(state, step);
    case 'apple':
      return {
        ...EMPTY,
        title: say('apple'),
        lines: [say('appleLine')],
        notice:
          step.trouble === 'failed'
            ? told(say('appleUnreached'), say('nothingMoment'))
            : tripNotice(step.trouble, 'Apple', say('otherApple')),
        providers: ['apple'],
        quiet: [{ label: say('cantApple'), act: 'cantApple', off: false }],
      };
    case 'appleSteps':
      return {
        ...EMPTY,
        title: say('appleSteps'),
        lines: [say('appleStepsLine')],
        link: 'apple',
        verb: say('continue'),
      };
    case 'confirm':
      return confirmView(state, step);
    case 'receipt':
      return receiptView(state);
    case 'pending':
      return {
        ...EMPTY,
        title: say('pending'),
        lines: state.goneBy == null ? [] : [{ key: 'goneBy', day: state.goneBy }],
      };
    case 'elsewhere': {
      const { organisation, provider, providers } = step.to;
      const name = provider ?? providers.map((one) => NAMES[one]).join(', ');

      return {
        ...EMPTY,
        title: say('elsewhere'),
        lines: [say('elsewhereLine', { organisation, provider: name }), NOTHING],
        notice: tripNotice(
          step.trouble,
          name,
          say(provider == null ? 'otherAccount' : 'otherWork', { name }),
        ),
        providers,
        verb: provider == null ? null : say('continueTo', { provider }),
      };
    }
    case 'start':
    case 'signIn':
    case 'number':
    case 'unknown':
      return {
        ...EMPTY,
        title: say('public.title'),
        notice:
          step.at === 'signIn'
            ? step.trouble === 'expired'
              ? EXPIRED
              : step.trouble === 'locked'
                ? locked(state)
                : step.trouble === 'closed' || step.trouble === 'failed'
                  ? told(
                      say(step.trouble === 'closed' ? 'public.tripClosed' : 'public.tripFailed'),
                      AGAIN,
                    )
                  : unreached(step.trouble)
            : step.at === 'number'
              ? unreached(step.trouble)
              : null,
      };
  }
}
