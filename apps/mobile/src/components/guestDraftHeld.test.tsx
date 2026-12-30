// @vitest-environment jsdom
import { ApiError, type Guest, type OrganisationEvent } from '@soirely/api-client';
import { act, type ReactNode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { leaveThen, leaveWithoutAsking } from '../leaveHeld.ts';
import { EventGuests, type GuestsTop } from './EventGuests.tsx';

const { layout, reads, none, live } = vi.hoisted(() => ({
  layout: { kind: 'phone' },
  reads: { guests: vi.fn(), headcount: vi.fn(), guest: vi.fn(), event: vi.fn() },
  none: (...names: string[]) => Object.fromEntries(names.map((name) => [name, () => null])),
  live: { reload: () => {} },
}));

vi.mock('react-native', () => {
  const View = ({ children }: { children?: ReactNode }) => <div>{children}</div>;

  return {
    Pressable: View,
    RefreshControl: () => null,
    StyleSheet: { create: <T,>(sheet: T) => sheet },
    View,
    useWindowDimensions: () => ({ width: 400, height: 800, fontScale: 1 }),
  };
});
vi.mock('react-i18next', () => {
  const words = {
    t: (key: string, slots?: { name?: string }) =>
      slots?.name == null ? key : `${key}:${slots.name}`,
    i18n: { language: 'en' },
  };

  return { useTranslation: () => words };
});
vi.mock('expo-router', () => {
  const drop = () => {};

  return { router: {}, useIsFocused: () => true, usePreventRemove: () => drop };
});
vi.mock('expo-clipboard', () => ({ setStringAsync: () => {} }));
vi.mock('../api.ts', () => ({
  api: {
    ...reads,
    guestChanges: () => Promise.resolve({ rows: [], since: null }),
    flaggedGuests: () => Promise.resolve([]),
  },
}));
vi.mock('../followTopic.ts', () => ({
  followReadingAgain: (_topics: unknown, _subscribe: unknown, reload: () => void) => {
    live.reload = reload;
    return () => {};
  },
}));
vi.mock('../offline.ts', () => {
  const offline = {
    watch: <T,>(load: Promise<T>) => load,
    freshen: () => {},
    stale: null,
    refreshing: false,
  };

  return { useOffline: () => offline, useHandOffline: () => {}, usePullToRefresh: () => ({}) };
});
vi.mock('../signedIn.ts', () => {
  const signedIn = { account: null, organisation: null };

  return { useSignedIn: () => signedIn };
});
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en-GB' }));
vi.mock('./ListAndPage.tsx', () => ({
  useListAndPageLayout: () => ({ kind: layout.kind }),
  ListAndPage: ({
    list,
    page,
    back,
  }: {
    list: ReactNode;
    page: ReactNode;
    back: { label: string };
  }) => (
    <main data-back={back.label}>
      {list}
      {page}
    </main>
  ),
}));
vi.mock('./listFrame.ts', () => ({ LIST_EDGES: {}, LIST_GAP: {} }));
vi.mock('./GuestForm.tsx', () => ({
  GuestForm: ({
    open,
    mode,
    onView,
    matchesGone,
  }: {
    open: boolean;
    mode: { kind: string };
    onView?: (guestId: string, typed: string) => void;
    matchesGone?: number;
  }) => {
    const [typed, setTyped] = useState('');

    return (
      <form data-testid={mode.kind} data-open={open} data-gone={matchesGone} data-typed={typed}>
        <button type="button" data-testid={`${mode.kind}.type`} onClick={() => setTyped('kept')} />
        <button
          type="button"
          data-testid={`${mode.kind}.view`}
          onClick={() => onView?.('g1', 'ádA  Obi')}
        />
      </form>
    );
  },
}));
vi.mock('./GuestDetails.tsx', () => ({
  GuestDetails: ({
    pane,
    onBack,
    onEdit,
    onRemind,
    backWord,
  }: {
    pane: { kind: string };
    onBack: () => void;
    onEdit: () => void;
    onRemind: (() => void) | null;
    backWord?: string;
  }) => (
    <article data-testid="details" data-pane={pane.kind} data-back={backWord}>
      <button data-testid="details.back" onClick={onBack} />
      <button data-testid="details.edit" onClick={onEdit} />
      <button data-testid="details.remind" onClick={() => onRemind?.()} />
    </article>
  ),
}));
vi.mock('../kit/guestReminder.ts', () => ({ remindOffered: () => true }));
vi.mock('./SettingsParts.tsx', () => ({
  Back: ({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) => (
    <button data-testid={testID} onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock('./SummaryOverlays.tsx', () => ({
  ...none('AnchoredMenu', 'anchorUnder', 'useAnchorFollowsTurn'),
  ASK_WIDTH: 340,
  Ask: ({
    open,
    line,
    onKeep,
    onConfirm,
  }: {
    open: boolean;
    line: string;
    onKeep: () => void;
    onConfirm: () => void;
  }) =>
    open ? (
      <dialog data-testid="ask" data-line={line}>
        <button data-testid="ask.keep" onClick={onKeep} />
        <button data-testid="ask.discard" onClick={onConfirm} />
      </dialog>
    ) : null,
}));
vi.mock('./useSystemBack.ts', () => none('useSystemBack'));
vi.mock('./GuestExport.tsx', () => none('ExportPanel', 'ExportSheet'));
vi.mock('./EventsSearch.tsx', () => none('SearchField'));
vi.mock('./Glyph.tsx', () => none('Glyph'));
vi.mock('./GuestRecord.tsx', () => none('GuestRecord'));
vi.mock('./GuestWhatsApp.tsx', () => none('AgreeWhatsApp'));
vi.mock('./GuestsFromContacts.tsx', () => ({
  ...none('ChoosePeople', 'GuestBatchReview', 'pickContacts'),
  contactsPickable: false,
}));
vi.mock('./GuestNeeds.tsx', () => none('AllergyMark'));
vi.mock('./GuestsCard.tsx', () => ({ GuestsCard: () => null, GUESTS_CARD_HEIGHT: {} }));
vi.mock('./GuestsLoading.tsx', () => none('GuestsLoading'));
vi.mock('./GuestInvitation.tsx', () => none('MarkInvited'));
vi.mock('./MakeLive.tsx', () => ({
  DraftRow: () => null,
  useMakeLive: () => ({ start: () => {}, sheet: null }),
}));
vi.mock('./screenReaderFocus.ts', () => none('moveScreenReaderFocus'));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: () => () => {} }));
vi.mock('./PasteReply.tsx', () => ({
  ...none('GroupHead', 'PasteButton', 'PasteNotice', 'PasteRow', 'WhoseReply'),
  usePaste: () => ({ nothing: false, onText: () => {} }),
  usePasteHeight: () => 44,
}));
vi.mock('./ReplyMark.tsx', () => none('MarkSlot'));
vi.mock('./Summary.tsx', () => none('FailedBlock'));
vi.mock('./Text.tsx', () => none('Text'));
vi.mock('./SummaryRows.tsx', () => ({
  ...none('Row', 'TextAction'),
  RowList: () => null,
}));
vi.mock('./seating/GuestSeat.tsx', () => none('GuestSeat'));
vi.mock('./WrittenOrder.tsx', async () => ({ WrittenOrder: (await import('react-native')).View }));

const ada = {
  id: 'g1',
  fullName: 'Ada Obi',
  email: null,
  mobile: null,
  reply: 'accepted',
  repliedAt: null,
  invitation: null,
  companions: [],
} as unknown as Guest;
const event = {
  id: 'e1',
  name: 'Ada and Tobi',
  timeZone: 'Africa/Lagos',
  startsAt: '2027-02-01T12:00:00+01:00',
  endsAt: null,
  permissions: ['guests.read', 'guests.manage'],
  roleOnEvent: null,
} as unknown as OrganisationEvent;
const NOW = new Date('2026-12-27T09:00:00Z');
const counts = {
  onList: 1,
  accepted: 1,
  maybe: 0,
  awaitingReply: 0,
  held: 0,
  declined: 0,
  notYetInvited: 0,
  walkIns: 0,
  invited: 1,
  heldBy: { hostNoReply: 0, hostMaybe: 0, hostNotComing: 0 },
};
const nothing = () => {};
const ref = { current: null };
const refusal = (status: number) => {
  const problem = { type: 'about:blank', title: 'No.', status };

  return new ApiError(problem, new Response(JSON.stringify(problem), { status }));
};

let container: HTMLElement;
let root: Root;
let top: GuestsTop | null;
const onRemind = vi.fn();
const onEventStale = vi.fn();

const find = (testID: string) => container.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const press = (testID: string) =>
  act(async () => {
    const found = find(testID);
    if (found == null) throw new Error(`Expected ${testID}`);
    found.click();
  });
const form = () => find('add')?.dataset;
const details = () => find('details')?.dataset;

async function viewFromTheWarning() {
  await act(async () =>
    root.render(
      <EventGuests
        event={event}
        phase={null}
        now={NOW}
        heading={null}
        refreshLine={null}
        addRef={ref}
        exportRef={ref}
        onTop={(next) => {
          top = next;
        }}
        onOffline={nothing}
        onEventChange={nothing}
        onEventStale={onEventStale}
        offerLink={() => Promise.resolve()}
        tell={nothing}
        withdrawAction={nothing}
        onRemind={onRemind}
        onShown={nothing}
      />,
    ),
  );
  await act(async () => top?.add?.());
  await press('add.type');
  await press('add.view');
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  layout.kind = 'phone';
  top = null;
  reads.guests.mockResolvedValue({ guests: [ada], groups: [] });
  reads.headcount.mockResolvedValue({ counts });
  reads.guest.mockResolvedValue({ guest: ada, tag: '"1"' });
  reads.event.mockResolvedValue(event);
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  leaveWithoutAsking();
  vi.unstubAllGlobals();
});

describe('Add guest held under the guest its warning opened (sc-202199)', () => {
  it('opens the details with the form closed, and comes back to the draft with its warning', async () => {
    await viewFromTheWarning();

    expect(form()).toMatchObject({ open: 'false', typed: 'kept' });
    expect(details()?.pane).toBe('guest');
    expect(top).toMatchObject({ holdsDraft: true, toSearch: false });

    await act(async () => top?.back?.());

    expect(form()).toMatchObject({ open: 'true', typed: 'kept', gone: '0' });
    expect(find('details')).toBeNull();
    expect(top?.holdsDraft).toBe(false);
  });

  it('has its own way back at the top of the pane on a tablet on its side, and + goes back too', async () => {
    layout.kind = 'tabletLandscape';
    await viewFromTheWarning();
    expect(find('guest.backToDraft')?.textContent).toBe('guestList.addGuest');

    await press('guest.backToDraft');
    expect(form()).toMatchObject({ open: 'true', typed: 'kept' });

    await press('add.view');
    await act(async () => top?.add?.());
    expect(form()).toMatchObject({ open: 'true', typed: 'kept' });
  });

  it('says a removed guest is not there, and takes the warning down on the way back', async () => {
    reads.guest.mockRejectedValue(refusal(404));
    await viewFromTheWarning();

    expect(details()).toMatchObject({ pane: 'notFound', back: 'guestList.backToEditing' });
    await press('details.back');

    expect(form()).toMatchObject({ open: 'true', typed: 'kept', gone: '1' });
  });

  it('takes the warning down once the guest no longer has the name', async () => {
    reads.guest.mockResolvedValue({ guest: { ...ada, fullName: 'Ada Eze' }, tag: '"2"' });
    await viewFromTheWarning();
    await press('details.back');

    expect(form()).toMatchObject({ open: 'true', gone: '1' });
  });

  it('lets the draft go and reads the event again when the event itself is refused', async () => {
    await viewFromTheWarning();
    reads.guest.mockRejectedValue(refusal(404));
    reads.event.mockRejectedValue(refusal(404));
    await act(async () => live.reload());

    expect(details()?.pane).toBe('loading');
    expect(find('add')).toBeNull();
    expect(onEventStale).toHaveBeenCalledOnce();
    const went = vi.fn();
    leaveThen(went);
    expect(went).toHaveBeenCalledOnce();
  });

  it.each([
    ['failed', () => reads.event.mockRejectedValueOnce(new Error('offline'))],
    ['found the event', () => reads.event.mockResolvedValueOnce({})],
  ])('asks about the event again when the last check %s', async (_last, answer) => {
    await viewFromTheWarning();
    reads.guest.mockRejectedValue(refusal(404));
    reads.event.mockRejectedValue(refusal(404));
    answer();
    await act(async () => live.reload());
    expect(details()?.pane).toBe('notFound');
    expect(onEventStale).not.toHaveBeenCalled();

    await act(async () => live.reload());
    expect(find('add')).toBeNull();
    expect(onEventStale).toHaveBeenCalledOnce();
  });

  it('asks before Send reminder, and Keep editing returns to the form', async () => {
    await viewFromTheWarning();
    await press('details.remind');

    expect(onRemind).not.toHaveBeenCalled();
    expect(find('ask')?.dataset.line).toBe('guestList.discardLine:ádA  Obi');
    await press('ask.keep');
    expect(form()).toMatchObject({ open: 'true', typed: 'kept' });
    expect(find('ask')).toBeNull();
  });

  it('goes, with the draft gone, once it is discarded', async () => {
    await viewFromTheWarning();
    await press('details.remind');
    await press('ask.discard');

    expect(onRemind).toHaveBeenCalledWith('g1');
    expect(find('add')).toBeNull();
  });

  it('keeps the draft while the guest is edited, and closes Edit to ask about it', async () => {
    await viewFromTheWarning();
    await press('details.edit');
    expect(find('edit')).not.toBeNull();
    expect(form()).toMatchObject({ open: 'false', typed: 'kept' });

    await act(async () => leaveThen(nothing));
    expect(find('edit')).toBeNull();
    expect(find('ask')).not.toBeNull();
  });
});

describe('the room Refreshing… keeps over a guest’s details (sc-215926)', () => {
  const open = () =>
    act(async () =>
      root.render(
        <EventGuests
          event={event}
          phase={null}
          now={NOW}
          opens="g1"
          heading={null}
          refreshLine={<hr data-testid="line" />}
          addRef={ref}
          exportRef={ref}
          onTop={(next) => {
            top = next;
          }}
          onOffline={nothing}
          onEventChange={nothing}
          onEventStale={onEventStale}
          offerLink={() => Promise.resolve()}
          tell={nothing}
          withdrawAction={nothing}
          onRemind={onRemind}
          onShown={nothing}
        />,
      ),
    );

  it('is above the details once they load, and gone back on the list', async () => {
    await open();

    expect(details()?.pane).toBe('guest');
    expect(top?.guest).toBe('loaded');
    expect(find('line')?.nextElementSibling).toBe(find('details'));

    await act(async () => top?.back?.());
    expect(top?.guest).toBeNull();
    expect(find('line')).toBeNull();
  });

  it.each([
    ['loading', () => new Promise<never>(() => {})],
    ['failed', () => Promise.reject(refusal(500))],
    ['notFound', () => Promise.reject(refusal(404))],
  ] as const)('is not kept while the page is %s', async (pane, read) => {
    reads.guest.mockImplementation(read);
    await open();

    expect(details()?.pane).toBe(pane);
    expect(top?.guest).toBe('notLoaded');
    expect(find('line')).toBeNull();
  });

  it('is not kept on a tablet on its side, where the guest is beside the list', async () => {
    layout.kind = 'tabletLandscape';
    await open();

    expect(details()?.pane).toBe('guest');
    expect(top?.guest).toBeNull();
    expect(find('line')).toBeNull();
  });
});
