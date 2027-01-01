import type {
  AssistantAnswer,
  AssistantTools,
  OrganisationEvent,
  Schedule,
  ScheduleItem,
} from '@soirely/api-client';
import { ApiError, readAssistantStream } from '@soirely/api-client';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { api } from '../../../api.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { AssistantPanel, AssistantProvider, AssistantTop } from './AssistantPanel.tsx';
import { type ScheduleBridge, shareSchedule, shareScheduleBridge } from './assistantShared.ts';
import { useShowEvent } from './EventNav.tsx';

const MANAGE = ['events.read', 'run_of_show.read', 'run_of_show.manage'];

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

function item(id: string, title: string, wall: string, over: Partial<ScheduleItem> = {}) {
  return {
    id,
    title,
    startsAt: `${wall}:00+01:00`,
    startedAt: null,
    endedAt: null,
    skipped: false,
    day: wall.slice(0, 10),
    lengthMinutes: 45,
    place: null,
    ownerName: null,
    ownerRole: null,
    note: null,
    fixedTime: false,
    showToGuests: false,
    course: null,
    courseNotice: false,
    version: 1,
    ...over,
  } satisfies ScheduleItem;
}

const PHOTOS = item('photos', 'Photos', '2026-11-06T15:00', {
  version: 3,
  ownerName: 'Tobi Ade',
  ownerRole: 'Photographer',
  note: 'Family first',
  showToGuests: true,
  course: { id: 'k1', name: 'Starter' },
});
const SPEECHES = item('speeches', 'Speeches', '2026-11-06T19:30', {
  version: 2,
  lengthMinutes: 30,
  place: 'Ballroom',
});

function schedule(items: ScheduleItem[] = [PHOTOS, SPEECHES]): Schedule {
  return {
    timeZone: 'Africa/Lagos',
    earliest: '2026-11-06T02:00:00+01:00',
    latest: '2026-11-07T02:00:00+01:00',
    itemsMaximum: 200,
    items,
  };
}

const DRAFTING = {
  on: true,
  includedLeft: 12,
  includedTotal: 100,
  creditsPerDraft: 13,
  creditsLeft: 240,
  backOn: null,
};

const PROPOSE: AssistantAnswer = {
  text: '',
  lookedAt: ['the event’s details', '2 schedule items'],
  references: {},
  interactionId: 'i1',
  toolCall: {
    name: 'propose_running_order',
    callId: 'c1',
    args: { eventId: 'e1', additions: [], moves: [] },
  },
};

const NEW = {
  eventId: 'e1',
  itemId: '',
  version: 0,
  wasStartsAt: '',
  wasLengthMinutes: -1,
};

const RESULT = {
  parts: [
    {
      ...NEW,
      startsAt: '2026-11-06T14:45',
      lengthMinutes: 15,
      title: 'Signing the register',
      place: '',
      ownerName: 'Father Okafor',
      ownerRole: 'Officiant',
    },
    {
      eventId: 'e1',
      itemId: 'photos',
      version: 3,
      startsAt: '2026-11-06T15:05',
      lengthMinutes: 55,
      title: 'Photos',
      place: '',
      ownerName: 'Tobi Ade',
      ownerRole: 'Photographer',
      wasStartsAt: '2026-11-06T15:00',
      wasLengthMinutes: 45,
    },
    {
      eventId: 'e1',
      itemId: 'speeches',
      version: 2,
      startsAt: '2026-11-06T19:10',
      lengthMinutes: 30,
      title: 'Speeches',
      place: 'Ballroom',
      ownerName: '',
      ownerRole: '',
      wasStartsAt: '2026-11-06T19:30',
      wasLengthMinutes: 30,
    },
    {
      ...NEW,
      startsAt: '2026-11-07T00:45',
      lengthMinutes: 15,
      title: 'Send-off',
      place: 'Garden',
      ownerName: '',
      ownerRole: '',
    },
  ],
  leftOut: [
    {
      part: {
        eventId: 'e1',
        itemId: 'ceremony',
        version: 1,
        startsAt: '2026-11-06T14:15',
        lengthMinutes: 45,
        title: 'Ceremony',
        place: '',
        ownerName: '',
        ownerRole: '',
        wasStartsAt: '2026-11-06T14:00',
        wasLengthMinutes: 45,
      },
      reason: 'it moves an item with a fixed time',
    },
    {
      part: { itemId: 'hidden', startsAt: '2026-11-06T16:00', lengthMinutes: 10 },
      reason: 'it names something you can’t see here',
    },
  ],
};

function problem(status: number, code: string): ApiError {
  return new ApiError(
    { type: `https://soirely.com/errors/${code}`, title: code, status } as never,
    new Response(null, { status }),
  );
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
  add: ReturnType<typeof vi.fn>;
  change: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  outcome: ReturnType<typeof vi.fn>;
  take: ReturnType<typeof vi.fn>;
}

let made = 0;

function spies(tools: AssistantTools = { tools: ['propose_running_order'], drafting: DRAFTING }) {
  let now = schedule();
  made = 0;
  const keep = (next: Schedule) => {
    now = next;
    shareSchedule('e1', next);
    return next;
  };
  vi.spyOn(api, 'assistantSwitch').mockResolvedValue({ on: true, ownerChanges: true } as never);
  const spied: Spies = {
    tools: vi.fn().mockResolvedValue(tools),
    chat: vi.fn(streamed(PROPOSE)),
    call: vi.fn().mockResolvedValue(RESULT),
    add: vi.fn((_: string, details: { title: string; startsAt: string }) => {
      made += 1;
      const added = item(`new-${made}`, details.title, details.startsAt, { version: 1 });

      return Promise.resolve({ schedule: keep(schedule([...now.items, added])), itemId: added.id });
    }),
    change: vi.fn(
      (_: string, itemId: string, details: { startsAt: string; lengthMinutes: number }) => {
        const was = now.items.find((one) => one.id === itemId) as ScheduleItem;
        const moved = {
          ...was,
          startsAt: `${details.startsAt}:00+01:00`,
          lengthMinutes: details.lengthMinutes,
          version: was.version + 1,
        };

        return Promise.resolve({
          schedule: keep(schedule(now.items.map((one) => (one.id === itemId ? moved : one)))),
          itemId,
        });
      },
    ),
    remove: vi.fn((_: string, itemId: string) =>
      Promise.resolve(keep(schedule(now.items.filter((one) => one.id !== itemId)))),
    ),
    outcome: vi.fn().mockResolvedValue(undefined),
    take: vi.fn(),
  };
  vi.spyOn(api, 'assistantTools').mockImplementation(spied.tools as never);
  vi.spyOn(api, 'streamAssistant').mockImplementation(spied.chat as never);
  vi.spyOn(api, 'callAssistantTool').mockImplementation(spied.call as never);
  vi.spyOn(api, 'addScheduleItem').mockImplementation(spied.add as never);
  vi.spyOn(api, 'changeScheduleItem').mockImplementation(spied.change as never);
  vi.spyOn(api, 'deleteScheduleItem').mockImplementation(spied.remove as never);
  vi.spyOn(api, 'recordProposalOutcome').mockImplementation(spied.outcome as never);
  vi.spyOn(api, 'schedule').mockImplementation(() => Promise.resolve(now));
  shareSchedule('e1', now);
  shareScheduleBridge('e1', { take: spied.take } as ScheduleBridge);

  return spied;
}

function Area({ permissions }: { permissions: string[] }) {
  useShowEvent('e1', event(permissions));

  return (
    <>
      <AssistantTop bell={<span>bell</span>} />
      <AssistantPanel area="schedule" />
    </>
  );
}

async function open(permissions = MANAGE) {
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
const DRAFT = 'Draft a running order';
const SPEECH = 'Fit a 30-minute speech before dinner';
const chip = (name: string) => screen.queryByRole('button', { name });
const button = (name: string) => screen.getByRole('button', { name });
const lineOf = (title: string) =>
  screen.getByRole('heading', { name: title, level: 4 }).closest('li') as HTMLElement;
const status = () => document.querySelector('.ap [role="status"][aria-live="polite"]')?.textContent;
const input = () => screen.getByRole('textbox', { name: 'Ask about this event' });

async function proposed(spied: Spies) {
  fireEvent.click(await screen.findByRole('button', { name: DRAFT }));
  await screen.findByRole('heading', { name: '4 changes for the schedule' });
  expect(spied.call).toHaveBeenCalledWith('e1', {
    sessionId: expect.any(String),
    callId: 'c1',
    name: 'propose_running_order',
    args: PROPOSE.toolCall?.args,
  });
}

beforeEach(() => {
  localStorage.clear();
  signedIn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  shareSchedule('e1', null);
  shareScheduleBridge('e1', null);
});

describe('asking from Schedule (sc-3995)', () => {
  it('offers both chips over the cost line, which describes each, and a chip asks in the Schedule context', async () => {
    const spied = spies();
    await open();

    const draft = await screen.findByRole('button', { name: DRAFT });
    const cost = screen.getByText('12 of 100 included drafts left this month');
    expect(chip(SPEECH)?.getAttribute('aria-describedby')).toBe(cost.id);
    expect(draft.getAttribute('aria-describedby')).toBe(cost.id);
    expect(screen.queryByText(EXPLAINS)).toBeNull();
    expect(spied.tools).toHaveBeenCalledWith('e1', 'schedule');

    fireEvent.click(draft);
    await waitFor(() => expect(spied.chat).toHaveBeenCalled());
    expect(spied.chat.mock.calls[0]?.[1]).toMatchObject({
      context: 'schedule',
      resources: ['soirely://events/e1', 'soirely://events/e1/schedule'],
      messages: [{ role: 'user', content: DRAFT }],
    });
  });

  it('says what a draft costs in credits once the included drafts are spent, and reads it again after a draft', async () => {
    const spied = spies({
      tools: ['propose_running_order'],
      drafting: { ...DRAFTING, includedLeft: 0 },
    });
    await open();

    expect(await screen.findByText('A draft costs 13 credits · 240 credits left')).toBeTruthy();
    await proposed(spied);
    await waitFor(() => expect(spied.tools).toHaveBeenCalledTimes(2));
  });

  it('shows no cost line on a plan whose drafts have no cap', async () => {
    spies({
      tools: ['propose_running_order'],
      drafting: { ...DRAFTING, includedTotal: 'unlimited', includedLeft: 'unlimited' },
    });
    await open();

    expect(await screen.findByRole('button', { name: DRAFT })).toBeTruthy();
    expect(screen.queryByText(/drafts left|A draft costs/)).toBeNull();
  });

  it('is Explains only with run_of_show.read alone: no chips, no cost line, no tools asked for', async () => {
    const spied = spies();
    await open(['events.read', 'run_of_show.read']);

    expect(screen.getByText(EXPLAINS)).toBeTruthy();
    await act(async () => undefined);
    expect(chip(DRAFT)).toBeNull();
    expect(screen.queryByText(/drafts left/)).toBeNull();
    expect(spied.tools).not.toHaveBeenCalled();
  });

  it('shows Questions only with drafting off, and no chips', async () => {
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
    expect(chip(DRAFT)).toBeNull();
    expect(chip(SPEECH)).toBeNull();
  });

  it('answers in words with no card when there is nothing to place', async () => {
    const spied = spies();
    spied.chat.mockImplementation(
      streamed({
        ...PROPOSE,
        text: 'This schedule has no dinner, so there is nothing to fit the speech before.',
        toolCall: null,
      }),
    );
    await open();

    fireEvent.click(await screen.findByRole('button', { name: SPEECH }));
    expect(
      await screen.findByText(
        'This schedule has no dinner, so there is nothing to fit the speech before.',
      ),
    ).toBeTruthy();
    expect(spied.call).not.toHaveBeenCalled();
    expect(document.querySelector('.ra-card')).toBeNull();
  });
});

describe('the running order card (sc-3995)', () => {
  it('lists new and changed lines in time order, then what was left out', async () => {
    const spied = spies();
    await open();
    await proposed(spied);

    expect(screen.getByText('Fri, Nov 6')).toBeTruthy();
    const signing = lineOf('Signing the register');
    expect(within(signing).getByText('New item')).toBeTruthy();
    expect(signing.textContent).toContain('14:45 · 15 min');
    expect(signing.textContent).toContain('Main · Officiant · Father Okafor');
    const photos = lineOf('Photos');
    expect(within(photos).getByText('Change')).toBeTruthy();
    expect(photos.textContent).toContain('Starts15:00 →  to 15:05');
    expect(photos.textContent).toContain('Lasts45 min →  to 55 min');
    const speeches = lineOf('Speeches');
    expect(speeches.textContent).toContain('Starts19:30');
    expect(speeches.textContent).not.toContain('Lasts');
    expect(speeches.textContent).toContain('Ballroom · No owner');

    const leftOut = screen.getByRole('region', { name: 'Left out' });
    expect(within(leftOut).getByText('Fri, Nov 6, 14:15 · Ceremony')).toBeTruthy();
    expect(leftOut.textContent).toContain('Left out: it moves an item with a fixed time');
    expect(leftOut.textContent).toContain('Left out: it names something you can’t see here');
    expect(leftOut.textContent).not.toContain('16:00');
    expect(screen.getByText('Looked at:').parentElement?.textContent).toContain('2 schedule items');

    const order = [...document.querySelectorAll<HTMLButtonElement>('.ra-card button')].map(
      (one) => one.getAttribute('aria-label') ?? one.textContent,
    );
    expect(order).toEqual([
      'Accept Signing the register, 14:45',
      'Discard Signing the register, 14:45',
      'Accept Photos, 15:05',
      'Discard Photos, 15:05',
      'Accept Speeches, 19:10',
      'Discard Speeches, 19:10',
      'Accept Send-off, Sat 00:45',
      'Discard Send-off, Sat 00:45',
      'Accept all',
      'Discard',
    ]);
    expect(status()).toBe('4 changes for the schedule');
  });

  it('shows Nothing to accept, not charged, when every line was left out', async () => {
    const spied = spies();
    spied.call.mockResolvedValue({ parts: [], leftOut: RESULT.leftOut });
    await open();

    fireEvent.click(await screen.findByRole('button', { name: DRAFT }));
    expect(await screen.findByRole('heading', { name: 'Nothing to accept' })).toBeTruthy();
    expect(
      screen.getByText('Every line was left out, so this draft was not charged.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Accept all' })).toBeNull();
  });

  it('accepts a new item naming the call, shows it on the page, and moves to the next Accept', async () => {
    const spied = spies();
    await open();
    await proposed(spied);

    fireEvent.click(button('Accept Signing the register, 14:45'));
    await waitFor(() => expect(within(lineOf('Signing the register')).getByText('Added')));
    expect(spied.add).toHaveBeenCalledWith(
      'e1',
      {
        title: 'Signing the register',
        startsAt: '2026-11-06T14:45',
        lengthMinutes: 15,
        place: null,
        ownerName: 'Father Okafor',
        ownerRole: 'Officiant',
        note: null,
        fixedTime: false,
        showToGuests: false,
      },
      'c1',
    );
    expect(spied.take).toHaveBeenCalledOnce();
    expect(screen.getByText('Signing the register added.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(button('Accept Photos, 15:05')));
    expect(screen.queryByRole('button', { name: 'Accept Signing the register, 14:45' })).toBeNull();
  });

  it('accepts a change with the version it was proposed from, every other field as it was', async () => {
    const spied = spies();
    await open();
    await proposed(spied);

    fireEvent.click(button('Accept Photos, 15:05'));
    await waitFor(() => expect(within(lineOf('Photos')).getByText('Saved')));
    expect(spied.change).toHaveBeenCalledWith(
      'e1',
      'photos',
      {
        title: 'Photos',
        startsAt: '2026-11-06T15:05',
        lengthMinutes: 55,
        place: null,
        ownerName: 'Tobi Ade',
        ownerRole: 'Photographer',
        note: 'Family first',
        fixedTime: false,
        showToGuests: true,
      },
      3,
      'c1',
    );
    expect(screen.getByText('Photos saved.')).toBeTruthy();
  });

  it('reads the schedule again when the page holds an older version than the line', async () => {
    const spied = spies();
    await open();
    await proposed(spied);
    const older = { ...PHOTOS, version: 2, note: 'Couple first', fixedTime: true };
    shareSchedule('e1', schedule([older, SPEECHES]));

    fireEvent.click(button('Accept Photos, 15:05'));
    await waitFor(() => expect(within(lineOf('Photos')).getByText('Saved')));
    expect(spied.change).toHaveBeenCalledWith(
      'e1',
      'photos',
      expect.objectContaining({ note: 'Family first', fixedTime: false }),
      3,
      'c1',
    );
  });

  it.each([
    [
      412,
      'precondition_failed',
      'Photos',
      'Accept Photos, 15:05',
      'Changed since this was proposed',
    ],
    [404, 'not_found', 'Photos', 'Accept Photos, 15:05', 'Deleted since this was proposed'],
    [
      409,
      'schedule_item_limit',
      'Signing the register',
      'Accept Signing the register, 14:45',
      'This schedule has 200 items, the most an event can hold. Delete one to add another. Nothing was saved.',
    ],
  ])('refuses a %i alone, keeping its Discard', async (code, type, title, accept, words) => {
    const spied = spies();
    (title === 'Photos' ? spied.change : spied.add).mockRejectedValueOnce(problem(code, type));
    await open();
    await proposed(spied);

    fireEvent.click(button(accept));
    await waitFor(() => expect(status()).toBe(`${title}: ${words}`));
    const line = lineOf(title);
    expect(within(line).getByText(words)).toBeTruthy();
    expect(within(line).queryByRole('button', { name: accept })).toBeNull();
    expect(within(line).getByRole('button', { name: accept.replace('Accept', 'Discard') }));
    expect(button('Accept Speeches, 19:10')).toBeTruthy();
    expect(button('Accept all')).toBeTruthy();
  });

  it.each([
    ['a 422', problem(422, 'validation_failed')],
    ['a network error', new TypeError('Failed to fetch')],
  ])(
    'leaves a line open under Not saved after %s, and saves it on the next Accept',
    async (_, error) => {
      const spied = spies();
      spied.add.mockRejectedValueOnce(error);
      await open();
      await proposed(spied);

      const accept = button('Accept Signing the register, 14:45');
      accept.focus();
      fireEvent.click(accept);
      const words = 'Not saved. Nothing was changed. Try again.';
      await waitFor(() => expect(status()).toBe(words));
      const line = lineOf('Signing the register');
      expect(within(line).getByText(words)).toBeTruthy();
      expect(document.activeElement).toBe(button('Accept Signing the register, 14:45'));
      expect(within(line).getByRole('button', { name: 'Discard Signing the register, 14:45' }));

      fireEvent.click(button('Accept Signing the register, 14:45'));
      await waitFor(() => expect(within(lineOf('Signing the register')).getByText('Added')));
      expect(within(lineOf('Signing the register')).queryByText(words)).toBeNull();
    },
  );

  it('says Not saved under each line Accept all could not save, and saves the rest', async () => {
    const spied = spies();
    spied.change.mockRejectedValueOnce(problem(422, 'validation_failed'));
    await open();
    await proposed(spied);

    fireEvent.click(button('Accept all'));
    await screen.findByText('3 changes saved.');
    const words = 'Not saved. Nothing was changed. Try again.';
    expect(status()).toBe(words);
    expect(within(lineOf('Photos')).getByText(words)).toBeTruthy();
    expect(button('Accept Photos, 15:05')).toBeTruthy();
    expect(within(lineOf('Speeches')).getByText('Saved')).toBeTruthy();
  });

  it('saves every open line on Accept all in time order, keeping the refused one', async () => {
    const spied = spies();
    spied.change.mockRejectedValueOnce(problem(412, 'precondition_failed'));
    await open();
    await proposed(spied);

    fireEvent.click(button('Accept all'));
    await screen.findByText('3 changes saved.');
    expect(spied.add.mock.calls.map((call) => call[1].title)).toEqual([
      'Signing the register',
      'Send-off',
    ]);
    expect(spied.change.mock.calls.map((call) => call[1])).toEqual(['photos', 'speeches']);
    expect(status()).toBe('Photos: Changed since this was proposed');
    expect(within(lineOf('Photos')).getByText('Changed since this was proposed')).toBeTruthy();
    expect(within(lineOf('Speeches')).getByText('Saved')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Accept all' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(input()));
    expect(spied.outcome).not.toHaveBeenCalled();

    fireEvent.click(button('Discard Photos, 15:05'));
    await waitFor(() => expect(spied.outcome).toHaveBeenCalledWith('i1', 'partly_accepted'));
  });

  it('records accepted once every line is saved', async () => {
    const spied = spies();
    await open();
    await proposed(spied);

    fireEvent.click(button('Accept all'));
    await screen.findByText('4 changes saved.');
    await waitFor(() => expect(spied.outcome).toHaveBeenCalledWith('i1', 'accepted'));
    expect(spied.outcome).toHaveBeenCalledOnce();
  });

  it('discards a line, changing nothing, and moves to the next Accept', async () => {
    const spied = spies();
    await open();
    await proposed(spied);

    fireEvent.click(button('Discard Photos, 15:05'));
    expect(screen.queryByRole('heading', { name: 'Photos' })).toBeNull();
    expect(status()).toBe('Photos discarded.');
    expect(screen.getByRole('heading', { name: '3 changes for the schedule' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(button('Accept Speeches, 19:10')));
    expect(spied.change).not.toHaveBeenCalled();
    expect(spied.add).not.toHaveBeenCalled();
  });

  it('discards the card with nothing saved in one line, records discarded, and goes to the input', async () => {
    const spied = spies();
    await open();
    await proposed(spied);

    fireEvent.click(button('Discard'));
    expect(
      screen.getByText('Every line was discarded. Nothing changed.', { selector: '.ra-day' }),
    ).toBeTruthy();
    expect(status()).toBe('Every line was discarded. Nothing changed.');
    expect(screen.queryByRole('button', { name: 'Accept all' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(input()));
    await waitFor(() => expect(spied.outcome).toHaveBeenCalledWith('i1', 'discarded'));
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('keeps a saved line when the rest is discarded', async () => {
    const spied = spies();
    await open();
    await proposed(spied);

    fireEvent.click(button('Accept Speeches, 19:10'));
    await waitFor(() => expect(within(lineOf('Speeches')).getByText('Saved')));
    fireEvent.click(button('Discard'));

    expect(
      screen.getByText('The rest of this draft was discarded.', { selector: '.ra-day' }),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Photos' })).toBeNull();
    expect(within(lineOf('Speeches')).getByText('Saved')).toBeTruthy();
    await waitFor(() => expect(spied.outcome).toHaveBeenCalledWith('i1', 'partly_accepted'));
  });

  it('opens each line again on Undo, with no call named, and accepts again with the version Undo left', async () => {
    const spied = spies();
    await open();
    await proposed(spied);

    fireEvent.click(button('Accept all'));
    await screen.findByText('4 changes saved.');
    fireEvent.click(button('Undo'));

    await waitFor(() => expect(status()).toBe('4 changes undone.'));
    expect(spied.remove.mock.calls.map((call) => call[1])).toEqual(['new-1', 'new-2']);
    const photosBack = spied.change.mock.calls.find(
      (call) => call[1] === 'photos' && call.length === 4,
    );
    expect(photosBack?.[2]).toMatchObject({ startsAt: '2026-11-06T15:00', lengthMinutes: 45 });
    expect(photosBack?.[3]).toBe(4);
    expect(button('Accept Photos, 15:05')).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(button('Accept Signing the register, 14:45')),
    );

    fireEvent.click(button('Accept Photos, 15:05'));
    await waitFor(() => expect(within(lineOf('Photos')).getByText('Saved')));
    const again = spied.change.mock.calls.at(-1);
    expect(again?.[3]).toBe(5);
    expect(again?.[4]).toBe('c1');
  });

  it('leaves a line Added when its undo is refused, and says so', async () => {
    const spied = spies();
    spied.remove.mockRejectedValueOnce(problem(404, 'not_found'));
    await open();
    await proposed(spied);

    fireEvent.click(button('Accept Signing the register, 14:45'));
    await screen.findByText('Signing the register added.');
    fireEvent.click(button('Undo'));

    await waitFor(() => expect(status()).toBe('Signing the register was not put back.'));
    const line = lineOf('Signing the register');
    expect(within(line).getByText('Added')).toBeTruthy();
    expect(within(line).getByText('Signing the register was not put back.')).toBeTruthy();
    expect(within(line).queryByRole('button', { name: /^Accept/ })).toBeNull();
  });
});
