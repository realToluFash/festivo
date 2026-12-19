import type { SingleSignOnPage } from '@soirely/api-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { atWideWidth } from '../../../test-widths.ts';
import { routes } from '../../index.tsx';

const OKTA = {
  protocol: 'oidc' as const,
  name: 'Okta',
  way: 'url' as const,
  url: null,
  file: null,
  issuer: 'https://okta.example',
  clientId: 'client',
};

const OKTA_SAML = {
  ...OKTA,
  protocol: 'saml' as const,
  url: 'https://ire-events.okta.com/app/exk1/sso/saml/metadata',
  issuer: null,
  clientId: null,
};

const NOTHING: SingleSignOnPage = {
  plan: 'enterprise',
  ownerChanges: true,
  domains: ['ire.events'],
  provider: null,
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
    saml: { entityId: 'urn:entity', replyUrl: 'urn:reply', metadataUrl: 'urn:metadata' },
    oidc: { redirectUrl: 'urn:o' },
  },
};

const SAVED: SingleSignOnPage = { ...NOTHING, provider: OKTA };
const ON: SingleSignOnPage = { ...SAVED, test: 'passed', on: true };

function signedIn(): void {
  const organisation = membership();
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    userId: 'u1',
    needsOrganisation: false,
    organisation,
    organisations: [organisation],
    organisationCountry: null,
    timezone: 'Africa/Lagos',
    waitingFor: null,
    hasPassword: true,
    providers: [],
  };

  __setSessionState({ status: 'signedIn', session });
}

const PATH = '/api/orgs/org_1/single-sign-on';

function answering(answers: Record<string, unknown>) {
  const sent: { line: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push({ line, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
    if (!(line in answers)) throw new TypeError('Failed to fetch');

    return new Response(JSON.stringify(answers[line]), {
      headers: { 'Content-Type': 'application/json' },
    });
  });

  return sent;
}

function open() {
  signedIn();
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: ['/app/settings/sign-in-rules/single-sign-on'],
      })}
    />,
  );
}

beforeEach(() => {
  atWideWidth();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('single sign-on settings', () => {
  it('checks the form before sending, then saves an OpenID Connect provider', async () => {
    const sent = answering({ [`GET ${PATH}`]: NOTHING, [`PUT ${PATH}/provider`]: SAVED });
    open();

    fireEvent.click(await screen.findByRole('radio', { name: /OpenID Connect/u }));
    expect(screen.queryByRole('radio', { name: 'Paste its URL' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save provider' }));

    expect(screen.getByText('Enter the client secret.')).toBeDefined();
    expect(sent.some((one) => one.line.startsWith('PUT'))).toBe(false);

    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type('Provider name', 'Google Workspace');
    type('Issuer URL', 'https://accounts.google.com');
    type('Client ID', 'client');
    type('Client secret', 'secret');
    fireEvent.click(screen.getByRole('button', { name: 'Save provider' }));

    expect(await screen.findByText('Saved, not tested')).toBeDefined();
    expect(sent.find((one) => one.line.startsWith('PUT'))?.body).toEqual({
      protocol: 'oidc',
      name: 'Google Workspace',
      issuer: 'https://accounts.google.com',
      clientId: 'client',
      clientSecret: 'secret',
    });
  });

  it('picks SAML 2.0, checks the metadata URL before sending, then saves it', async () => {
    const sent = answering({
      [`GET ${PATH}`]: NOTHING,
      [`PUT ${PATH}/provider`]: { ...NOTHING, provider: OKTA_SAML },
    });
    open();

    fireEvent.click(await screen.findByRole('radio', { name: /SAML 2.0/u }));
    expect(screen.getByText('Entity ID')).toBeDefined();
    expect(screen.getByText('urn:reply')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Save provider' }));
    expect(screen.getByText('Paste the metadata URL, or upload the metadata file.')).toBeDefined();

    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type('Provider name', 'Okta');
    type('Metadata URL', 'http://ire-events.okta.com/metadata');
    fireEvent.click(screen.getByRole('button', { name: 'Save provider' }));
    expect(screen.getByText('Enter a metadata URL that starts with https://.')).toBeDefined();
    expect(sent.some((one) => one.line.startsWith('PUT'))).toBe(false);

    type('Metadata URL', ' https://ire-events.okta.com/app/exk1/sso/saml/metadata ');
    fireEvent.click(screen.getByRole('button', { name: 'Save provider' }));

    expect(await screen.findByText('Okta · SAML 2.0')).toBeDefined();
    expect(sent.find((one) => one.line.startsWith('PUT'))?.body).toEqual({
      protocol: 'saml',
      name: 'Okta',
      metadataUrl: 'https://ire-events.okta.com/app/exk1/sso/saml/metadata',
    });
  });

  it('uploads the SAML metadata file with its name', async () => {
    const sent = answering({
      [`GET ${PATH}`]: NOTHING,
      [`PUT ${PATH}/provider`]: {
        ...NOTHING,
        provider: { ...OKTA_SAML, way: 'file', url: null, file: 'okta.xml' },
      },
    });
    open();

    fireEvent.click(await screen.findByRole('radio', { name: /SAML 2.0/u }));
    fireEvent.change(screen.getByLabelText('Provider name'), { target: { value: 'Okta' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Upload the file' }));
    fireEvent.change(screen.getByLabelText('Choose the metadata file'), {
      target: { files: [new File(['<md:EntityDescriptor/>'], 'okta.xml', { type: 'text/xml' })] },
    });
    expect(await screen.findByText('okta.xml')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Save provider' }));

    await waitFor(() =>
      expect(sent.find((one) => one.line.startsWith('PUT'))?.body).toEqual({
        protocol: 'saml',
        name: 'Okta',
        metadataXml: '<md:EntityDescriptor/>',
        metadataFileName: 'okta.xml',
      }),
    );
  });

  it('puts the API refusal of metadata it could not read under the metadata', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) =>
      init?.method === 'PUT'
        ? new Response(
            JSON.stringify({
              type: 'https://soirely.com/errors/sso_metadata_unreadable',
              title: 'Validation failed',
              status: 422,
              violations: [
                { propertyPath: 'metadata', message: 'We could not read that metadata.' },
              ],
            }),
            { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
          )
        : new Response(JSON.stringify(NOTHING), {
            headers: { 'Content-Type': 'application/json' },
          }),
    );
    open();

    fireEvent.click(await screen.findByRole('radio', { name: /SAML 2.0/u }));
    fireEvent.change(screen.getByLabelText('Provider name'), { target: { value: 'Okta' } });
    fireEvent.change(screen.getByLabelText('Metadata URL'), {
      target: { value: 'https://ire-events.okta.com/app/bad/sso/saml/metadata' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save provider' }));

    expect(await screen.findByText('We could not read that metadata.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Metadata URL'));
  });

  it('shows a saved SAML provider with its metadata URL and the three values to give it', async () => {
    answering({ [`GET ${PATH}`]: { ...NOTHING, provider: OKTA_SAML } });
    open();

    expect(await screen.findByText('Okta · SAML 2.0')).toBeDefined();
    expect(screen.getByText(OKTA_SAML.url)).toBeDefined();
    expect(screen.getByText('Give these to your provider')).toBeDefined();
    for (const value of ['urn:entity', 'urn:reply', 'urn:metadata'])
      expect(screen.getByText(value)).toBeDefined();
    expect(screen.queryByText('Redirect URL')).toBeNull();
  });

  it('puts the API refusal of an http issuer under Issuer URL', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) =>
      init?.method === 'PUT'
        ? new Response(
            JSON.stringify({
              type: 'https://soirely.com/errors/sso_issuer_shape',
              title: 'Validation failed',
              status: 422,
              violations: [
                {
                  propertyPath: 'issuer',
                  message: 'Enter an issuer URL that starts with https://.',
                },
              ],
            }),
            { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
          )
        : new Response(JSON.stringify(NOTHING), {
            headers: { 'Content-Type': 'application/json' },
          }),
    );
    open();

    fireEvent.click(await screen.findByRole('radio', { name: /OpenID Connect/u }));
    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type('Provider name', 'Okta');
    type('Issuer URL', 'http://okta.example');
    type('Client ID', 'client');
    type('Client secret', 'secret');
    fireEvent.click(screen.getByRole('button', { name: 'Save provider' }));

    expect(await screen.findByText('Enter an issuer URL that starts with https://.')).toBeDefined();
    const issuer = screen.getByLabelText('Issuer URL');
    expect(document.activeElement).toBe(issuer);
    expect(issuer.getAttribute('aria-describedby') ?? '').not.toBe('');
  });

  it('refuses the switch until a test has worked', async () => {
    const sent = answering({ [`GET ${PATH}`]: SAVED });
    open();

    fireEvent.click(await screen.findByRole('switch', { name: 'Single sign-on' }));

    expect(screen.getByRole('alert').textContent).toContain('Test sign-on first.');
    expect(sent.some((one) => one.line.startsWith('POST'))).toBe(false);
  });

  it('asks before requiring sign-on', async () => {
    const sent = answering({
      [`GET ${PATH}`]: ON,
      [`POST ${PATH}/required`]: { ...ON, required: true },
    });
    open();

    fireEvent.click(await screen.findByRole('switch', { name: 'Required sign-on' }));
    expect(sent.some((one) => one.line.startsWith('POST'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Require sign-on' }));

    expect(await screen.findByText('Required')).toBeDefined();
  });

  it('refuses removal while sign-on is required', async () => {
    answering({ [`GET ${PATH}`]: { ...ON, required: true } });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Remove Okta…' }));

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Turn off required sign-on first.'),
    );
  });

  it('shows an admin where it stands, with nothing to change', async () => {
    answering({ [`GET ${PATH}`]: { ...ON, ownerChanges: false } });
    open();

    expect(
      await screen.findByText('Only an owner can set up or change single sign-on.'),
    ).toBeDefined();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('locks the page on Free, with no step', async () => {
    answering({ [`GET ${PATH}`]: { ...NOTHING, plan: 'free' } });
    open();

    expect(await screen.findByText('Comes with Enterprise')).toBeDefined();
    expect(screen.queryByRole('button', { name: /plans|Test|Prove/u })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('gives the provider the redirect URL', async () => {
    answering({ [`GET ${PATH}`]: SAVED });
    open();

    expect(await screen.findByText('Redirect URL')).toBeDefined();
    expect(screen.getByText('urn:o')).toBeDefined();
  });

  it('puts Test again beside Change once a test worked, off the purple card', async () => {
    answering({ [`GET ${PATH}`]: { ...SAVED, test: 'passed' } });
    open();

    const again = await screen.findByRole('button', { name: 'Test again' });
    expect(again.closest('.desk-summary')).toBeNull();
    expect(again.parentElement?.textContent).toContain('Change provider…');
  });

  it('asks before changing a provider people sign in through', async () => {
    answering({ [`GET ${PATH}`]: ON });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change provider…' }));
    expect(screen.queryByLabelText('Issuer URL')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Change provider' }));
    fireEvent.click(screen.getByRole('radio', { name: /OpenID Connect/u }));

    expect(screen.getByLabelText('Issuer URL')).toBeDefined();
  });

  it('takes the focus to the form once a change is confirmed, and back to Change after Cancel', async () => {
    // jsdom focuses inside an `[inert]` subtree; a browser does not.
    const focus = HTMLElement.prototype.focus;
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
      this: HTMLElement,
      options?: FocusOptions,
    ) {
      if (this.closest('[inert]') == null) focus.call(this, options);
    });
    answering({ [`GET ${PATH}`]: ON });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change provider…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change provider' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('radio', { name: /SAML 2.0/u })),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change provider…' })),
    );
  });

  it('hands the focus back to Change once a changed provider is saved', async () => {
    const focus = HTMLElement.prototype.focus;
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
      this: HTMLElement,
      options?: FocusOptions,
    ) {
      if (this.closest('[inert]') == null) focus.call(this, options);
    });
    answering({ [`GET ${PATH}`]: ON, [`PUT ${PATH}/provider`]: ON });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change provider…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change provider' }));
    fireEvent.click(screen.getByRole('radio', { name: /OpenID Connect/u }));
    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type('Provider name', 'Okta');
    type('Issuer URL', 'https://o.okta.com');
    type('Client ID', 'client');
    type('Client secret', 'secret');
    fireEvent.click(screen.getByRole('button', { name: 'Save provider' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change provider…' })),
    );
  });

  it('asks before removing a provider', async () => {
    const sent = answering({ [`GET ${PATH}`]: ON, [`DELETE ${PATH}/provider`]: NOTHING });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Remove Okta…' }));
    expect(sent.some((one) => one.line.startsWith('DELETE'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Okta' }));

    await waitFor(() => expect(sent.some((one) => one.line.startsWith('DELETE'))).toBe(true));
  });
});
