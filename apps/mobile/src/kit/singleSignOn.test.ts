import type { SingleSignOnPage } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { ssoStatus } from './singleSignOn.ts';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
});

const page: SingleSignOnPage = {
  plan: 'enterprise',
  ownerChanges: true,
  domains: ['ire.events'],
  provider: {
    protocol: 'saml',
    name: 'Okta',
    way: 'url',
    url: 'https://okta.example/metadata',
    file: null,
    issuer: null,
    clientId: null,
  },
  staying: null,
  test: 'untested',
  testedAt: null,
  tested: null,
  testedEmail: null,
  testedName: null,
  testFailure: null,
  testFailureFromProvider: false,
  on: false,
  required: false,
  ours: {
    saml: { entityId: '', replyUrl: '', metadataUrl: '' },
    oidc: { redirectUrl: '' },
  },
};

it.each(['untested', 'passed'] as const)(
  'keeps Testing sign-on and drops the browser instruction while reading after a %s result',
  (previousTest) => {
    const currentPage = { ...page, test: previousTest };
    const named = { organisation: 'Ìrè', domains: 'ire.events' };
    const t = i18n.getFixedT('en');

    expect(ssoStatus(currentPage, 'browser', named, t)).toMatchObject({
      kind: 'running',
      word: 'Testing sign-on…',
      lines: ['Finish signing in to Okta in the browser.'],
    });
    expect(ssoStatus(currentPage, 'reading', named, t)).toMatchObject({
      kind: 'running',
      word: 'Testing sign-on…',
      lines: [],
    });
  },
);
