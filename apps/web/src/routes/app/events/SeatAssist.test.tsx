import type {
  AssistantAnswer,
  AssistantTools,
  OrganisationEvent,
  ProposalAccepted,
  SeatingGuest,
  SeatingPlan,
} from '@soirely/api-client';
import { ApiError, readAssistantStream } from '@soirely/api-client';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { api } from '../../../api.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { AssistantPanel, AssistantProvider, AssistantTop } from './AssistantPanel.tsx';
import { useShowEvent } from './EventNav.tsx';
import { type SeatingBridge, shareBridge, sharePlan } from './assistantShared.ts';

const MANAGE = ['events.read', 'guests.read', 'seating.read', 'seating.manage'];

function event(permissions: string[]): OrganisationEvent {
  return {
    id: 'e1',
    name: 'Adaeze & Tunde',
    organisationId: 'org_1',
    permissions,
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

function guest(id: string, name: string | null, over: Partial<SeatingGuest> = {}): SeatingGuest {
  return {
    id,
    fullName: name,
    leadId: null,
    position: 0,
    reply: 'coming',
    groupId: null,
    groupName: null,
    seat: null,
    ...over,
  };
}

const SEATED = { kind: 'table', id: 't1', seat: 1 } as unknown as SeatingGuest['seat'];

const GUESTS = [
  guest('amaka', 'Amaka Eze', { groupName: 'Family' }),
  guest('amaka2', null, { leadId: 'amaka', groupName: 'Family' }),
  guest('amaka3', null, { leadId: 'amaka', groupName: 'Family' }),
  guest('sophie', 'Sophie Laurent'),
  guest('marc', 'Marc Laurent', { leadId: 'sophie' }),
  guest('marta', 'Marta Silva'),
  guest('kwame', 'Kwame Mensah'),
];

function plan(guests = GUESTS, proposal: SeatingPlan['proposal'] = null): SeatingPlan {
  return {
    tables: [
      { id: 't4', name: 'Table 4' },
      { id: 't8', name: 'Table 8' },
    ],
    guests,
    proposal,
  } as unknown as SeatingPlan;
}

const DRAFTING = {
  on: true,
  includedLeft: 12,
  includedTotal: 100,
  creditsPerDraft: 13,
  creditsLeft: 240,
  backOn: null,
};

const REFS = Object.fromEntries(
  GUESTS.map((one) => [
    `g${one.id}`,
    { guestId: one.id, name: one.fullName ?? 'Guest of Amaka Eze' },
  ]),
);

const PROPOSE: AssistantAnswer = {
  text: '',
  lookedAt: ['the seating plan: 2 tables', '7 guests without a seat'],
  references: REFS,
  interactionId: 'i1',
  toolCall: {
    name: 'propose_seats',
    callId: 'c1',
    args: {
      eventId: 'e1',
      tables: [],
      notPlaced: [
        {
          guests: ['gmarta'],
          reason: 'Her need asks for a seat near an exit; seat her by hand.',
        },
      ],
    },
  },
};

const RESULT = {
  parts: [
    {
      eventId: 'e1',
      tableId: 't4',
      seat: 8,
      guest: 'gsophie',
      why: 'Two chairs side by side.',
      stamp: 's4',
    },
    {
      eventId: 'e1',
      tableId: 't4',
      seat: 9,
      guest: 'gmarc',
      why: 'Two chairs side by side.',
      stamp: 's4',
    },
    {
      eventId: 'e1',
      tableId: 't8',
      seat: 5,
      guest: 'gamaka',
      why: 'Five chairs free together.',
      stamp: 's8',
    },
    {
      eventId: 'e1',
      tableId: 't8',
      seat: 6,
      guest: 'gamaka2',
      why: 'Five chairs free together.',
      stamp: 's8',
    },
    {
      eventId: 'e1',
      tableId: 't8',
      seat: 7,
      guest: 'gamaka3',
      why: 'Five chairs free together.',
      stamp: 's8',
    },
  ],
  leftOut: [
    {
      part: { guests: ['gkwame'], tableId: 't8' },
      reason: 'it seats them with someone from their Apart note',
    },
  ],
};

function accepted(accept: string[], refused: string[], moves = 3): ProposalAccepted {
  return {
    seating: { plan: null } as unknown as ProposalAccepted['seating'],
    moves: Array.from({ length: moves }, (_, at) => ({ guestId: `m${at}`, from: null, to: null })),
    apart: false,
    accepted: accept,
    refused,
  };
}

function served(events: [string, unknown][]): ReadableStream<Uint8Array> {
  const body = events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);

  return new ReadableStream({
    start(controller) {
      for (const frame of body) controller.enqueue(new TextEncoder().encode(frame));
      controller.close();
    },
  });
}

function streamed(answer: AssistantAnswer) {
  return (
    _eventId: string,
    _ask: unknown,
    onText: (fragment: string, references: AssistantAnswer['references']) => void,
  ) =>
    readAssistantStream(
      served([
        ['proposal', { toolCall: answer.toolCall }],
        ['looked_at', { lookedAt: answer.lookedAt, resources: [] }],
        ['usage', {}],
        [
          'done',
          {
            text: answer.text,
            references: answer.references,
            interactionId: answer.interactionId,
          },
        ],
      ]),
      onText,
      (problem) => new Error(JSON.stringify(problem)),
    );
}

interface Spies {
  tools: ReturnType<typeof vi.fn>;
  chat: ReturnType<typeof vi.fn>;
  call: ReturnType<typeof vi.fn>;
  accept: ReturnType<typeof vi.fn>;
  outcome: ReturnType<typeof vi.fn>;
  bridge: {
    take: ReturnType<typeof vi.fn>;
    seated: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  };
}

function spies(tools: AssistantTools = { tools: ['propose_seats'], drafting: DRAFTING }): Spies {
  vi.spyOn(api, 'assistantSwitch').mockResolvedValue({ on: true, ownerChanges: true } as never);
  const made: Spies = {
    tools: vi.fn().mockResolvedValue(tools),
    chat: vi.fn(streamed(PROPOSE)),
    call: vi.fn().mockResolvedValue(RESULT),
    accept: vi.fn(),
    outcome: vi.fn().mockResolvedValue(undefined),
    bridge: { take: vi.fn(), seated: vi.fn(), clear: vi.fn() },
  };
  vi.spyOn(api, 'assistantTools').mockImplementation(made.tools as never);
  vi.spyOn(api, 'streamAssistant').mockImplementation(made.chat as never);
  vi.spyOn(api, 'callAssistantTool').mockImplementation(made.call as never);
  vi.spyOn(api, 'acceptAssistantSeats').mockImplementation(made.accept as never);
  vi.spyOn(api, 'recordProposalOutcome').mockImplementation(made.outcome as never);
  shareBridge('e1', made.bridge as unknown as SeatingBridge);

  return made;
}

function Area({ permissions }: { permissions: string[] }) {
  useShowEvent('e1', event(permissions));

  return (
    <>
      <AssistantTop bell={<span>bell</span>} />
      <AssistantPanel area="seating" />
    </>
  );
}

async function open(permissions = MANAGE, seating: SeatingPlan = plan()) {
  sharePlan('e1', seating);
  render(
    <MemoryRouter>
      <AssistantProvider eventId="e1">
        <Area permissions={permissions} />
      </AssistantProvider>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
}

const EXPLAINS = 'I can answer questions here, but I do not draft or change anything.';
/** The floor plan's card says its own cost, in the same words (sc-3996). */
const CHIPS_COST = { selector: '.ap-cost' };
const chip = (name: string) => screen.queryByRole('button', { name });

async function proposed(made: Spies) {
  fireEvent.click(await screen.findByRole('button', { name: 'Seat everyone without a seat' }));
  await screen.findByText('A plan for 5 of 7 guests without a seat.', { selector: 'h3' });
  expect(made.call).toHaveBeenCalledWith('e1', {
    sessionId: expect.any(String),
    callId: 'c1',
    name: 'propose_seats',
    args: PROPOSE.toolCall?.args,
  });
}

const status = () => document.querySelector('.ap [role="status"][aria-live="polite"]')?.textContent;

beforeEach(() => {
  localStorage.clear();
  signedIn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  sharePlan('e1', null);
  shareBridge('e1', null);
});

describe('asking from Seating (sc-3993)', () => {
  it('offers the three chips and the cost line, and a chip asks in the Seating context', async () => {
    const made = spies();
    await open();

    expect(await screen.findByRole('button', { name: 'Seat the Family' })).toBeTruthy();
    expect(chip('Seat everyone without a seat')).toBeTruthy();
    expect(chip('Fill the tables with space')).toBeTruthy();
    expect(screen.getByText('12 of 100 included drafts left this month', CHIPS_COST)).toBeTruthy();
    expect(screen.queryByText(EXPLAINS)).toBeNull();
    expect(made.tools).toHaveBeenCalledWith('e1', 'seating');

    fireEvent.click(screen.getByRole('button', { name: 'Fill the tables with space' }));
    await waitFor(() => expect(made.chat).toHaveBeenCalled());
    expect(made.chat.mock.calls[0]?.[1]).toMatchObject({
      context: 'seating',
      resources: [
        'soirely://events/e1/seating-plan',
        'soirely://events/e1/seating-plan/without-seat',
      ],
      messages: [{ role: 'user', content: 'Fill the tables with space' }],
    });
  });

  it('leaves out Seat the {group} when no group has anyone without a seat', async () => {
    spies({ tools: ['propose_seats'], drafting: { ...DRAFTING, includedLeft: 0 } });
    await open(MANAGE, plan(GUESTS.map((one) => ({ ...one, groupName: null }))));

    expect(
      await screen.findByRole('button', { name: 'Seat everyone without a seat' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Seat the / })).toBeNull();
    expect(
      screen.getByText('A draft costs 13 credits · 240 credits left', CHIPS_COST),
    ).toBeTruthy();
  });

  it('says everyone has a seat in the chips’ place when nobody is left to seat', async () => {
    spies({ tools: [], drafting: DRAFTING });
    await open(MANAGE, plan(GUESTS.map((one) => ({ ...one, seat: SEATED }))));

    expect(await screen.findByText('Everyone who is coming has a seat.')).toBeTruthy();
    expect(chip('Seat everyone without a seat')).toBeNull();
    expect(screen.queryByText(/included drafts/, CHIPS_COST)).toBeNull();
  });

  it('gives way to an Auto-seat proposal on the plan', async () => {
    spies({ tools: [], drafting: DRAFTING });
    await open(MANAGE, plan(GUESTS, { by: 'Priya', at: '', tables: [], leftOver: [] }));

    expect(
      await screen.findByText(
        'Auto-seat by group has a proposal on this plan. Accept or discard it, then ask me to seat guests.',
      ),
    ).toBeTruthy();
    expect(chip('Seat everyone without a seat')).toBeNull();
  });

  it('is Explains only without seating.manage: no chips, no cost line, no tools asked for', async () => {
    const made = spies();
    await open(['events.read', 'seating.read']);

    expect(screen.getByText(EXPLAINS)).toBeTruthy();
    await act(async () => undefined);
    expect(chip('Seat everyone without a seat')).toBeNull();
    expect(made.tools).not.toHaveBeenCalled();
  });

  it('shows Questions only with drafting off', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    spies({ tools: [], drafting: { ...DRAFTING, on: false, backOn: '2027-01-01' } });
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));
    await open();

    expect(
      await screen.findByText(/^Drafting is off until .*2027, or sooner if credits are added\.$/),
    ).toBeTruthy();
    expect(chip('Seat everyone without a seat')).toBeNull();
  });
});

describe('the seating proposal (sc-3993)', () => {
  it('shows a row per table with first names and Why, then Not placed and Left out by name', async () => {
    const made = spies();
    await open();
    await proposed(made);

    const eight = screen.getByRole('heading', { name: 'Table 8' }).closest('li') as HTMLElement;
    expect(within(eight).getByText('3 people')).toBeTruthy();
    expect(within(eight).getByText('Amaka + 2')).toBeTruthy();
    expect(within(eight).getByText('Proposed')).toBeTruthy();
    expect(eight.textContent).toContain('Why: Five chairs free together.');
    const four = screen.getByRole('heading', { name: 'Table 4' }).closest('li') as HTMLElement;
    expect(within(four).getByText('Sophie and Marc')).toBeTruthy();

    const notPlaced = screen.getByRole('region', { name: 'Not placed' });
    expect(within(notPlaced).getByText('Marta Silva')).toBeTruthy();
    expect(notPlaced.textContent).toContain(
      'Not placed: Her need asks for a seat near an exit; seat her by hand.',
    );
    const leftOut = screen.getByRole('region', { name: 'Left out' });
    expect(within(leftOut).getByText('Kwame Mensah')).toBeTruthy();
    expect(leftOut.textContent).toContain(
      'Left out: it seats them with someone from their Apart note',
    );
    expect(screen.getByText('Looked at:').parentElement?.textContent).toContain(
      'the seating plan: 2 tables',
    );

    const order = [...document.querySelectorAll<HTMLButtonElement>('.sa-card button')].map(
      (one) => one.getAttribute('aria-label') ?? one.textContent,
    );
    expect(order).toEqual([
      'Accept Table 4',
      'Discard Table 4',
      'Accept Table 8',
      'Discard Table 8',
      'Accept all (5 guests)',
      'Discard',
    ]);
  });

  it('accepts one table, says so on the message bar with Undo, and Undo puts the row back', async () => {
    const made = spies();
    made.accept.mockResolvedValue(accepted(['t8'], []));
    await open();
    await proposed(made);

    fireEvent.click(screen.getByRole('button', { name: 'Accept Table 8' }));
    await screen.findByText('Seated · 3 people');
    expect(made.accept).toHaveBeenCalledWith('e1', 'c1', [
      {
        tableId: 't8',
        stamp: 's8',
        seats: [
          { guestId: 'amaka', seat: 5 },
          { guestId: 'amaka2', seat: 6 },
          { guestId: 'amaka3', seat: 7 },
        ],
      },
    ]);
    expect(made.bridge.take).toHaveBeenCalled();
    const [words, moves, undone] = made.bridge.seated.mock.calls[0] as [
      string,
      unknown[],
      () => void,
    ];
    expect(words).toBe('3 seated at Table 8. Guests aren’t told until you message them.');
    expect(moves).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Accept Table 8' })).toBeNull();

    act(() => undone());
    expect(screen.getByRole('button', { name: 'Accept Table 8' })).toBeTruthy();
  });

  it('names on a seated row only the guests it seated', async () => {
    const made = spies();
    made.accept.mockResolvedValue(accepted(['t8'], [], 2));
    await open();
    await proposed(made);
    act(() =>
      sharePlan(
        'e1',
        plan(GUESTS.map((one) => (one.id === 'amaka3' ? { ...one, seat: SEATED } : one))),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Accept Table 8' }));
    await screen.findByText('Seated · 2 people');
    const eight = screen.getByRole('heading', { name: 'Table 8' }).closest('li') as HTMLElement;
    expect(within(eight).getByText('Amaka + 1')).toBeTruthy();
  });

  it('refuses a changed table and keeps only its Discard', async () => {
    const made = spies();
    made.accept.mockRejectedValue(
      new ApiError(
        {
          type: 'https://soirely.com/errors/seating_proposal_changed',
          title: '',
          status: 409,
        } as never,
        new Response(null, { status: 409 }),
      ),
    );
    await open();
    await proposed(made);

    fireEvent.click(screen.getByRole('button', { name: 'Accept Table 8' }));
    const line = 'Table 8 changed since this was proposed. Ask again for Table 8.';
    await waitFor(() => expect(status()).toBe(line));
    const eight = screen.getByRole('heading', { name: 'Table 8' }).closest('li') as HTMLElement;
    expect(eight.className).toContain('is-stale');
    expect(within(eight).getByText(line, { selector: 'span' })).toBeTruthy();
    expect(within(eight).queryByRole('button', { name: 'Accept Table 8' })).toBeNull();
    expect(within(eight).getByRole('button', { name: 'Discard Table 8' })).toBeTruthy();
  });

  it('seats every unchanged table on Accept all and names the one refused', async () => {
    const made = spies();
    made.accept.mockResolvedValue(accepted(['t4'], ['t8'], 2));
    await open();
    await proposed(made);

    fireEvent.click(screen.getByRole('button', { name: 'Accept all (5 guests)' }));
    await screen.findByText('Seated · 2 people');
    expect(made.bridge.seated.mock.calls[0]?.[0]).toBe(
      '2 guests seated at 1 table. Table 8 changed since this was proposed. Ask again for Table 8.',
    );
    expect(screen.queryByRole('button', { name: /^Accept all/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Discard Table 8' })).toBeTruthy();
  });

  it('discards a row, its guests back under Without a seat, with no Undo', async () => {
    const made = spies();
    await open();
    await proposed(made);

    fireEvent.click(screen.getByRole('button', { name: 'Discard Table 4' }));
    const line = 'Table 4’s proposal discarded. Those 2 are back under Without a seat.';
    expect(screen.getByText(line, { selector: 'span' })).toBeTruthy();
    expect(status()).toBe(line);
    expect(made.bridge.seated).not.toHaveBeenCalled();
  });

  it('discards the card in one line, saying “The rest” once a table was accepted', async () => {
    const made = spies();
    await open();
    await proposed(made);

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(
      screen.getByText('This proposal is discarded. Those 5 are back under Without a seat.', {
        selector: 'span',
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Table 4' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Accept all/ })).toBeNull();
    await waitFor(() => expect(made.outcome).toHaveBeenCalledWith('i1', 'discarded'));
  });

  it('keeps an accepted row’s line when the rest is discarded, and records it partly accepted', async () => {
    const made = spies();
    made.accept.mockResolvedValue(accepted(['t8'], []));
    await open();
    await proposed(made);

    fireEvent.click(screen.getByRole('button', { name: 'Accept Table 8' }));
    await screen.findByText('Seated · 3 people');
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));

    expect(
      screen.getByText(
        'The rest of this proposal is discarded. Those 2 are back under Without a seat.',
        { selector: 'span' },
      ),
    ).toBeTruthy();
    expect(screen.getByText('Seated · 3 people')).toBeTruthy();
    await waitFor(() => expect(made.outcome).toHaveBeenCalledWith('i1', 'partly_accepted'));
  });

  it('records accepted once every table is seated', async () => {
    const made = spies();
    made.accept.mockResolvedValue(accepted(['t4', 't8'], [], 5));
    await open();
    await proposed(made);

    fireEvent.click(screen.getByRole('button', { name: 'Accept all (5 guests)' }));
    await waitFor(() => expect(made.outcome).toHaveBeenCalledWith('i1', 'accepted'));
    expect(made.outcome).toHaveBeenCalledOnce();
  });

  it('loses a guest a colleague seated, without a reload', async () => {
    const made = spies();
    await open();
    await proposed(made);

    act(() =>
      sharePlan(
        'e1',
        plan(
          GUESTS.map((one) =>
            one.id === 'sophie' || one.id === 'marc' ? { ...one, seat: SEATED } : one,
          ),
        ),
      ),
    );
    expect(screen.queryByRole('heading', { name: 'Table 4' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Accept all (3 guests)' })).toBeTruthy();

    act(() =>
      sharePlan(
        'e1',
        plan(
          GUESTS.map((one) =>
            one.id === 'sophie' || one.id === 'marc' || one.id === 'amaka3'
              ? { ...one, seat: SEATED }
              : one,
          ),
        ),
      ),
    );
    const eight = screen.getByRole('heading', { name: 'Table 8' }).closest('li') as HTMLElement;
    expect(within(eight).getByText('2 people')).toBeTruthy();
  });

  it('ends when an Auto-seat proposal arrives while rows are pending', async () => {
    const made = spies();
    await open();
    await proposed(made);

    act(() => sharePlan('e1', plan(GUESTS, { by: 'Priya', at: '', tables: [], leftOver: [] })));
    const line =
      'Auto-seat by group proposed since this. Ask again once that proposal is accepted or discarded.';
    expect(await screen.findByText(line, { selector: 'span' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Table 8' })).toBeNull();
    expect(status()).toBe(line);
  });
});
