import type { AssistantAnswer, AssistantTools, OrganisationEvent } from '@soirely/api-client';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../../api.ts';
import type { NavArea } from '../../../components/eventSideAreas.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { AssistantPanel, AssistantProvider, AssistantTop } from './AssistantPanel.tsx';
import type { Composed } from '@soirely/api-client';
import { useShowEvent } from './EventNav.tsx';
import {
  type ComposerLink,
  shareComposer,
  sharedDraftNow,
  takeWaiting,
} from './messageDraftStore.ts';

const MANAGE = ['events.read', 'guests.read', 'messages.read', 'messages.manage'];

function event(permissions: string[]): OrganisationEvent {
  return {
    id: 'e1',
    name: 'Adaeze & Tunde',
    organisationId: 'org_1',
    permissions,
    phase: 'live',
    concludedAt: null,
    startsAt: '2099-11-05T15:00:00Z',
    endsAt: '2099-11-05T23:00:00Z',
    timeZone: 'Africa/Lagos',
  } as unknown as OrganisationEvent;
}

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

const DRAFTING = {
  on: true,
  includedLeft: 12,
  includedTotal: 100,
  creditsPerDraft: 13,
  creditsLeft: 240,
  backOn: null,
};

const REMINDER = 'Draft a reminder to those who haven’t replied';
const SUMMARISE = 'Summarise where we stand';
const WHATS_LATE = 'What’s late?';

const PROPOSE: AssistantAnswer = {
  text: '',
  lookedAt: ['the event’s details'],
  references: {},
  interactionId: 'i1',
  toolCall: {
    name: 'propose_message',
    callId: 'c1',
    args: { eventId: 'e1', conditions: [{ type: 'notReplied' }] },
  },
};

const DRAFT = {
  parts: [
    {
      eventId: 'e1',
      conditions: [{ type: 'notReplied' }],
      count: 61,
      subject: 'Can you still make it?',
      message: 'greeting, would you let us know by Friday?',
    },
  ],
  leftOut: [],
};

interface Spies {
  tools: ReturnType<typeof vi.fn>;
  chat: ReturnType<typeof vi.fn>;
  call: ReturnType<typeof vi.fn>;
  outcome: ReturnType<typeof vi.fn>;
}

function spies(
  tools: AssistantTools = { tools: ['propose_message'], drafting: DRAFTING },
  result: unknown = DRAFT,
): Spies {
  vi.spyOn(api, 'assistantSwitch').mockResolvedValue({ on: true, ownerChanges: true } as never);
  vi.spyOn(api, 'audienceMatch').mockResolvedValue({
    count: 61,
    conditions: [{ type: 'notReplied' }],
    guests: [],
  });
  const made: Spies = {
    tools: vi.fn().mockResolvedValue(tools),
    chat: vi.fn().mockResolvedValue(PROPOSE),
    call: vi.fn().mockResolvedValue(result),
    outcome: vi.fn().mockResolvedValue(undefined),
  };
  vi.spyOn(api, 'assistantTools').mockImplementation(made.tools as never);
  vi.spyOn(api, 'streamAssistant').mockImplementation(made.chat as never);
  vi.spyOn(api, 'callAssistantTool').mockImplementation(made.call as never);
  vi.spyOn(api, 'recordProposalOutcome').mockImplementation(made.outcome as never);

  return made;
}

function Area({ permissions, area }: { permissions: string[]; area: NavArea }) {
  useShowEvent('e1', event(permissions));

  return (
    <>
      <AssistantTop bell={<span>bell</span>} />
      <AssistantPanel area={area} />
    </>
  );
}

async function open(area: NavArea = 'messages', permissions = MANAGE) {
  render(
    <MemoryRouter initialEntries={['/here']}>
      <AssistantProvider eventId="e1">
        <Routes>
          <Route path="/here" element={<Area permissions={permissions} area={area} />} />
          <Route path="/app/events/:eventId/messages" element={<p>Messages</p>} />
        </Routes>
      </AssistantProvider>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
}

function composer(held: Composed | null): ComposerLink & {
  open: ReturnType<typeof vi.fn>;
  replace: ReturnType<typeof vi.fn>;
  undo: ReturnType<typeof vi.fn>;
  keep: ReturnType<typeof vi.fn>;
} {
  const link = { held, open: vi.fn(), replace: vi.fn(), undo: vi.fn(), keep: vi.fn() };
  shareComposer('e1', link);

  return link;
}

const status = () => document.querySelector('.ap [role="status"][aria-live="polite"]')?.textContent;

async function drafted(made: Spies) {
  fireEvent.click(await screen.findByRole('button', { name: REMINDER }));
  await screen.findByText('Draft for Hasn’t replied · 61', { selector: 'h3' });
  expect(made.chat.mock.calls[0]?.[1]).toMatchObject({
    context: 'messages',
    resources: ['soirely://events/e1'],
    messages: [{ role: 'user', content: REMINDER }],
  });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
  localStorage.clear();
  signedIn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  shareComposer('e1', null);
  takeWaiting('e1');
});

describe('drafting a message (sc-3994)', () => {
  it('offers the reminder before the event with the cost line, in Messages’ context', async () => {
    const made = spies();
    await open();

    expect(await screen.findByRole('button', { name: REMINDER })).toBeTruthy();
    expect(screen.getByText('12 of 100 included drafts left this month')).toBeTruthy();
    expect(made.tools).toHaveBeenCalledWith('e1', 'messages');
    await drafted(made);
    expect(screen.getByText('Can you still make it?')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Greeting, filled in for each guest' })).toBeTruthy();
    expect(status()).toBe('Draft for Hasn’t replied · 61');
  });

  it('uses the draft in an empty New message and records it accepted', async () => {
    const made = spies();
    const link = composer(null);
    await open();
    await drafted(made);

    fireEvent.click(screen.getByRole('button', { name: 'Use it in Messages' }));
    expect(link.open).toHaveBeenCalledWith({
      who: { kind: 'conditions', conditions: [{ type: 'notReplied' }], pick: 'notReplied' },
      subject: 'Can you still make it?',
      message: 'greeting, would you let us know by Friday?',
    });
    expect(
      await screen.findByText('In New message. Nothing is sent until you send it.', {
        selector: '.dm-note',
      }),
    ).toBeTruthy();
    await waitFor(() => expect(made.outcome).toHaveBeenCalledWith('i1', 'accepted'));
  });

  it('asks before replacing words in New message, and Undo puts them back', async () => {
    const made = spies();
    const mine: Composed = { who: { kind: 'all' }, subject: 'Mine', message: 'My words' };
    const link = composer(mine);
    await open();
    await drafted(made);

    expect(
      screen.getByText(
        'New message already has your words. Use this draft in their place, or keep yours.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use this draft' }));
    expect(link.replace).toHaveBeenCalled();
    expect(
      await screen.findByText('Used in New message: To, Subject and Message replaced.', {
        selector: 'p:not([role])',
      }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(link.undo).toHaveBeenCalled();
    await waitFor(() => expect(status()).toBe('Your To, Subject and Message are back.'));
    expect(screen.getByRole('button', { name: 'Keep mine' })).toBeTruthy();
  });

  it('keeps the person’s words with Keep mine, and records the draft discarded', async () => {
    const made = spies();
    const link = composer({ who: { kind: 'all' }, subject: 'Mine', message: '' });
    await open();
    await drafted(made);

    fireEvent.click(screen.getByRole('button', { name: 'Keep mine' }));
    expect(link.keep).toHaveBeenCalledOnce();
    expect(
      await screen.findByText('Kept yours. The draft is gone, and nothing was sent.', {
        selector: 'span',
      }),
    ).toBeTruthy();
    await waitFor(() => expect(made.outcome).toHaveBeenCalledWith('i1', 'discarded'));
  });

  it('shows a draft left out whole with its reason, and only Discard', async () => {
    const made = spies(undefined, {
      parts: [],
      leftOut: [{ part: { eventId: 'e1' }, reason: 'it names something you can’t see here' }],
    });
    await open();
    fireEvent.click(await screen.findByRole('button', { name: REMINDER }));

    const card = (await screen.findByText('Left out:')).closest('section');
    expect(card?.textContent).toContain('it names something you can’t see here');
    expect(
      within(card as HTMLElement)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Discard']);
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(made.outcome).toHaveBeenCalledWith('i1', 'discarded'));
  });

  it('from Overview, Use it opens Messages with the draft waiting for New message', async () => {
    const made = spies();
    await open('overview');
    await drafted(made);

    fireEvent.click(screen.getByRole('button', { name: 'Use it in Messages' }));
    expect(await screen.findByText('Messages')).toBeTruthy();
    expect(sharedDraftNow('e1').waiting?.subject).toBe('Can you still make it?');
  });

  it('offers Questions only with drafting off, and no chips', async () => {
    spies({ tools: [], drafting: { ...DRAFTING, on: false, backOn: '2099-12-01' } });
    await open();

    expect(await screen.findByText(/Drafting is off until/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: REMINDER })).toBeNull();
  });

  it('on Overview, offers sc-3992’s two questions first and the reminder third in one row, with its cost line', async () => {
    spies();
    await open('overview');

    await screen.findByRole('button', { name: REMINDER });
    expect(
      [...document.querySelectorAll('.ap button')]
        .map((one) => one.textContent)
        .filter((words) => [SUMMARISE, WHATS_LATE, REMINDER].includes(words ?? '')),
    ).toEqual([SUMMARISE, WHATS_LATE, REMINDER]);
    expect(screen.getAllByText('12 of 100 included drafts left this month')).toHaveLength(1);
    const row = screen.getByRole('button', { name: REMINDER }).parentElement;
    expect(row?.contains(screen.getByRole('button', { name: SUMMARISE }))).toBe(true);
    const cost = screen.getByText('12 of 100 included drafts left this month');
    expect(screen.getByRole('button', { name: REMINDER }).getAttribute('aria-describedby')).toBe(
      cost.id,
    );
    expect(screen.getByRole('button', { name: SUMMARISE }).hasAttribute('aria-describedby')).toBe(
      false,
    );
    expect(screen.getByRole('button', { name: WHATS_LATE }).hasAttribute('aria-describedby')).toBe(
      false,
    );
  });

  it('on Overview, keeps focus on a question when the reminder arrives beside it', async () => {
    const made = spies();
    let answer: (tools: AssistantTools) => void = () => undefined;
    made.tools.mockReturnValue(new Promise<AssistantTools>((resolve) => (answer = resolve)));
    await open('overview');

    const summarise = await screen.findByRole('button', { name: SUMMARISE });
    summarise.focus();
    answer({ tools: ['propose_message'], drafting: DRAFTING });

    await screen.findByRole('button', { name: REMINDER });
    expect(document.activeElement).toBe(summarise);
  });

  it('on Overview with drafting off, keeps sc-3992’s two questions and offers no draft', async () => {
    spies({ tools: [], drafting: { ...DRAFTING, on: false, backOn: '2099-12-01' } });
    await open('overview');

    expect(await screen.findByText(/Drafting is off until/)).toBeTruthy();
    expect(screen.getByRole('button', { name: SUMMARISE })).toBeTruthy();
    expect(screen.getByRole('button', { name: WHATS_LATE })).toBeTruthy();
    expect(screen.queryByRole('button', { name: REMINDER })).toBeNull();
    expect(screen.queryByText(/included drafts left|credits left/)).toBeNull();
  });

  it('drafts nothing for someone without messages.manage', async () => {
    const made = spies();
    await open('messages', ['events.read', 'messages.read']);

    expect(
      await screen.findByText(
        'I can answer questions here, but I do not draft or change anything.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: REMINDER })).toBeNull();
    expect(made.tools).not.toHaveBeenCalledWith('e1', 'messages');
  });
});
