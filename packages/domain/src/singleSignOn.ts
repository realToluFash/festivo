/** Single sign-on's rules (sc-610), run by both clients. Typed structurally on `@soirely/api-client`'s shapes. */

export const SSO_NAME_MAX = 40;

export interface SsoDraft {
  name: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
}

export type SsoFieldKey = keyof SsoDraft;

export type SsoFaultKey =
  | 'sso.nameBlank'
  | 'sso.nameLong'
  | 'sso.issuerBlank'
  | 'sso.issuerShape'
  | 'sso.clientIdBlank'
  | 'sso.clientSecretBlank';

export type SsoFaults = Partial<Record<SsoFieldKey, SsoFaultKey | undefined>>;

export const emptySsoDraft: SsoDraft = { name: '', issuer: '', clientId: '', clientSecret: '' };

export const SSO_FIELDS: readonly SsoFieldKey[] = ['name', 'issuer', 'clientId', 'clientSecret'];

/** What the form says before it sends: a blank, a name past 40, an address that is not a web address. Whether an http issuer is on the stack's sandbox list is the server's call. */
export function ssoFaultKey(draft: SsoDraft, field: SsoFieldKey): SsoFaultKey | null {
  switch (field) {
    case 'name':
      if (draft.name.trim() === '') return 'sso.nameBlank';
      return [...draft.name.trim()].length > SSO_NAME_MAX ? 'sso.nameLong' : null;
    case 'issuer':
      if (draft.issuer.trim() === '') return 'sso.issuerBlank';
      return /^https?:\/\/\S+$/iu.test(draft.issuer.trim()) ? null : 'sso.issuerShape';
    case 'clientId':
      return draft.clientId.trim() === '' ? 'sso.clientIdBlank' : null;
    case 'clientSecret':
      return draft.clientSecret === '' ? 'sso.clientSecretBlank' : null;
  }
}

export function ssoFaultsOf(draft: SsoDraft): SsoFaults {
  return Object.fromEntries(
    SSO_FIELDS.flatMap((field) => {
      const fault = ssoFaultKey(draft, field);

      return fault == null ? [] : [[field, fault]];
    }),
  );
}

export function ssoInputOf({ name, issuer, clientId, clientSecret }: SsoDraft) {
  return {
    protocol: 'oidc' as const,
    name: name.trim(),
    issuer: issuer.trim(),
    clientId: clientId.trim(),
    clientSecret,
  };
}

/** The API's first violation that names a field the form has. */
export function ssoRefusedField(
  violations: readonly { propertyPath: string; message: string }[] | undefined,
): { field: SsoFieldKey; words: string } | null {
  const fields: readonly string[] = SSO_FIELDS;
  const violation = violations?.find((one) => fields.includes(one.propertyPath));

  return violation == null
    ? null
    : { field: violation.propertyPath as SsoFieldKey, words: violation.message };
}

/** The shape `@soirely/api-client` reads as `SingleSignOnPage`; only what these rules need. */
export interface SsoPageInput {
  plan: 'enterprise' | 'free';
  domains: readonly string[];
  provider: { name: string } | null;
  staying: { name: string } | null;
  test: 'untested' | 'passed' | 'failed';
  tested: string | null;
  testedEmail: string | null;
  testedName: string | null;
  testFailure: string | null;
  testFailureFromProvider: boolean;
  on: boolean;
  required: boolean;
}

/** The provider people sign in through now: the new one once on, the old one while a change waits. */
export function ssoLiveOf<Provider>(page: {
  on: boolean;
  provider: Provider | null;
  staying: Provider | null;
}): Provider | null {
  return page.on ? page.provider : page.staying;
}

export type SsoStanding = 'none' | 'saved' | 'on' | 'required' | 'free';

export function ssoStandingOf(page: SsoPageInput): SsoStanding {
  if (page.plan === 'free') return 'free';
  if (page.domains.length === 0) return 'none';
  if (ssoLiveOf(page) != null) return page.required ? 'required' : 'on';

  return page.provider == null ? 'none' : 'saved';
}

const ROWS = {
  none: { word: 'sso.rowNone', line: 'sso.rowNoneLine' },
  saved: { word: 'sso.rowSaved', line: 'sso.rowSavedLine' },
  on: { word: 'sso.onWord', line: 'sso.rowOnLine' },
  required: { word: 'sso.requiredWord', line: 'sso.requiredStatus' },
  free: { word: 'sso.enterprise', line: 'sso.enterpriseLine' },
} as const;

/** Single sign-on's row on Sign-in rules. */
export function ssoRowOf(page: SsoPageInput) {
  const standing = ssoStandingOf(page);
  const { word, line } = ROWS[standing];

  return {
    standing,
    word,
    line: standing === 'none' && page.domains.length === 0 ? ('sso.proveFirstLine' as const) : line,
  };
}

export type SsoStatusKey =
  | 'sso.enterprise'
  | 'sso.enterpriseLine'
  | 'sso.proveFirst'
  | 'sso.proveFirstLine'
  | 'sso.requiredWord'
  | 'sso.onWord'
  | 'sso.requiredStatus'
  | 'sso.onStatus'
  | 'sso.testing'
  | 'sso.testingLine'
  | 'sso.testWorked'
  | 'sso.testWorkedLine'
  | 'sso.testWorkedLineNoName'
  | 'sso.testFailed'
  | 'sso.providerSaid'
  | 'sso.fixThere'
  | 'sso.checkBoth'
  | 'sso.savedUntested'
  | 'sso.savedUntestedLine';

/** A catalogue key and what fills its slots, or the API's own sentence as it is. */
export type SsoLine = { key: SsoStatusKey; values: Record<string, string> } | { text: string };

export interface SsoStatusView {
  kind: 'lock' | 'grey' | 'on' | 'running' | 'passed' | 'failed';
  word: SsoStatusKey;
  lines: SsoLine[];
  step: 'test' | 'testAgain' | 'plans' | 'prove' | null;
}

/** Where single sign-on stands, or null while there is nothing but the form to show. */
export function ssoStatusView(
  page: SsoPageInput,
  running: boolean,
  named: { organisation: string; domains: string },
): SsoStatusView | null {
  const line = (key: SsoStatusKey, values: Record<string, string> = named): SsoLine => ({
    key,
    values,
  });

  if (page.plan === 'free')
    return {
      kind: 'lock',
      word: 'sso.enterprise',
      lines: [line('sso.enterpriseLine')],
      step: 'plans',
    };
  if (page.domains.length === 0)
    return {
      kind: 'grey',
      word: 'sso.proveFirst',
      lines: [line('sso.proveFirstLine')],
      step: 'prove',
    };
  if (page.provider == null) return null;

  const words = { ...named, provider: page.provider.name };

  if (page.on)
    return {
      kind: 'on',
      word: page.required ? 'sso.requiredWord' : 'sso.onWord',
      lines: [line(page.required ? 'sso.requiredStatus' : 'sso.onStatus', words)],
      step: null,
    };
  if (running)
    return {
      kind: 'running',
      word: 'sso.testing',
      lines: [line('sso.testingLine', words)],
      step: null,
    };

  switch (page.test) {
    case 'passed':
      return {
        kind: 'passed',
        word: 'sso.testWorked',
        lines: [
          line(page.testedName?.trim() ? 'sso.testWorkedLine' : 'sso.testWorkedLineNoName', {
            ...words,
            email: page.testedEmail ?? '',
            name: page.testedName?.trim() ?? '',
            time: page.tested ?? '',
          }),
        ],
        step: null,
      };
    case 'failed': {
      const said = page.testFailure ?? '';

      return {
        kind: 'failed',
        word: 'sso.testFailed',
        lines: page.testFailureFromProvider
          ? [line('sso.providerSaid', { ...words, said }), line('sso.fixThere', words)]
          : [{ text: said }, line('sso.checkBoth', words)],
        step: 'testAgain',
      };
    }
    case 'untested':
      return {
        kind: 'grey',
        word: 'sso.savedUntested',
        lines: [line('sso.savedUntestedLine')],
        step: 'test',
      };
  }
}
