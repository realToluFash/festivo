import { describe, expect, it } from 'vitest';

import {
  type SsoDraft,
  type SsoPageInput,
  emptySsoDraft,
  ssoFaultKey,
  ssoFaultsOf,
  ssoInputOf,
  ssoRefusedField,
  ssoRowOf,
  ssoStatusView,
} from './singleSignOn.ts';

const good: SsoDraft = {
  name: ' Okta ',
  issuer: ' https://okta.example ',
  clientId: ' id ',
  clientSecret: ' s ',
};

const page: SsoPageInput = {
  plan: 'enterprise',
  domains: ['ire.events'],
  provider: { name: 'Okta' },
  staying: null,
  test: 'untested',
  tested: null,
  testedEmail: null,
  testedName: null,
  testFailure: null,
  testFailureFromProvider: false,
  on: false,
  required: false,
};

const named = { organisation: 'Ìrè', domains: 'ire.events' };

describe('the single sign-on form', () => {
  it('names every blank', () => {
    expect(ssoFaultsOf(emptySsoDraft)).toEqual({
      name: 'sso.nameBlank',
      issuer: 'sso.issuerBlank',
      clientId: 'sso.clientIdBlank',
      clientSecret: 'sso.clientSecretBlank',
    });
  });

  it('takes a name of 40 characters, not 41, and leaves an http issuer to the server', () => {
    expect(ssoFaultKey({ ...good, name: 'é'.repeat(40) }, 'name')).toBeNull();
    expect(ssoFaultKey({ ...good, name: 'a'.repeat(41) }, 'name')).toBe('sso.nameLong');
    expect(ssoFaultKey({ ...good, issuer: 'http://oidc:8080/default' }, 'issuer')).toBeNull();
    expect(ssoFaultKey({ ...good, issuer: 'okta.example' }, 'issuer')).toBe('sso.issuerShape');
    expect(ssoFaultKey({ ...good, issuer: 'ftp://okta.example' }, 'issuer')).toBe(
      'sso.issuerShape',
    );
    expect(ssoFaultsOf(good)).toEqual({});
  });

  it('sends everything trimmed but the secret', () => {
    expect(ssoInputOf(good)).toEqual({
      protocol: 'oidc',
      name: 'Okta',
      issuer: 'https://okta.example',
      clientId: 'id',
      clientSecret: ' s ',
    });
  });

  it('puts a violation under the field it names', () => {
    expect(
      ssoRefusedField([
        { propertyPath: 'other', message: 'x' },
        { propertyPath: 'issuer', message: 'y' },
      ]),
    ).toEqual({ field: 'issuer', words: 'y' });
    expect(ssoRefusedField(undefined)).toBeNull();
  });
});

describe('where single sign-on stands', () => {
  it.each([
    [{ plan: 'free' as const }, 'free', 'sso.enterpriseLine'],
    [{ domains: [] }, 'none', 'sso.proveFirstLine'],
    [{ provider: null }, 'none', 'sso.rowNoneLine'],
    [{}, 'saved', 'sso.rowSavedLine'],
    [{ on: true }, 'on', 'sso.rowOnLine'],
    [{ on: true, required: true }, 'required', 'sso.requiredStatus'],
    [{ staying: { name: 'Old' } }, 'on', 'sso.rowOnLine'],
  ])('rows %o as %s', (change, standing, line) => {
    expect(ssoRowOf({ ...page, ...change })).toMatchObject({ standing, line });
  });

  it('offers a free plan the plans step and no provider nothing', () => {
    expect(ssoStatusView({ ...page, plan: 'free' }, false, named)?.step).toBe('plans');
    expect(ssoStatusView({ ...page, provider: null }, false, named)).toBeNull();
  });

  it.each([
    ['Ada', 'sso.testWorkedLine'],
    [null, 'sso.testWorkedLineNoName'],
    ['', 'sso.testWorkedLineNoName'],
    ['  ', 'sso.testWorkedLineNoName'],
  ])('words a test that came back with the name %o by %s', (testedName, key) => {
    expect(
      ssoStatusView({ ...page, test: 'passed', testedName }, false, named)?.lines[0],
    ).toMatchObject({ key });
  });

  it('keeps the provider’s lead for its own error only', () => {
    const failed = { ...page, test: 'failed' as const, testFailure: 'No.' };

    expect(ssoStatusView(failed, false, named)?.lines[0]).toEqual({ text: 'No.' });
    expect(
      ssoStatusView({ ...failed, testFailureFromProvider: true }, false, named)?.lines[0],
    ).toMatchObject({ key: 'sso.providerSaid' });
  });
});
