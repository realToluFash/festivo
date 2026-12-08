/** Single sign-on's rules (sc-610, sc-107455), run by both clients. Typed structurally on `@soirely/api-client`'s shapes. */

export const SSO_NAME_MAX = 40;

export type SsoProtocol = 'saml' | 'oidc';

/** How a SAML provider's metadata arrives: by its URL, or as the file the Owner uploads (sc-107455). */
export type SsoMetadataWay = 'url' | 'file';

export interface SsoDraft {
  protocol: SsoProtocol | null;
  name: string;
  way: SsoMetadataWay;
  metadataUrl: string;
  metadataFile: { name: string; xml: string } | null;
  issuer: string;
  clientId: string;
  clientSecret: string;
}

export type SsoFieldKey = 'name' | 'metadata' | 'issuer' | 'clientId' | 'clientSecret';

export type SsoFaultKey =
  | 'sso.nameBlank'
  | 'sso.nameLong'
  | 'sso.metadataBlank'
  | 'sso.metadataShape'
  | 'sso.issuerBlank'
  | 'sso.issuerShape'
  | 'sso.clientIdBlank'
  | 'sso.clientSecretBlank';

export type SsoFaults = Partial<Record<SsoFieldKey, SsoFaultKey | undefined>>;

export const emptySsoDraft: SsoDraft = {
  protocol: null,
  name: '',
  way: 'url',
  metadataUrl: '',
  metadataFile: null,
  issuer: '',
  clientId: '',
  clientSecret: '',
};

const FIELDS: Record<SsoProtocol, readonly SsoFieldKey[]> = {
  saml: ['name', 'metadata'],
  oidc: ['name', 'issuer', 'clientId', 'clientSecret'],
};

/** The fields a protocol's form shows, in the order Save looks for the first fault. */
export function ssoFieldsOf(protocol: SsoProtocol | null): readonly SsoFieldKey[] {
  return protocol == null ? [] : FIELDS[protocol];
}

/** What the form says before it sends: a blank, a name past 40, an address that is not a web address. Whether an http issuer is on the stack's sandbox list is the server's call; metadata comes only over https. */
export function ssoFaultKey(draft: SsoDraft, field: SsoFieldKey): SsoFaultKey | null {
  if (!ssoFieldsOf(draft.protocol).includes(field)) return null;

  switch (field) {
    case 'name':
      if (draft.name.trim() === '') return 'sso.nameBlank';
      return [...draft.name.trim()].length > SSO_NAME_MAX ? 'sso.nameLong' : null;
    case 'metadata':
      if (draft.way === 'file') return draft.metadataFile == null ? 'sso.metadataBlank' : null;
      if (draft.metadataUrl.trim() === '') return 'sso.metadataBlank';
      return /^https:\/\/\S+$/iu.test(draft.metadataUrl.trim()) ? null : 'sso.metadataShape';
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
    ssoFieldsOf(draft.protocol).flatMap((field) => {
      const fault = ssoFaultKey(draft, field);

      return fault == null ? [] : [[field, fault]];
    }),
  );
}

export type SsoInput =
  | { protocol: 'saml'; name: string; metadataUrl: string }
  | { protocol: 'saml'; name: string; metadataXml: string; metadataFileName: string }
  | { protocol: 'oidc'; name: string; issuer: string; clientId: string; clientSecret: string };

/** What Save sends: a SAML provider's metadata by its URL or as its file, or an OpenID Connect provider's client. */
export function ssoInputOf(draft: SsoDraft): SsoInput {
  const name = draft.name.trim();

  if (draft.protocol === 'saml')
    return draft.way === 'file' && draft.metadataFile != null
      ? {
          protocol: 'saml',
          name,
          metadataXml: draft.metadataFile.xml,
          metadataFileName: draft.metadataFile.name,
        }
      : { protocol: 'saml', name, metadataUrl: draft.metadataUrl.trim() };

  return {
    protocol: 'oidc',
    name,
    issuer: draft.issuer.trim(),
    clientId: draft.clientId.trim(),
    clientSecret: draft.clientSecret,
  };
}

/** The line under a saved provider's name: where its SAML metadata came from, or its issuer. */
export function ssoProviderLine(provider: {
  protocol: SsoProtocol;
  way: SsoMetadataWay;
  url: string | null;
  file: string | null;
  issuer: string | null;
}): string {
  if (provider.protocol === 'oidc') return provider.issuer ?? '';

  return (provider.way === 'file' ? provider.file : provider.url) ?? '';
}

export type SsoOurKey = 'sso.entityId' | 'sso.replyUrl' | 'sso.metadataUrl' | 'sso.redirectUrl';

/** What the Owner gives the provider, labelled: three addresses for SAML, one for OpenID Connect. */
export function ssoOurValues(
  ours: {
    saml: { entityId: string; replyUrl: string; metadataUrl: string };
    oidc: { redirectUrl: string };
  },
  protocol: SsoProtocol,
): { key: SsoOurKey; value: string }[] {
  return protocol === 'saml'
    ? [
        { key: 'sso.entityId', value: ours.saml.entityId },
        { key: 'sso.replyUrl', value: ours.saml.replyUrl },
        { key: 'sso.metadataUrl', value: ours.saml.metadataUrl },
      ]
    : [{ key: 'sso.redirectUrl', value: ours.oidc.redirectUrl }];
}

/** The API's first violation that names a field the form has. */
export function ssoRefusedField(
  violations: readonly { propertyPath: string; message: string }[] | undefined,
): { field: SsoFieldKey; words: string } | null {
  const fields: readonly string[] = [...FIELDS.saml, ...FIELDS.oidc];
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
