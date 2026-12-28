import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { atWideWidth } from '../../../test-widths.ts';
import { routes } from '../../index.tsx';

const ADMIN = membership({
  role: { id: 'role_2', seededAs: 'administrator', name: null },
});

const LINE =
  'Your team’s questions, and the parts of an event they’re looking at, go to an AI model. Guests’ names and contact details are never sent.';

const SAVE = 'PUT /api/orgs/org_1/assistant';

function signedIn(organisation = membership()): void {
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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function problem(code: string, status: number): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

const DEFAULTS: Record<string, () => Response> = {
  'GET /api/orgs/org_1/export': () =>
    json({ owner: true, export: null, nextAllowedAt: null, nextAllowed: null }),
  'GET /api/orgs/org_1/email-domains': () => json({ plan: 'enterprise', domains: [] }),
  'GET /api/orgs/org_1/guest-data-retention': () =>
    json({
      plan: 'enterprise',
      leftEnterpriseAt: null,
      leftEnterprise: null,
      ownerChanges: true,
      periodDays: null,
      nextRun: null,
      firstRun: null,
      held: [],
    }),
};

function answering(answers: Record<string, (body: unknown) => Response | Promise<Response>>) {
  const sent: { line: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
    sent.push({ line, body });
    const answer = answers[line] ?? DEFAULTS[line];
    if (answer == null) throw new TypeError('Failed to fetch');

    return answer(body);
  });

  return sent;
}

function open() {
  return render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: ['/app/settings/data-and-control'],
      })}
    />,
  );
}

async function theSwitch(): Promise<HTMLElement> {
  return screen.findByRole('switch', { name: 'Assistant' });
}

beforeEach(() => atWideWidth());

afterEach(() => vi.restoreAllMocks());

describe('Data and control › Assistant (sc-3991)', () => {
  it('shows an owner a switch in Control, on by default, described by what is sent', async () => {
    signedIn();
    answering({ 'GET /api/orgs/org_1/assistant': () => json({ on: true, ownerChanges: true }) });
    open();

    const control = await theSwitch();
    expect(control.getAttribute('aria-checked')).toBe('true');
    expect(control.textContent).toContain('On');
    const described = control.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(described)?.textContent).toBe(LINE);
    expect(screen.queryByText('Only an owner can change this.')).toBeNull();
  });

  it('saves a flip at once and keeps it', async () => {
    signedIn();
    const sent = answering({
      'GET /api/orgs/org_1/assistant': () => json({ on: true, ownerChanges: true }),
      [SAVE]: (body) => json({ on: (body as { on: boolean }).on, ownerChanges: true }),
    });
    open();

    fireEvent.click(await theSwitch());

    await waitFor(() => expect(sent.filter((one) => one.line === SAVE)).toHaveLength(1));
    expect(sent.find((one) => one.line === SAVE)?.body).toEqual({ on: false });
    const control = await theSwitch();
    expect(control.getAttribute('aria-checked')).toBe('false');
    expect(control.textContent).toContain('Off');
  });

  it('stays usable while it saves, and saves the last position', async () => {
    signedIn();
    let release: () => void = () => undefined;
    const sent = answering({
      'GET /api/orgs/org_1/assistant': () => json({ on: true, ownerChanges: true }),
      [SAVE]: (body) => {
        const on = (body as { on: boolean }).on;
        if (on) return json({ on, ownerChanges: true });

        return new Promise<Response>((resolve) => {
          release = () => resolve(json({ on, ownerChanges: true }));
        });
      },
    });
    open();

    fireEvent.click(await theSwitch());
    fireEvent.click(await theSwitch());
    expect((await theSwitch()).getAttribute('aria-checked')).toBe('true');

    await act(async () => release());

    await waitFor(() =>
      expect(sent.filter((one) => one.line === SAVE).map((one) => one.body)).toEqual([
        { on: false },
        { on: true },
      ]),
    );
    await waitFor(async () =>
      expect((await theSwitch()).getAttribute('aria-checked')).toBe('true'),
    );
  });

  it('goes back with its word when the save fails, and says the assistant is still on', async () => {
    signedIn();
    answering({
      'GET /api/orgs/org_1/assistant': () => json({ on: true, ownerChanges: true }),
      [SAVE]: () => problem('internal_error', 500),
    });
    open();

    fireEvent.click(await theSwitch());

    const line = await screen.findByText(
      'Not saved, so the assistant is still on. Check your connection and try again.',
    );
    expect(line.closest('[aria-live="polite"]')).not.toBeNull();
    expect(line.closest('[role]')).toBeNull();
    const control = await theSwitch();
    expect(control.getAttribute('aria-checked')).toBe('true');
    expect(control.textContent).toContain('On');
    expect(control.getAttribute('aria-describedby')).toContain(line.closest('p')?.id ?? 'none');
  });

  it('says still off when a save from Off fails with no connection', async () => {
    signedIn();
    answering({ 'GET /api/orgs/org_1/assistant': () => json({ on: false, ownerChanges: true }) });
    open();

    fireEvent.click(await theSwitch());

    expect(
      await screen.findByText(
        'Not saved, so the assistant is still off. Check your connection and try again.',
      ),
    ).toBeDefined();
    expect((await theSwitch()).getAttribute('aria-checked')).toBe('false');
  });

  it('becomes an admin’s row when the save is refused owner_required', async () => {
    signedIn();
    answering({
      'GET /api/orgs/org_1/assistant': () => json({ on: true, ownerChanges: true }),
      [SAVE]: () => problem('owner_required', 403),
    });
    open();

    fireEvent.click(await theSwitch());

    await waitFor(() => expect(screen.queryByRole('switch', { name: 'Assistant' })).toBeNull());
    const said = document.querySelector('.dc-assistant-said') as HTMLElement;
    expect(within(said).getByText('Only an owner can change this.')).toBeDefined();
    expect(screen.queryByText(/Not saved/)).toBeNull();
    expect(screen.getAllByText('Only an owner can change this.')).toHaveLength(2);
    expect(within(said.closest('li') as HTMLElement).getByText('On')).toBeDefined();
  });

  it('shows what was saved elsewhere when the page refreshes on reconnecting', async () => {
    signedIn();
    let saved = () => json({ on: true, ownerChanges: true });
    answering({ 'GET /api/orgs/org_1/assistant': () => saved() });
    open();

    expect((await theSwitch()).getAttribute('aria-checked')).toBe('true');
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    saved = () => json({ on: false, ownerChanges: false });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    await waitFor(() => expect(screen.queryByRole('switch', { name: 'Assistant' })).toBeNull());
    const row = screen.getByText('Only an owner can change this.').closest('li');
    expect(within(row as HTMLElement).getByText('Off')).toBeDefined();
  });

  it('shows an admin its state in words, with no switch', async () => {
    signedIn(ADMIN);
    answering({ 'GET /api/orgs/org_1/assistant': () => json({ on: false, ownerChanges: false }) });
    open();

    const row = (await screen.findByText('Only an owner can change this.')).closest('li');
    expect(screen.queryByRole('switch')).toBeNull();
    expect(within(row as HTMLElement).getByText('Off')).toBeDefined();
  });
});

describe('Data and control › Assistant, the country not served (sc-159250)', () => {
  const CHINA =
    'The assistant isn’t offered to organisations in China, because Anthropic, the AI provider it runs on, doesn’t serve it there.';

  it.each([
    ['an owner', undefined, true],
    ['an admin', ADMIN, false],
  ])('shows %s Off in words with the reason, and no switch', async (_who, organisation, owns) => {
    signedIn(organisation);
    answering({
      'GET /api/orgs/org_1/assistant': () =>
        json({ on: true, ownerChanges: owns, notOfferedIn: 'CN' }),
    });
    open();

    const line = await screen.findByText(CHINA);
    const row = line.closest('li') as HTMLElement;
    expect(within(row).getByText('Assistant')).toBeDefined();
    expect(within(row).getByText('Off')).toBeDefined();
    expect(within(row).queryByText('On')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByText('Only an owner can change this.')).toBeNull();
  });

  it('names the country as Settings › General names it', async () => {
    signedIn();
    answering({
      'GET /api/orgs/org_1/assistant': () =>
        json({ on: false, ownerChanges: true, notOfferedIn: 'HK' }),
    });
    open();

    expect(
      await screen.findByText(
        'The assistant isn’t offered to organisations in Hong Kong SAR China, because Anthropic, the AI provider it runs on, doesn’t serve it there.',
      ),
    ).toBeDefined();
  });

  it('gives the owner the switch back as it was left once the country is served', async () => {
    signedIn();
    let saved = () => json({ on: true, ownerChanges: true, notOfferedIn: 'CN' });
    answering({ 'GET /api/orgs/org_1/assistant': () => saved() });
    open();

    await screen.findByText(CHINA);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    saved = () => json({ on: false, ownerChanges: true, notOfferedIn: null });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    expect((await theSwitch()).getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByText(CHINA)).toBeNull();
  });
});
