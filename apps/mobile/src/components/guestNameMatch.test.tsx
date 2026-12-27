// @vitest-environment jsdom
import { ApiError } from '@soirely/api-client';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GuestForm, type GuestFormMode } from './GuestForm.tsx';

const { addGuest, updateGuest, none } = vi.hoisted(() => ({
  addGuest: vi.fn(),
  updateGuest: vi.fn(),
  none: (...names: string[]) => Object.fromEntries(names.map((name) => [name, () => null])),
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: <T,>(sheet: T) => sheet },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock('react-i18next', () => {
  const words = { t: (key: string) => key, i18n: { language: 'en' } };

  return { useTranslation: () => words };
});
vi.mock('expo-crypto', () => ({ randomUUID: () => 'key-1' }));
vi.mock('../api.ts', () => ({ api: { addGuest, updateGuest } }));
vi.mock('../signedIn.ts', () => ({ useSignedIn: () => ({ organisation: null }) }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en-GB' }));
vi.mock('../kit/fieldRefusal.ts', () => ({ useFieldRefusal: () => [null, () => {}, 0] }));
vi.mock('./AlertLine.tsx', () => none('AlertLine'));
vi.mock('./backToField.ts', () => none('backToField'));
vi.mock('./GuestIntakeWays.tsx', () => none('GuestIntakeStart'));
vi.mock('./Field.tsx', () => ({
  ...none('focusRefused'),
  Field: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TextField: ({
    value,
    onChangeText,
    testID,
  }: {
    value: string;
    onChangeText: (text: string) => void;
    testID: string;
  }) => (
    <button data-testid={testID} data-value={value} onClick={() => onChangeText('Marta Silva')} />
  ),
}));
vi.mock('./FormLayers.tsx', () => none('DoneLine'));
vi.mock('./GuestLanguage.tsx', () => none('LanguageField', 'languageOver'));
vi.mock('./PhoneEntry.tsx', () => none('PhoneEntry'));
vi.mock('./GuestGroup.tsx', () => none('GroupField', 'GroupPicker', 'pickProblemLine'));
vi.mock('./GuestNeeds.tsx', () => ({ NeedsSection: () => null, useNeedsRefs: () => () => ({}) }));
vi.mock('./ReadOut.tsx', () => none('readOut'));
vi.mock('./screenReaderFocus.ts', () => none('moveScreenReaderFocus'));
vi.mock('./settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));
vi.mock('./SummaryOverlays.tsx', () => ({
  ASK_WIDTH: 340,
  FocusedScreen: ({
    verb,
    ask,
    children,
  }: {
    verb: { onPress: () => void };
    ask: {
      title: string;
      body?: ReactNode;
      onConfirm: () => void;
    } | null;
    children: ReactNode;
  }) => (
    <main>
      <button data-testid="save" onClick={verb.onPress} />
      {ask != null && (
        <dialog data-testid="ask" data-title={ask.title}>
          {ask.body}
          <button data-testid="anyway" onClick={ask.onConfirm} />
        </dialog>
      )}
      {children}
    </main>
  ),
}));
vi.mock('./LimitRefusal.tsx', () => ({ useLimitRefusalOver: () => null }));
vi.mock('./ReadOnlyRefusal.tsx', () => none('ReadOnlyRefusalLayer'));
vi.mock('./SummaryRows.tsx', () => ({
  TextAction: ({
    label,
    onPress,
    testID,
  }: {
    label: string;
    onPress: () => void;
    testID: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock('./Text.tsx', () => none('Text'));
vi.mock('./useLeaveAsk.ts', () => ({ useLeaveAsk: () => ({ release: () => {} }) }));
vi.mock('./usePickerBack.ts', () => ({
  usePickerBack: () => ({ picker: null, show: () => {}, keysBack: () => undefined }),
}));

const listed = (members: object) => {
  const problem = {
    type: 'https://soirely.com/errors/guest_already_listed',
    title: 'Listed.',
    status: 409,
    ...members,
  };

  return new ApiError(problem, new Response(JSON.stringify(problem), { status: 409 }));
};
const ADD: GuestFormMode = { kind: 'add' };
const onView = vi.fn();
const onSaved = vi.fn();
const nothing = () => {};

let container: HTMLElement;
let root: Root;
const find = (testID: string) => container.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const press = (testID: string) => act(async () => find(testID)?.click());
const draw = (matchesGone = 0, mode = ADD) =>
  act(async () =>
    root.render(
      <GuestForm
        open
        mode={mode}
        eventId="e1"
        startCountry="GB"
        groups={[]}
        onGroupsStale={nothing}
        opener={{ current: null }}
        onClose={nothing}
        onSaved={onSaved}
        onView={onView}
        matchesGone={matchesGone}
      />,
    ),
  );
const addMarta = async () => {
  await press('guest.form.fullName');
  await press('save');
};

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetAllMocks();
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  await draw();
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('the name warning on Add guest (sc-202199)', () => {
  it('opens the one guest it names and creates nothing', async () => {
    addGuest.mockRejectedValue(listed({ guest: { id: 'g1' } }));
    await addMarta();

    expect(find('guest.form.view')?.textContent).toBe('guestList.viewGuest');
    await press('guest.form.view');

    expect(onView).toHaveBeenCalledWith('g1', 'Marta Silva');
    expect(addGuest).toHaveBeenCalledOnce();
    expect(find('ask')).not.toBeNull();
  });

  it.each([
    ['several people have the name', {}, 'guestList.duplicate'],
    [
      'a contact matches too',
      { matchedFields: ['fullName', 'email'], guest: { id: 'g1' } },
      'guestList.contactMatch',
    ],
  ])('offers nobody when %s', async (_, members, title) => {
    addGuest.mockRejectedValue(listed(members));
    await addMarta();

    expect(find('ask')?.dataset.title).toBe(title);
    expect(find('guest.form.view')).toBeNull();
  });

  it('forgets the guest a later refusal does not name', async () => {
    addGuest.mockRejectedValueOnce(listed({ guest: { id: 'g1' } }));
    await addMarta();
    addGuest.mockRejectedValueOnce(listed({}));
    await press('save');

    expect(find('ask')).not.toBeNull();
    expect(find('guest.form.view')).toBeNull();
  });

  it('comes down once that person is off the list, keeps the draft, and can come up again', async () => {
    addGuest.mockRejectedValue(listed({ guest: { id: 'g1' } }));
    await addMarta();
    await draw(1);

    expect(find('ask')).toBeNull();
    expect(find('guest.form.fullName')?.dataset.value).toBe('Marta Silva');
    await press('save');
    expect(find('guest.form.view')).not.toBeNull();
  });

  it('adds one separate guest after the visit, under the same key', async () => {
    addGuest.mockRejectedValueOnce(listed({ guest: { id: 'g1' } }));
    await addMarta();
    await press('guest.form.view');
    addGuest.mockResolvedValue({ fullName: 'Marta Silva' });
    await press('anyway');

    expect(addGuest.mock.calls.map(([, input, key]) => [input.allowDuplicate, key])).toEqual([
      [undefined, 'key-1'],
      [true, 'key-1'],
    ]);
    expect(onSaved).toHaveBeenCalledOnce();
  });
});
