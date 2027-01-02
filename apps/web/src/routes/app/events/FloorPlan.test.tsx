import type {
  AssistantAnswer,
  AssistantDrafting,
  OrganisationEvent,
  Problem,
  ProposedRoom,
  RoomAccepted,
  RoomPart,
  SeatingPlan,
} from '@soirely/api-client';
import { ApiError, ERROR_TYPE_PREFIX } from '@soirely/api-client';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../../api.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { AssistantPanel, AssistantProvider, AssistantTop } from './AssistantPanel.tsx';
import { type SeatingBridge, shareBridge, sharePlan, sharedNow } from './assistantShared.ts';
import { useShowEvent } from './EventNav.tsx';
import * as files from './floorPlanFile.ts';
import { ProposedRoom as ProposedLayer } from './ProposedRoom.tsx';

const MANAGE = ['events.read', 'seating.read', 'seating.manage'];
const TITLE = 'Propose the room from a floor plan';

function signedIn(permissions: string[] = []): void {
  const organisation = { ...membership(), permissions } as ReturnType<typeof membership>;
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

const PLAN = {
  roomName: 'Main hall',
  widthCm: 2400,
  lengthCm: 1800,
  tables: [],
  guests: [],
  proposal: null,
} as unknown as SeatingPlan;

const laid = { widthCm: 180, lengthCm: 180, rotation: 0, xCm: 500, yCm: 500 };
const table = (key: string, name: string, planLabel = ''): RoomPart => ({
  ...laid,
  key,
  item: 'table',
  kind: 'round',
  name,
  seats: 10,
  planLabel,
});
const EXIT: RoomPart = {
  ...laid,
  key: 'x',
  item: 'feature',
  kind: 'exit',
  shape: 'rectangle',
  name: '',
};
const ROOM: ProposedRoom = {
  parts: [table('a', 'Table 4', 'Table 1'), table('b', 'Table 5'), EXIT],
  leftOut: [
    {
      item: 'table',
      kind: null,
      label: 'Lounge',
      seats: 8,
      widthCm: 0,
      lengthCm: 0,
      reason: 'the room editor has none',
    },
    {
      item: 'feature',
      kind: 'bar',
      label: '',
      seats: 0,
      widthCm: 300,
      lengthCm: 80,
      reason: 'it falls outside the room',
    },
  ],
  charged: { credits: 13, creditsLeft: 200, includedDraft: false },
};
const ANSWER: AssistantAnswer = {
  text: 'Words the model wrote.',
  lookedAt: [],
  references: {},
  interactionId: 'i1',
  toolCall: { name: 'propose_room', callId: 'c1', args: { tables: [] } },
};

function refusal(problem: Partial<Problem>): ApiError {
  return new ApiError({ type: 'about:blank', title: 'No', status: 422, ...problem });
}

const did = (added: string[], refused: Record<string, string> = {}): RoomAccepted => ({
  seating: { plan: null } as unknown as RoomAccepted['seating'],
  added: added.map((key) => ({
    key,
    kind: key === 'x' ? 'feature' : 'table',
    id: `id-${key}`,
    version: 1,
  })),
  refused: Object.entries(refused).map(([key, reason]) => ({ key, reason })),
});

interface Offered {
  words: string;
  undo: () => Promise<void>;
  gone: () => void;
}

const draftingOf = (creditsLeft: number, includedLeft = 0): AssistantDrafting => {
  const on = includedLeft > 0 || creditsLeft >= 13;

  return {
    on,
    includedLeft,
    includedTotal: 5,
    creditsPerDraft: 13,
    creditsLeft,
    backOn: on ? null : '2027-01-01',
  };
};

function made({
  left = 240,
  included = 0,
  room = ROOM,
}: { left?: number; included?: number; room?: ProposedRoom } = {}) {
  const offers: Offered[] = [];
  const drafting = draftingOf(left, included);
  const bridge = {
    take: vi.fn(),
    seated: vi.fn(),
    clear: vi.fn(),
    undone: vi.fn(),
    refuse: vi.fn(),
    added: (words: string, undo: () => Promise<void>, gone: () => void) => {
      offers.at(-1)?.gone();
      offers.push({ words, undo, gone });
    },
  } satisfies SeatingBridge;

  vi.spyOn(api, 'assistantSwitch').mockResolvedValue({ on: true, ownerChanges: true } as never);
  shareBridge('e1', bridge);
  return {
    bridge,
    offers,
    tools: vi.spyOn(api, 'assistantTools').mockResolvedValue({ tools: [], drafting }),
    sign: vi
      .spyOn(api, 'signFloorPlanUpload')
      .mockResolvedValue({ id: 'f1', url: 'https://store/f1', contentType: 'image/jpeg' }),
    put: vi.spyOn(files, 'putFile').mockResolvedValue(undefined),
    chat: vi.spyOn(api, 'streamAssistant').mockResolvedValue(ANSWER),
    propose: vi.spyOn(api, 'proposeRoom').mockResolvedValue(room),
    accept: vi.spyOn(api, 'acceptProposedRoom'),
    undo: vi
      .spyOn(api, 'undoProposedRoom')
      .mockResolvedValue({ plan: null } as unknown as RoomAccepted['seating']),
    outcome: vi.spyOn(api, 'recordProposalOutcome').mockResolvedValue(undefined),
  };
}

function Area({ permissions }: { permissions: string[] }) {
  useShowEvent('e1', {
    id: 'e1',
    name: 'Adaeze & Tunde',
    organisationId: 'org_1',
    permissions,
  } as unknown as OrganisationEvent);

  return (
    <>
      <AssistantTop bell={<span>bell</span>} />
      <AssistantPanel area="seating" />
    </>
  );
}

async function open(permissions = MANAGE, plan: SeatingPlan | null = PLAN) {
  sharePlan('e1', plan);
  render(
    <MemoryRouter>
      <AssistantProvider eventId="e1">
        <Area permissions={permissions} />
      </AssistantProvider>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
}

const picked = (over: Partial<files.PickedFile> = {}): files.PickedFile => ({
  file: new File(['x'], 'hall.jpg'),
  kind: 'JPEG',
  size: { width: 4032, height: 3024 },
  pages: null,
  ...over,
});
const heavier = (size: number) =>
  Object.defineProperty(new File(['x'], 'scan.png'), 'size', { value: size });

async function choose(as = picked()) {
  vi.spyOn(files, 'readFloorFile').mockResolvedValue(as);
  fireEvent.change(await screen.findByLabelText('Choose a file', { selector: 'input' }), {
    target: { files: [as.file] },
  });
  await screen.findByText(as.file.name);
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const row = (name: string) => screen.getByRole('heading', { name }).closest('li') as HTMLElement;
const action = () => screen.queryByText(TITLE);

async function proposed() {
  await choose();
  press('Send the floor plan');
  await screen.findByRole('heading', { name: /tables?, .* seats? and .* features?$/ });
}

beforeEach(() => {
  localStorage.clear();
  signedIn();
});

afterEach(() => {
  vi.restoreAllMocks();
  sharePlan('e1', null);
  shareBridge('e1', null);
});

describe('the floor-plan action (sc-3996)', () => {
  it('says what it costs before anything is chosen, as any draft does', async () => {
    made();
    await open();

    const card = (await screen.findByText(TITLE)).closest('section') as HTMLElement;
    expect(within(card).getByText('A draft costs 13 credits · 240 credits left')).toBeTruthy();
  });

  it('says when a priced draft is charged, at each step before it is', async () => {
    const { put } = made();
    put.mockReturnValue(new Promise(() => undefined));
    await open();

    expect(await screen.findByText('Charged when the proposal arrives.')).toBeTruthy();
    await choose();
    expect(
      screen.getByText(
        'Charged when the proposal arrives. The file is erased 30 days after you send it.',
      ),
    ).toBeTruthy();
    press('Send the floor plan');
    expect(await screen.findByText('Nothing is charged until the proposal arrives.')).toBeTruthy();
  });

  it('is offered on an included draft with no credits at all', async () => {
    made({ left: 0, included: 2 });
    await open();

    const card = (await screen.findByText(TITLE)).closest('section') as HTMLElement;
    expect(within(card).getByText('2 of 5 included drafts left this month')).toBeTruthy();
    expect(button('Choose a file')).toBeTruthy();
  });

  it('speaks of no cost or charge on a plan with no cap', async () => {
    const { tools, put } = made();
    put.mockReturnValue(new Promise(() => undefined));
    tools.mockResolvedValue({
      tools: [],
      drafting: { ...draftingOf(0, 1), includedLeft: 'unlimited', includedTotal: 'unlimited' },
    });
    await open();

    const card = (await screen.findByText(TITLE)).closest('section') as HTMLElement;
    const silent = () => expect(card.textContent).not.toMatch(/charged|credit|drafts? left/iu);

    expect(button('Choose a file')).toBeTruthy();
    expect(card.querySelector('.fp-cost')).toBeNull();
    silent();
    await choose();
    expect(card.textContent).toContain('The file is erased 30 days after you send it.');
    silent();
    press('Send the floor plan');
    expect(await within(card).findByRole('progressbar')).toBeTruthy();
    silent();
  });

  it('is not offered without seating.manage, nor its price asked for', async () => {
    const { tools } = made();
    await open(['events.read', 'seating.read']);

    expect(screen.getByText(/I do not draft or change anything/)).toBeTruthy();
    await act(async () => undefined);
    expect(action()).toBeNull();
    expect(tools).not.toHaveBeenCalledWith('e1', 'floor_plan');
  });

  it('says the room’s size comes first where it has none', async () => {
    made();
    await open(MANAGE, null);

    expect(screen.getByText(/^The room’s size comes first\./)).toBeTruthy();
    await act(async () => undefined);
    expect(action()).toBeNull();
  });

  it('offers the upload with no included draft and exactly what one costs', async () => {
    made({ left: 13 });
    await open();

    expect(await screen.findByRole('button', { name: 'Choose a file' })).toBeTruthy();
  });

  it('offers no upload with one credit less: Add credits to whoever can buy them', async () => {
    made({ left: 12 });
    signedIn(['billing.manage']);
    await open();

    expect(await screen.findByText('Not enough credits for a floor plan')).toBeTruthy();
    expect(screen.getByText('A draft costs 13 credits · 12 credits left')).toBeTruthy();
    expect(button('Choose a file')).toBeNull();
    expect(screen.getByRole('link', { name: 'Add credits' })).toBeTruthy();
    expect(button('Ask an owner')).toBeNull();
  });

  it('and Ask an owner to anyone else', async () => {
    made({ left: 12 });
    await open();

    expect(await screen.findByRole('button', { name: 'Ask an owner' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Add credits' })).toBeNull();
  });
});

describe('the file', () => {
  it('shows its type, size and pixels, and Remove takes it away with nothing sent', async () => {
    const { sign } = made();
    await open();
    await choose(picked({ file: heavier(3_355_443), kind: 'PNG' }));

    expect(screen.getByText('PNG · 3.2 MB · 4,032 × 3,024 px')).toBeTruthy();
    press('Remove scan.png');
    expect(button('Choose a file')).toBeTruthy();
    expect(sign).not.toHaveBeenCalled();
  });

  it.each([
    [picked({ size: { width: 840, height: 630 } }), 'Too small to read', /long edge is 840 px/],
    [picked({ file: heavier(14_889_780) }), 'Over 10 MB', /This file is 14.3 MB/],
    [picked({ kind: null, size: null }), 'This format cannot be read', /Use a JPEG/],
    [picked({ kind: 'PDF', size: null, pages: 3 }), 'More than one page', /has 3 pages/],
  ])('is refused before sending: %#', async (as, title, line) => {
    const { sign } = made();
    await open();
    await choose(as);

    const alert = screen.getByText(title).closest('[role="alert"]') as HTMLElement;
    expect(alert.textContent).toMatch(line);
    expect(alert.textContent).toContain('Nothing was sent or charged.');
    expect(button('Choose another file')).toBeTruthy();
    expect(button('Send the floor plan')).toBeNull();
    expect(sign).not.toHaveBeenCalled();
  });

  it('shows how much has gone, and Cancel goes back to the file chosen', async () => {
    const { put, chat } = made();
    let tell: (part: number) => void = () => undefined;
    let signal: AbortSignal | undefined;
    put.mockImplementation((_upload, _file, onProgress, by) => {
      tell = onProgress;
      signal = by;
      return new Promise(() => undefined);
    });
    await open();
    await choose();
    press('Send the floor plan');
    await waitFor(() => expect(put).toHaveBeenCalled());
    act(() => tell(0.62));

    expect(screen.getByText('Uploading · 62%')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'hall.jpg' }).getAttribute('value')).toBe(
      '0.62',
    );
    press('Cancel');
    expect(signal?.aborted).toBe(true);
    expect(button('Send the floor plan')).toBeTruthy();
    expect(chat).not.toHaveBeenCalled();
  });

  it('says in its card that it did not upload, and Try again sends the same file', async () => {
    const { put, chat } = made();
    put.mockRejectedValueOnce(new Error('dropped'));
    await open();
    await choose();
    press('Send the floor plan');

    expect(await screen.findByText('The floor plan did not upload')).toBeTruthy();
    expect(chat).not.toHaveBeenCalled();
    press('Try again');
    await waitFor(() => expect(chat).toHaveBeenCalledTimes(1));
  });

  it('keeps the uploaded file when the question about it fails, and does not send it twice', async () => {
    const { chat, sign } = made();
    chat.mockRejectedValueOnce(new Error('no answer'));
    await open();
    await choose();
    press('Send the floor plan');

    expect(await screen.findByText(/could not answer/i)).toBeTruthy();
    expect(button('Try again')).toBeNull();
    press('Send the floor plan');
    await waitFor(() => expect(chat).toHaveBeenCalledTimes(2));
    expect(sign).toHaveBeenCalledTimes(1);
  });

  it('says why the server would not read it, and uploads it again if it is chosen again', async () => {
    const { chat, sign, propose } = made();
    const words =
      'The file may be damaged, so try another copy or take a new photo of the floor plan.';
    const damaged = picked();
    chat.mockRejectedValueOnce(
      refusal({ violations: [{ propertyPath: 'floorPlan', message: words, code: 'invalid' }] }),
    );
    await open();
    await choose(damaged);
    press('Send the floor plan');

    const title = await screen.findByText('This file cannot be read');
    const alert = title.closest('[role="alert"]') as HTMLElement;
    expect(within(alert).getByText(`${words} Nothing was charged.`)).toBeTruthy();
    expect(button('Choose another file')).toBeTruthy();
    expect(button('Try again')).toBeNull();
    expect(button('Send the floor plan')).toBeNull();
    expect(propose).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Choose another file', { selector: 'input' }), {
      target: { files: [damaged.file] },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Send the floor plan' }));
    await waitFor(() => expect(chat).toHaveBeenCalledTimes(2));
    expect(sign).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['the upload', 12],
    ['the question', 12],
    ['the upload', 0],
  ])(
    'says %s was refused once another draft took the credits, with the %i left now',
    async (refused, left) => {
      const { sign, chat, propose, tools } = made();
      const off = refusal({ type: `${ERROR_TYPE_PREFIX}drafting_off`, status: 403 });
      if (refused === 'the upload') sign.mockRejectedValue(off);
      else chat.mockRejectedValue(off);
      await open();
      await choose();
      tools.mockResolvedValue({ tools: [], drafting: draftingOf(left) });
      press('Send the floor plan');

      expect(await screen.findByText('Not enough credits for a floor plan')).toBeTruthy();
      expect(screen.getByText(`A draft costs 13 credits · ${left} credits left`)).toBeTruthy();
      expect(
        screen.getByText(
          `The floor plan was not read. It needs 13 credits and ${left} are left. Nothing was charged.`,
        ),
      ).toBeTruthy();
      expect(button('Try again')).toBeNull();
      expect(propose).not.toHaveBeenCalled();
    },
  );
});

/** A browser may run a due timer before React draws what an answer changed. */
function timersFirst() {
  const real = window.setTimeout.bind(window);

  vi.spyOn(window, 'setTimeout').mockImplementation(((run: () => void, ms?: number) => {
    if ((ms ?? 0) > 0) return real(run, ms);
    queueMicrotask(run);
    return 0;
  }) as typeof window.setTimeout);
}

describe('keyboard focus, where a timer runs before the answer is drawn', () => {
  const focused = () => document.activeElement;

  it('goes from Choose a file to Send the floor plan', async () => {
    made();
    await open();
    (await screen.findByRole('button', { name: 'Choose a file' })).focus();
    timersFirst();
    await choose();

    expect(focused()).toBe(button('Send the floor plan'));
  });

  it('goes from Cancel to Try again when the upload fails', async () => {
    const { put } = made();
    let fail = (_: Error) => {};
    put.mockReturnValue(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    await open();
    await choose();
    press('Send the floor plan');
    await waitFor(() => expect(focused()).toBe(button('Cancel')));
    await waitFor(() => expect(put).toHaveBeenCalled());
    timersFirst();
    fail(new Error('gone'));
    await screen.findByRole('button', { name: 'Try again' });

    expect(focused()).toBe(button('Try again'));
  });

  it('goes from one Accept to the next, and to the question field after the last', async () => {
    const { accept } = made();
    await open();
    await proposed();
    timersFirst();
    accept.mockResolvedValueOnce(did(['a']));
    screen.getByRole('button', { name: 'Accept Table 4' }).focus();
    press('Accept Table 4');
    await waitFor(() => expect(button('Accept Table 4')).toBeNull());
    expect(focused()).toBe(button('Accept Table 5'));

    accept.mockResolvedValueOnce(did(['b', 'x']));
    screen.getByRole('button', { name: 'Accept all 2' }).focus();
    press('Accept all 2');
    await waitFor(() => expect(button('Accept Table 5')).toBeNull());
    expect(focused()).toBe(screen.getByRole('textbox'));
  });
});

describe('the room proposed', () => {
  it('asks in the floor-plan context, about the upload alone', async () => {
    const { chat, propose } = made();
    await open();
    await proposed();

    expect(chat.mock.calls[0]?.[1]).toMatchObject({
      context: 'floor_plan',
      floorPlan: 'f1',
      resources: [],
      messages: [{ role: 'user', content: 'Propose the room from this floor plan.' }],
    });
    expect(propose).toHaveBeenCalledWith('e1', expect.any(String), ANSWER.toolCall);
    expect(screen.queryByText('Words the model wrote.')).toBeNull();
  });

  it('lists every item with its charge, the plan’s own name, the door and what was left out', async () => {
    made();
    await open();
    await proposed();

    expect(screen.getByRole('heading', { name: '2 tables, 20 seats and 1 feature' })).toBeTruthy();
    expect(screen.getByText('Charged 13 credits · 200 credits left')).toBeTruthy();
    expect(row('Table 4').textContent).toContain('Round · 10 seats');
    expect(row('Table 4').textContent).toContain(
      'The plan calls it “Table 1”, a name already used in this room.',
    );
    expect(row('Exit').textContent).toContain('From a door on the plan');
    expect(screen.getByText('Lounge').closest('li')?.textContent).toContain(
      'Left out: the room editor has none',
    );
    expect(action()).toBeNull();
  });

  it('gives the size of a table left out for its side, and the seats of any other', async () => {
    const buffet = {
      ...ROOM.leftOut[0]!,
      kind: 'rectangular' as const,
      label: 'Buffet',
      widthCm: 1200,
      lengthCm: 80,
      reason: 'one side is 12 m',
    };
    made({
      room: {
        ...ROOM,
        leftOut: [buffet, { ...buffet, label: 'Family', widthCm: 180, reason: 'it overlaps' }],
      },
    });
    await open();
    await proposed();

    const out = (name: string) =>
      screen.getByText(name).closest('li')?.textContent?.replaceAll('\u00a0', ' ');
    expect(out('Buffet')).toContain('Rectangular · 12 m × 0.80 m');
    expect(out('Buffet')).not.toContain('seats');
    expect(out('Family')).toContain('Rectangular · 8 seats');
  });

  it('opens a proposal at its question, not its foot', async () => {
    made();
    await open();
    await proposed();

    const turn = document.querySelector('.ap-turn:last-child') as HTMLElement;
    expect(turn.dataset.newest).toBe('0-room');
    expect(turn.dataset.newestEnd).toBeUndefined();
  });

  it('adds one, holds the action and Start again while Undo is offered, and proposes it again', async () => {
    const { accept, offers, undo, bridge } = made();
    accept.mockResolvedValue(did(['a']));
    await open();
    await proposed();
    press('Accept Table 4');

    await waitFor(() => expect(offers.at(-1)?.words).toBe('Added Table 4.'));
    expect(accept).toHaveBeenCalledWith('e1', 'c1', [ROOM.parts[0]]);
    expect(within(row('Table 4')).getByText('Added')).toBeTruthy();
    expect(button('Start again')).toBeNull();
    expect(button('Accept all 2')).toBeTruthy();

    await act(async () => offers.at(-1)?.undo());
    expect(undo.mock.calls[0]?.[1]).toMatchObject([{ kind: 'table', id: 'id-a', version: 1 }]);
    expect(bridge.undone).toHaveBeenCalled();
    expect(button('Accept Table 4')).toBeTruthy();
    press('Start again');
    expect(screen.getByText('Discard the proposal?')).toBeTruthy();
  });

  it('offers the action again only once every item is decided and Undo has gone', async () => {
    const { accept, offers, outcome } = made();
    accept.mockResolvedValue(did(['a', 'x']));
    await open();
    await proposed();
    press('Discard Table 5');
    press('Accept all 2');

    await waitFor(() => expect(offers.at(-1)?.words).toBe('Added 1 table and 1 feature.'));
    expect(button(/^Accept all/)).toBeNull();
    expect(button('Start again')).toBeNull();
    expect(action()).toBeNull();
    act(() => offers.at(-1)?.gone());
    expect(button(TITLE)).toBeTruthy();
    await waitFor(() => expect(outcome).toHaveBeenCalledWith('i1', 'partly_accepted'));

    press('Start again');
    expect(screen.queryByText('Discard the proposal?')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Table 4' })).toBeNull();
  });

  it('keeps one refused alone, with its reason, counted and still to accept', async () => {
    const { accept } = made();
    accept.mockResolvedValue(did(['a', 'x'], { b: 'It would now fall outside the room.' }));
    await open();
    await proposed();
    press('Accept all 3');

    await within(row('Table 5')).findByText('Not added');
    expect(row('Table 5').textContent).toContain('It would now fall outside the room.');
    expect(button('Accept all 1')).toBeTruthy();
    expect(button('Accept Table 5')).toBeTruthy();
    expect(action()).toBeNull();
  });

  it('discards what is left at once, and Bring back proposes one again', async () => {
    const { outcome } = made();
    await open();
    await proposed();
    press('Discard');

    expect(button(TITLE)).toBeTruthy();
    await waitFor(() => expect(outcome).toHaveBeenCalledWith('i1', 'discarded'));
    press('Bring back Table 5');
    expect(button('Accept all 1')).toBeTruthy();
    expect(button(TITLE)).toBeNull();
  });

  it('says nothing was saved when an Accept fails, and leaves the item to decide', async () => {
    const { accept, bridge } = made();
    accept.mockRejectedValue(refusal({ status: 403 }));
    await open();
    await proposed();
    press('Accept Table 4');

    await waitFor(() => expect(bridge.refuse).toHaveBeenCalled());
    expect(button('Accept Table 4')).toBeTruthy();
  });

  it('says it used an included draft, in its head and in Start again’s question', async () => {
    made({
      included: 2,
      room: { ...ROOM, charged: { credits: 0, creditsLeft: 200, includedDraft: true } },
    });
    await open();
    await proposed();

    expect(screen.getByText('Used 1 included draft')).toBeTruthy();
    expect(screen.queryByText(/^Charged/)).toBeNull();
    press('Start again');
    expect(screen.getByRole('alertdialog').textContent).toContain(
      'This proposal used 1 included draft. Discarding it won’t return that draft.',
    );
  });

  it('charges nothing where everything is left out, and says why each was', async () => {
    made({
      room: { ...ROOM, parts: [], charged: { credits: 0, creditsLeft: 240, includedDraft: false } },
    });
    await open();
    await choose();
    press('Send the floor plan');

    expect(await screen.findByText('Nothing to add from this floor plan')).toBeTruthy();
    expect(screen.getByText('Charged 0 credits · 240 credits left')).toBeTruthy();
    expect(button(/^Accept all/)).toBeNull();
    expect(button(TITLE)).toBeTruthy();
    expect(
      screen.getByText(
        'Nothing to add from this floor plan. Everything on it was left out, so it was not charged. Left out: the room editor has none. Left out: it falls outside the room.',
        { selector: '[aria-live]' },
      ),
    ).toBeTruthy();
  });

  it('answers in words, charging nothing, when the file shows no table and no feature', async () => {
    const { chat, propose } = made();
    chat.mockResolvedValue({ ...ANSWER, toolCall: null });
    await open();
    await choose();
    press('Send the floor plan');

    expect(
      await screen.findByText(/^I can’t see a table or a room feature in hall.jpg/, {
        selector: '.ap-answer p',
      }),
    ).toBeTruthy();
    expect(screen.getByText('Charged 0 credits · 240 credits left')).toBeTruthy();
    expect(propose).not.toHaveBeenCalled();
  });

  it('leaves the floor plan out of what a later question sends', async () => {
    const { chat } = made();
    await open();
    await proposed();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'How many tables?' } });
    press('Ask');

    await waitFor(() => expect(chat).toHaveBeenCalledTimes(2));
    expect(chat.mock.calls[1]?.[1]).toMatchObject({
      context: 'seating',
      messages: [{ role: 'user', content: 'How many tables?' }],
    });
  });

  it('draws only what is still to decide in the room, under its Proposed mark', async () => {
    const { accept } = made();
    accept.mockResolvedValue(did(['a']));
    await open();
    await proposed();
    press('Discard Table 5');
    press('Accept Table 4');
    await within(row('Table 4')).findByText('Added');

    const { container } = render(
      <svg>
        <ProposedLayer card={sharedNow('e1').floor} plan={PLAN} s={0.25} ox={0} oy={0} />
      </svg>,
    );
    expect(
      [...container.querySelectorAll('[data-proposed]')].map((one) => one.textContent),
    ).toEqual(['Proposed', 'Exit']);
  });
});

describe('Start again on a proposal with items undecided', () => {
  it('is held, as Stop is, while the proposal is being charged', async () => {
    let settle = (_: ProposedRoom) => {};
    const { propose } = made();
    propose.mockReturnValue(new Promise((resolve) => (settle = resolve)));
    await open();
    await choose();
    press('Send the floor plan');
    await waitFor(() => expect(button('Stop')?.getAttribute('aria-disabled')).toBe('true'));

    expect(button('Start again')?.getAttribute('aria-disabled')).toBe('true');
    press('Start again');
    await act(async () => settle(ROOM));

    expect(screen.getByText('Charged 13 credits · 200 credits left')).toBeTruthy();
    expect(button('Start again')?.getAttribute('aria-disabled')).toBeNull();
    press('Start again');
    expect(screen.getByText('Discard the proposal?')).toBeTruthy();
  });

  it.each(['Keep it', 'Escape'])('%s keeps the proposal and everything decided', async (way) => {
    const { outcome } = made();
    await open();
    await proposed();
    press('Discard Table 5');
    press('Start again');

    const asked = screen.getByRole('alertdialog');
    expect(asked.textContent).toContain(
      'This proposal cost 13 credits. Discarding it won’t return those credits.',
    );
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Keep it'));
    if (way === 'Escape') fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    else press('Keep it');

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(button('Accept all 2')).toBeTruthy();
    expect(button('Bring back Table 5')).toBeTruthy();
    expect(outcome).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Start again'));
  });

  it('Discard clears it, recording it discarded, or partly accepted where something was added', async () => {
    const { outcome, accept, offers } = made();
    accept.mockResolvedValue(did(['a']));
    await open();
    await proposed();
    press('Accept Table 4');
    await waitFor(() => expect(offers).toHaveLength(1));
    act(() => offers[0]?.gone());
    press('Start again');
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Discard' }),
    );

    expect(outcome).toHaveBeenCalledWith('i1', 'partly_accepted');
    expect(screen.queryByRole('heading', { name: 'Table 4' })).toBeNull();
    expect(await screen.findByRole('button', { name: 'Choose a file' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox')));
  });
});
