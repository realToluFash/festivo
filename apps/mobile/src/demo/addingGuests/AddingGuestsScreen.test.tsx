// @vitest-environment jsdom
import type { PickedPerson } from '@soirely/domain';
import { type ReactNode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { focusedField } from '../../components/focusedField.ts';
import { formSays } from '../addGuest/guestFormWords.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import type { Within } from '../guestList/GuestListScreen.tsx';
import type { Layout } from '../guestList/guestListRules.ts';
import { listWords } from '../guestList/guestListWords.ts';
import type { Landing, Lands } from '../guestList/useLanding.ts';
import { LONG_LIST } from '../guestList/longList.ts';
import { GuestListRoute } from '../guestList/Route.tsx';
import { retried } from '../overviewStages/overviewStagesSample.ts';
import {
  begun,
  eventOf,
  guestsIn,
  keepVisit,
  kept,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { LayerBody } from './AddingGuestsLayer.tsx';
import { AddingGuestsScreen } from './AddingGuestsScreen.tsx';
import type { Part } from './addingGuestsRest.ts';
import type { EventRoom } from './addingGuestsRoom.ts';
import type { Judged, Saving } from './addingGuestsRules.ts';
import type { StateKey } from './addingGuestsStates.ts';
import { SIX } from './addingGuestsSample.ts';
import { LANGUAGES, type Language, STORY_WORDS, speechIn } from './addingGuestsWords.ts';
import { NO_LIST, shell } from './drawnForTests.tsx';

const { WORDS } = listWords('en');

const heard = vi.hoisted(() => [] as (string | null)[]);
const keys = vi.hoisted(() => ({ up: false }));
const { LANDS, landings } = vi.hoisted(() => {
  const landings: Landing[] = [];
  const LANDS: Lands = (landing, then) => {
    landings.push(landing);
    then();

    return () => undefined;
  };

  return { LANDS, landings };
});
const drawn = vi.hoisted(() => () => import('./drawnForTests.tsx'));

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('expo-router', async () => (await drawn()).ROUTER);
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => {}, stop: () => {} }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { useEffect } = await import('react');

  return {
    ...(await drawn()).READ_OUT,
    useReadOut: (words: string | null, { quietAtMount = false } = {}) =>
      useEffect(() => {
        if (!quietAtMount) heard.push(words);
        // Only what is read as it comes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []),
  };
});
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/Title.tsx', async () => (await drawn()).TITLE);
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../../components/backToField.ts', () => ({ backToField: () => undefined }));
vi.mock('../../components/focusedFieldInSight.ts', async () => (await drawn()).IN_SIGHT);
vi.mock('../../components/keyboardWatch.ts', () => ({
  useKeysUp: () => keys.up,
  useOnScreenKeysUp: () => keys.up,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/UnseenName.tsx', () => ({ UnseenName: () => null }));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../events/Route.tsx', async () => (await drawn()).EVENTS_SHELL);
vi.mock('../guestList/GuestListParts.tsx', async () => (await drawn()).LIST_PARTS);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../guestPage/GuestPageScreen.tsx', () => ({
  Guests: ({
    ways,
    contactsNote,
    notices,
  }: {
    ways: Readonly<Record<string, () => void>>;
    contactsNote: Within['contactsNote'];
    notices: Within['notices'];
  }) => (
    <>
      {Object.entries(ways).map(([way, open]) => (
        <button key={way} data-testid={way} onClick={open} />
      ))}
      <p data-testid="contactsNote">{contactsNote}</p>
      {notices?.(LANDS, () => undefined, NO_LIST)}
    </>
  ),
  GuestsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('./AddingGuestsPicks.tsx', () => ({
  ChoosePeople: ({
    onCancel,
    onReview,
  }: {
    onCancel: () => void;
    onReview: (people: readonly PickedPerson[]) => void;
  }) => (
    <>
      <button data-testid="choose.cancel" onClick={onCancel} />
      <button data-testid="choose.review" onClick={() => onReview(SIX)} />
    </>
  ),
  NumberSheet: () => null,
  PickerStandIn: ({
    gives,
    onCancel,
    onDone,
  }: {
    gives: string;
    onCancel: () => void;
    onDone: () => void;
  }) => (
    <>
      <button data-testid="picker.cancel" onClick={onCancel} />
      <button data-testid="picker.done" data-gives={gives} onClick={onDone} />
    </>
  ),
}));
vi.mock('./AddingGuestsReview.tsx', () => ({
  Review: (props: {
    all: readonly Judged[];
    event: SampleEvent | undefined;
    part: Part | null;
    saving: Saving;
    room: EventRoom | null;
    onRemove: (key: string) => void;
    onAdd: () => void;
    onCancel: () => void;
    onLeave: () => void;
  }) => (
    <div
      data-testid="review"
      data-at={props.saving.at}
      data-event={props.event?.name}
      data-from={props.part?.from}
      data-listed={props.room?.listed}
      data-rows={props.all.map(({ row }) => row.name).join('|')}
      data-trouble={props.saving.at === 'review' ? props.saving.trouble : null}
    >
      <button data-testid="review.cancel" onClick={props.onCancel} />
      <button data-testid="review.return" onClick={props.onLeave} />
      <button data-testid="review.add" onClick={props.onAdd} />
      <button
        data-testid="review.removeAll"
        onClick={() => props.all.forEach(({ row }) => props.onRemove(row.key))}
      />
    </div>
  ),
}));

const FORM = 'demo.addingGuests.form';
const NAME = `${FORM}.name`;
const NOTE = `${FORM}.note`;
const STEP_FREE = `${FORM}.access.step_free`;
const DISCARD = 'demo.addingGuests.leave.leave';

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  shell.systemBack.length = 0;
  keys.up = false;
  Object.assign(shell, {
    bottom: 0,
    stacked: false,
    window: { width: 375, height: 812 },
    tall: {},
    body: { room: 0, content: 0 },
  });
  landings.length = 0;
  heard.length = 0;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (state: StateKey, layout: Layout = 'phone', language: Language = 'en') => {
  shell.layout = layout;
  act(() =>
    root.render(
      <AddingGuestsScreen key={`${state}.${language}`} state={state} language={language} />,
    ),
  );
};
const find = <T extends HTMLElement>(testID: string) =>
  host.querySelector<T>(`[data-testid="${testID}"]`);

function get<T extends HTMLElement>(testID: string): T {
  const found = find<T>(testID);
  if (found == null) throw new Error(`${testID} is not drawn.`);

  return found;
}

const press = (testID: string) => act(() => get(testID).click());
/** Past the time in which a second press would be the rest of the first. */
const letGo = () => act(() => vi.advanceTimersByTime(600));
const systemBack = () => act(() => shell.systemBack.at(-1)?.());
const type = (testID: string, words: string) =>
  act(() => {
    const field = get<HTMLInputElement>(testID);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, words);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });

function writeRuth(): void {
  type(NAME, 'Ruth Example');
  type(NOTE, 'Sits near the door');
  press(STEP_FREE);
  get(`${FORM}.body`).scrollTop = 640;
}

const formInSight = () => find(FORM) != null && find(FORM)?.closest('[data-unseen="true"]') == null;

function expectRuth(): void {
  expect(formInSight()).toBe(true);
  expect(get<HTMLInputElement>(NAME).value).toBe('Ruth Example');
  expect(get<HTMLInputElement>(NOTE).value).toBe('Sits near the door');
  expect(get(STEP_FREE).dataset.checked).toBe('true');
  expect(get(`${FORM}.body`).scrollTop).toBe(640);
}

const WAYS = {
  contacts: () => {
    press(`${FORM}.contacts`);
    press('picker.done');
  },
  paste: () => press(`${FORM}.paste`),
} as const;

describe('a guest half written while a batch is looked at (AG-02)', () => {
  it.each([
    ['contacts', 'phone'],
    ['contacts', 'portrait'],
    ['contacts', 'landscape'],
    ['paste', 'phone'],
    ['paste', 'portrait'],
    ['paste', 'landscape'],
  ] as const)('is as it was once the batch from %s is discarded, on %s', (way, layout) => {
    draw('form', layout);
    writeRuth();
    WAYS[way]();
    expect(find('review')).not.toBeNull();
    press('review.cancel');
    press(DISCARD);

    expect(find('review')).toBeNull();
    expectRuth();
  });

  it('is as it was once the picker is closed, by Cancel or by the system’s Back', () => {
    draw('form');
    writeRuth();
    press(`${FORM}.contacts`);
    press('picker.cancel');
    expectRuth();
    press(`${FORM}.contacts`);
    systemBack();

    expect(find('picker.done')).toBeNull();
    expectRuth();
  });

  it('is as it was once the review is closed by the system’s Back', () => {
    draw('form');
    writeRuth();
    WAYS.contacts();
    systemBack();
    systemBack();
    expect(find(DISCARD)).toBeNull();
    expect(find('review')).not.toBeNull();
    systemBack();
    press(DISCARD);

    expectRuth();
  });

  it('is as it was once a review with nobody left is closed', () => {
    draw('form');
    writeRuth();
    WAYS.contacts();
    press('review.removeAll');
    press('review.cancel');

    expect(find(DISCARD)).toBeNull();
    expectRuth();
  });

  it('is neither seen, pressed nor read out behind the review', () => {
    draw('form', 'landscape');
    WAYS.contacts();
    const form = get(FORM);
    const layer = form.closest<HTMLElement>('[data-unseen="true"]');

    expect(layer?.dataset).toMatchObject({ pointers: 'none', unheard: 'true' });
    expect(form.dataset.modal).toBe('false');
  });

  it('is still there at the next + after the batch is saved, and gone after its own Cancel', () => {
    draw('form');
    writeRuth();
    WAYS.contacts();
    press('review.add');
    act(() => vi.advanceTimersByTime(2000));
    expect([find('review'), formInSight()]).toEqual([null, false]);
    press(WORDS.add);
    expectRuth();
    press(`${FORM}.cancel`);
    press(`${FORM}.ask.discard`);
    expect(find(FORM)).toBeNull();
    press(WORDS.add);

    expect(get<HTMLInputElement>(NAME).value).toBe('');
  });
});

describe('the event a review is for', () => {
  const { name: EVENT } = LONG_LIST;

  it.each([
    ['phone', 'review', EVENT],
    ['portrait', 'pasted', EVENT],
    ['landscape', 'review', undefined],
    ['landscape', 'pasted', undefined],
  ] as const)('is said over it on a %s, unless the sidebar says it: %s', (layout, state, name) => {
    draw(state, layout);

    expect(get('review').dataset.event).toBe(name);
  });
});

describe('a review opened from the list', () => {
  it('returns to the list, with a half-written guest kept or not', () => {
    draw('top');
    press(WORDS.paste);
    press('review.cancel');
    press(DISCARD);
    expect([find('review'), find(FORM)]).toEqual([null, null]);
    press(WORDS.add);
    writeRuth();
    WAYS.paste();
    press('review.add');
    act(() => vi.advanceTimersByTime(2000));
    press(WORDS.paste);
    press('review.cancel');
    press(DISCARD);

    expect([find('review'), formInSight()]).toEqual([null, false]);
  });
});

describe('a review from the list of an event that is offline', () => {
  const EVENT = eventOf('dayOffline');
  const OPENS = {
    contacts: () => {
      press(WORDS.fromContacts);
      press('picker.done');
    },
    paste: () => press(WORDS.paste),
  } as const;

  it.each(['contacts', 'paste'] as const)(
    'from %s adds nobody and stays, and adds them once Try again has read',
    (way) => {
      keepVisit(begun('dayOffline'));
      act(() =>
        root.render(<GuestListRoute state="top" event={EVENT} filter={null} language="en" />),
      );
      const before = guestsIn(visitNow(), EVENT);
      OPENS[way]();
      press('review.add');
      act(() => vi.advanceTimersByTime(2000));
      expect(get('review').dataset.trouble).toBe('offline');
      expect(guestsIn(visitNow(), EVENT)).toBe(before);

      const told = visitNow().events[EVENT]?.told;
      if (told == null) throw new Error('The visit has not this event.');
      act(() => keepVisit(kept(visitNow(), EVENT, { told: retried(told) })));
      press('review.add');
      act(() => vi.advanceTimersByTime(2000));
      expect(find('review')).toBeNull();
      expect(guestsIn(visitNow(), EVENT)?.length).toBeGreaterThan(before?.length ?? 0);
    },
  );
});

describe('what Add guest says of contacts before the phone asks for them', () => {
  const LINE = `${FORM}.contactsLine`;
  const READS = STORY_WORDS.en.readsContacts;

  it.each([
    ['older-android', READS],
    ['refused', READS],
  ] as const)('is its own on Android 16 and earlier: %s', (state, line) => {
    draw(state);

    expect(get(LINE).textContent).toBe(line);
  });

  it('is in a tip named for From contacts where the phone has its own picker', () => {
    const { t } = speechIn('en');
    draw('form');
    expect(get(LINE).textContent).not.toContain(t('fromContacts.line'));
    expect(get(`${FORM}.contactsTip`).getAttribute('aria-label')).toBe(
      formSays(t, 'helpWith', { field: t('fromContacts.button') }),
    );
    press(`${FORM}.contactsTip`);
    expect(get(`${FORM}.contactsTip.words`).textContent).toBe(t('fromContacts.line'));
  });

  it('is there again, with what was typed, after Choose people is closed', () => {
    draw('older-android');
    writeRuth();
    press(`${FORM}.contacts`);
    expect(find('picker.done')).toBeNull();
    press('choose.cancel');

    expectRuth();
    expect(get(LINE).textContent).toBe(READS);
  });

  it('is the same on Add guest once the Choose people a link opened at is closed', () => {
    draw('choose-people');
    press('choose.cancel');
    press(WORDS.add);
    expect(get(LINE).textContent).toBe(READS);

    press(`${FORM}.contacts`);
    expect(find('picker.done')).toBeNull();
    expect(find('choose.review')).not.toBeNull();
  });

  it('goes on to the review of who was ticked', () => {
    draw('older-android');
    press(`${FORM}.contacts`);
    press('choose.review');

    expect(get('review').dataset.rows?.split('|')).toHaveLength(6);
  });

  it('opens the phone’s picker for one person where access was refused', () => {
    draw('refused');
    press(`${FORM}.contacts`);

    expect(find('choose.review')).toBeNull();
    expect(find('picker.done')).not.toBeNull();
  });
});

describe('how many people the phone’s own picker shows and gives (AG-13)', () => {
  it.each([
    ['refused', `${FORM}.contacts`, 'one', 1],
    ['refused-empty', WORDS.fromContacts, 'one', 1],
    ['form', `${FORM}.contacts`, 'many', SIX.length],
    ['empty', WORDS.fromContacts, 'many', SIX.length],
  ] as const)('is the same number, from %s', (state, entry, gives, picked) => {
    draw(state);
    press(entry);
    press('picker.cancel');
    expect([find('picker.done'), find('review')]).toEqual([null, null]);

    press(entry);
    expect(get('picker.done').dataset.gives).toBe(gives);
    press('picker.done');
    expect(get('review').dataset.rows?.split('|')).toHaveLength(picked);
  });
});

describe('what the empty list says of contacts before the phone asks for them', () => {
  it.each(LANGUAGES)('is what Add guest says on Android 16 and earlier, in %s', (language) => {
    for (const state of ['older-android-empty', 'refused-empty'] as const) {
      draw(state, 'phone', language);
      expect(get('contactsNote').textContent).toBe(STORY_WORDS[language].readsContacts);
    }
  });

  it('is left to the list with the phone’s own picker', () => {
    draw('empty');
    expect(get('contactsNote').textContent).toBe('');
  });

  it('goes straight to Choose people, or to the picker for one where access was refused', () => {
    draw('older-android-empty');
    press(WORDS.fromContacts);
    expect([find('choose.review') != null, find('picker.done') != null]).toEqual([true, false]);

    draw('refused-empty');
    press(WORDS.fromContacts);
    expect([find('choose.review') != null, find('picker.done') != null]).toEqual([false, true]);
  });
});

describe('the private note above the keys', () => {
  it('is one field with its tip under it, so a lift shows both', () => {
    draw('form');
    press(`${NOTE}Tip`);
    act(() => get(NOTE).focus());
    const field = focusedField() as unknown as HTMLElement | null;

    expect(field?.contains(get(NOTE))).toBe(true);
    expect(field?.textContent).toBe(speechIn('en').t('guestNeeds.noteHint'));
  });
});

describe('the end of a body with no foot under it', () => {
  it.each([
    ['a phone with no bar of its own', 'phone', 0, true, 24],
    ['a phone with a home indicator', 'phone', 34, true, 44],
    ['a phone with three buttons', 'phone', 48, true, 58],
    ['a sheet, clear of the edge', 'landscape', 34, true, 24],
    ['a body with a foot, which clears the bar itself', 'phone', 34, false, 24],
  ] as const)('is clear of the phone’s own bar: %s', (_name, layout, bottom, fades, clear) => {
    Object.assign(shell, { layout, bottom });
    act(() =>
      root.render(
        <LayerBody foot={24} fades={fades} testID="body">
          {null}
        </LayerBody>,
      ),
    );

    expect(get('body').dataset.foot).toBe(String(clear));
  });

  it('fades while there is more, and not over the keys, where the field being typed in comes to rest', () => {
    Object.assign(shell, { layout: 'phone', body: { room: 300, content: 900 } });
    const drawn = () => {
      act(() =>
        root.render(
          <LayerBody foot={24} fades testID="body">
            {null}
          </LayerBody>,
        ),
      );

      return get('body').nextElementSibling != null;
    };
    expect(drawn()).toBe(true);

    keys.up = true;
    expect(drawn()).toBe(false);
  });
});

describe('a pick reviewed 250 at a time (AG-04)', () => {
  const REST = 'demo.addingGuests.rest';
  const LEAVE = 'demo.addingGuests.leave';
  const KEEP = `${LEAVE}.keep`;
  const onList = () => guestsIn(visitNow(), LONG_LIST.id)?.length;
  const inReview = () => {
    const { from, rows = '' } = get('review').dataset;

    return [Number(from), rows.split('|').length];
  };
  const add = () => {
    press('review.add');
    act(() => vi.advanceTimersByTime(2000));
  };
  const pickAgain = () => {
    press(WORDS.fromContacts);
    press('picker.done');
  };

  it('brings the list to its count after a save, once, and goes on with the rest', () => {
    draw('many-fixed');
    expect(inReview()).toEqual([0, 250]);
    add();

    expect(onList()).toBe(1249);
    expect(get(REST).textContent).toMatch(
      /^249 guests addedReview the next 621 reviewed row left/u,
    );
    expect([find('demo.addingGuests.toast'), landings.length]).toEqual([null, 1]);
    press(`${REST}.next`);
    expect(inReview()).toEqual([250, 62]);
    add();
    expect([onList(), find(REST)]).toEqual([1311, null]);
    expect(get('demo.addingGuests.toast').textContent).toBe('62 guests added');
  });

  it('asks before the rest is let go, keeps who is added, and leaves the review to go on with', () => {
    draw('next');
    press('review.cancel');
    expect(get(LEAVE).textContent).toMatch(
      /^Discard 62 picked people\?Guests already added stay on the guest list/u,
    );
    press(KEEP);
    expect(inReview()).toEqual([250, 62]);
    press('review.cancel');
    press(DISCARD);

    expect([onList(), find('review'), find(REST)]).toEqual([1249, null, null]);
  });

  it('counts the contacts still to come in the question, on the first review of them', () => {
    draw('many-fixed');
    press('review.cancel');

    expect(get(LEAVE).textContent).toMatch(/^Discard 312 picked people\?/u);
    expect(get(LEAVE).textContent).not.toMatch(/already added/u);
  });

  it('asks before a new pick takes the place of one still waiting', () => {
    draw('rest');
    pickAgain();
    expect(find('review')).toBeNull();
    press(KEEP);
    expect(get(REST).textContent).toMatch(/62 of the 312/u);
    pickAgain();
    press(DISCARD);

    expect(inReview()).toEqual([0, 6]);
    press('review.cancel');
    press(DISCARD);
    expect(find(REST)).toBeNull();
  });

  it('keeps who is still to review while one guest is written', () => {
    draw('rest');
    press(WORDS.add);
    press(`${FORM}.cancel`);

    expect(get(`${REST}.next`).textContent).toBe('Review the next 62');
    expect(landings).toHaveLength(1);
  });

  it('opens the second review of 501 with one contact after it', () => {
    draw('pick-501');
    expect(inReview()).toEqual([250, 250]);
    add();

    expect(get(`${REST}.next`).textContent).toBe('Review the next 1');
    press(`${REST}.next`);
    expect(inReview()).toEqual([500, 1]);
  });
});

describe('a save left without an answer (AG-03)', () => {
  const UNSURE = 'demo.addingGuests.unsure';
  const ACT = `${UNSURE}.action`;
  const onList = () => guestsIn(visitNow(), LONG_LIST.id)?.length;
  const answer = () => act(() => vi.advanceTimersByTime(2000));

  it('stands on the list, sends nothing when it is asked about, and adds the guests once', () => {
    draw('unconfirmed');
    press('review.cancel');
    letGo();
    press(DISCARD);
    letGo();
    expect(get(UNSURE).textContent).toBe(
      'Soirely could not confirm a save.5 guests from contacts, sent at\u00a009:41.Check now',
    );
    press(ACT);
    press(ACT);
    expect([get(ACT).textContent, onList()]).toEqual(['Checking…', 1000]);
    answer();
    expect(get(UNSURE).textContent).toMatch(
      /Checked at\u00a009:41\. Still unconfirmed\.Check again$/u,
    );
    press(ACT);
    answer();

    expect([find(UNSURE), onList()]).toEqual([null, 1005]);
    expect(get('demo.addingGuests.toast').textContent).toBe('5 guests added');
  });

  it('is read out as its review is left, and not again when the list opens again', () => {
    draw('unconfirmed');
    press('review.cancel');
    letGo();
    press(DISCARD);
    const unsaid = () => heard.filter((words) => words?.startsWith('Soirely could not confirm'));
    expect(unsaid()).toHaveLength(1);
    letGo();
    press(WORDS.add);
    type(NAME, 'Ruth Example');
    press(`${FORM}.add`);
    answer();

    expect(onList()).toBe(1001);
    expect(find(UNSURE)).not.toBeNull();
    expect(unsaid()).toHaveLength(1);
  });

  it('opens its rows again once it is found not saved, and adds them once from there', () => {
    draw('unsure-refused');
    expect(get(UNSURE).textContent).toMatch(/^Those 5 guests were not added\./u);
    press(ACT);
    expect(find(UNSURE)).toBeNull();
    expect(get('review').dataset.rows?.split('|')).toHaveLength(6);
    press('review.add');
    answer();

    expect(onList()).toBe(1005);
  });

  it('starts a guest by hand where its rows are gone', () => {
    draw('unsure-refused-gone');
    expect(get(ACT).textContent).toBe('Add guest');
    press(ACT);

    expect([formInSight(), find(UNSURE)]).toEqual([true, null]);
  });

  it('is asked about by itself where there are two', () => {
    draw('unsure-two');
    const all = () => [...host.querySelectorAll(`[data-testid="${UNSURE}.title"]`)];
    expect(all()).toHaveLength(2);
    press(ACT);
    answer();
    press(ACT);
    answer();

    expect(all()).toHaveLength(1);
    expect(get(UNSURE).textContent).toMatch(/from a pasted list, sent at\u00a009:20/u);
  });

  it('has a button for each that says which save it asks about (AG-12)', () => {
    draw('unsure-two');
    const names = [...host.querySelectorAll('[data-testid="demo.addingGuests.unsure.action"]')].map(
      (button) => button.getAttribute('aria-label'),
    );

    expect(names).toEqual([
      'Check now, 5 guests from contacts, sent at 09:32',
      'Check now, 6 guests from a pasted list, sent at 09:20',
    ]);
  });

  it('is there on the empty list', () => {
    draw('unsure-empty');

    expect(find(UNSURE)).not.toBeNull();
  });
});

describe('leaving a save nobody confirmed with contacts still to review (AG-09)', () => {
  const REST = 'demo.addingGuests.rest';
  const UNSURE = 'demo.addingGuests.unsure';
  const TOAST = 'demo.addingGuests.toast';
  const LEAVE = 'demo.addingGuests.leave';
  const KEEP = `${LEAVE}.keep`;
  const WARNED =
    'Leave this review?Soirely still cannot confirm the save. Leaving this review sends no further save request.';
  const WAITING = 'If you leave, 62 contacts still to review will be removed from your selection.';
  const ENDS = 'Keep reviewingReturn to Guests';
  const LATE_MS = 12_000;
  const WAYS_IN = [
    ['Cancel, with a retry', 'many-unconfirmed', 'review.cancel'],
    ['Return to Guests, with none', 'many-no-retry', 'review.return'],
  ] as const;
  const onList = () => guestsIn(visitNow(), LONG_LIST.id)?.length;
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const twice = (testID: string) => {
    const button = get(testID);
    act(() => {
      button.click();
      button.click();
    });
  };
  /** A hardware keyboard's press does not pass through the touches of what is around the button. */
  const twiceByKeys = (testID: string) => {
    const button = get(testID);
    const enter = () =>
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    act(() => {
      enter();
      enter();
    });
  };

  const asks = (opener: string) => {
    press(opener);
    letGo();
  };

  it.each([
    ['leave-many-unconfirmed', WAITING],
    ['leave-many-no-retry', WAITING],
    [
      'leave-one-waiting',
      'If you leave, 1 contact still to review will be removed from your selection.',
    ],
    ['leave-none-waiting', null],
    ['leave-unconfirmed', null],
    ['pasted-leave-unconfirmed', null],
    ['pasted-leave-no-retry', null],
  ] as const)(
    'says before the buttons who is let go, and again with the second: %s',
    (at, said) => {
      draw(at);

      expect(get(LEAVE).textContent).toBe(`${WARNED}${said ?? ''}${ENDS}`);
      expect(get(DISCARD).getAttribute('aria-description')).toBe(said);
      expect(get(KEEP).getAttribute('aria-description')).toBeNull();
    },
  );

  it('leaves the question about people nobody has sent as it was', () => {
    draw('many-fixed');
    press('review.cancel');

    expect(get(LEAVE).textContent).toMatch(/^Discard/u);
    expect(get(LEAVE).textContent).not.toMatch(/If you leave/u);
    expect(get(DISCARD).getAttribute('aria-description')).toBeNull();
  });

  describe.each(WAYS_IN)('from %s', (_way, state, opener) => {
    it.each([
      ['Keep reviewing', () => press(KEEP)],
      ['Keep reviewing, twice', () => twice(KEEP)],
      ['Keep reviewing, twice by a keyboard', () => twiceByKeys(KEEP)],
      ['the phone’s own Back', systemBack],
      [
        'the phone’s own Back, twice',
        () => {
          systemBack();
          systemBack();
        },
      ],
    ] as const)('keeps the 62 and sends nothing: %s', (_choice, choose) => {
      draw(state);
      asks(opener);
      choose();
      press(opener);
      expect([find(LEAVE), get('review').dataset.at]).toEqual([null, 'unconfirmed']);
      wait(3000);
      press(opener);

      expect(get(LEAVE).textContent).toContain(WAITING);
      expect(onList()).toBe(1000);
    });

    it.each([
      ['once', press],
      ['twice', twice],
      ['twice by a keyboard', twiceByKeys],
    ] as const)('lets the 62 go and sends nothing, pressed %s', (_times, choose) => {
      draw(state);
      asks(opener);
      choose(DISCARD);
      press(WORDS.add);
      press(`${UNSURE}.action`);

      expect([find('review'), find(REST), formInSight()]).toEqual([null, null, false]);
      expect(host.querySelectorAll(`[data-testid="${UNSURE}"]`)).toHaveLength(1);
      expect(get(`${UNSURE}.action`).textContent).toBe('Check now');
      wait(LATE_MS);
      expect([onList(), find(TOAST), find(REST)]).toEqual([1000, null, null]);
      press(WORDS.add);
      expect(formInSight()).toBe(true);
    });
  });

  it.each(WAYS_IN)('opens once, and takes no choice from the same tap: %s', (_way, at, opener) => {
    draw(at);
    press(opener);
    press(DISCARD);
    systemBack();
    expect([find(LEAVE) != null, find(UNSURE)]).toEqual([true, null]);
    letGo();
    press(DISCARD);

    expect([find(LEAVE), find(UNSURE) != null]).toEqual([null, true]);
  });

  describe('with the first answer coming late', () => {
    const opened = () => {
      draw('leave-late');

      return get(LEAVE);
    };

    it('leaves the open question as it is, and Keep reviewing then goes on to the 62, once', () => {
      const question = opened();
      const said = question.textContent;
      wait(LATE_MS);
      expect([find(LEAVE), question.textContent, onList()]).toEqual([question, said, 1000]);
      twice(KEEP);
      press(`${REST}.next`);

      expect([find('review'), onList()]).toEqual([null, 1249]);
      expect(get(`${REST}.next`).textContent).toBe('Review the next 62');
      letGo();
      press(`${REST}.next`);
      expect(get('review').dataset).toMatchObject({ from: '250', at: 'review' });
      wait(LATE_MS);
      expect(onList()).toBe(1249);
    });

    it('says how many were added after Return to Guests, once, and lets the 62 go', () => {
      opened();
      wait(LATE_MS);
      twice(DISCARD);

      expect(get(TOAST).textContent).toBe('249 guests added');
      expect([find('review'), find(REST), find(UNSURE), onList()]).toEqual([
        null,
        null,
        null,
        1249,
      ]);
      wait(LATE_MS);
      expect([find(TOAST), onList()]).toEqual([null, 1249]);
    });

    it('goes on to the 62 where the answer comes just after Keep reviewing', () => {
      opened();
      wait(LATE_MS - 100);
      press(KEEP);
      expect(get('review').dataset.at).toBe('unconfirmed');
      wait(100);

      expect([find('review'), onList()]).toEqual([null, 1249]);
      expect(get(`${REST}.next`).textContent).toBe('Review the next 62');
    });

    it('takes the notice for the count where it comes just after Return to Guests', () => {
      opened();
      wait(LATE_MS - 100);
      press(DISCARD);
      expect(find(UNSURE)).not.toBeNull();
      wait(100);

      expect(get(TOAST).textContent).toBe('249 guests added');
      expect([find('review'), find(REST), find(UNSURE), onList()]).toEqual([
        null,
        null,
        null,
        1249,
      ]);
    });

    it('waits for the list to say it where a guest is being written', () => {
      opened();
      press(DISCARD);
      letGo();
      press(WORDS.add);
      wait(LATE_MS);
      expect(find(TOAST)).toBeNull();
      press(`${FORM}.cancel`);
      expect(get(TOAST).textContent).toBe('249 guests added');
      wait(LATE_MS);

      expect(find(TOAST)).toBeNull();
    });

    it('adds nobody twice after a check or a retry has found them', () => {
      opened();
      press(KEEP);
      letGo();
      press('review.add');
      wait(LATE_MS - 1000);

      expect([onList(), find(REST) != null]).toEqual([1249, true]);
      wait(LATE_MS);
      expect([onList(), find(TOAST), find(REST) != null]).toEqual([1249, null, true]);
    });

    it('comes to the review by pressing alone, with a retry and with none', () => {
      draw('many-late');
      press('review.add');
      wait(2000);
      asks('review.cancel');
      expect(get(LEAVE).textContent).toContain(WAITING);
      press(KEEP);
      letGo();
      press('review.add');
      wait(2000);
      press('review.return');
      wait(20_000);
      expect(get(LEAVE).textContent).toContain(WAITING);
      press(DISCARD);

      expect([onList(), get(TOAST).textContent]).toEqual([1249, '249 guests added']);
    });
  });
});

describe('the question about them on an iPad at the accessibility sizes (163 to 165)', () => {
  const LEAVE = 'demo.addingGuests.leave';
  const ON_ITS_SIDE = { width: 1194, height: 834 };
  const UPRIGHT = { width: 834, height: 1194 };
  const tall = (heights: Readonly<Record<number, number>>) =>
    Object.fromEntries(Object.entries(heights).map(([at, high]) => [`${LEAVE}.at.${at}`, high]));
  const drawnAt = (window: typeof UPRIGHT, heights: Readonly<Record<number, number>>) => {
    Object.assign(shell, { stacked: true, window, tall: tall(heights) });
    draw('leave-many-unconfirmed', window === ON_ITS_SIDE ? 'landscape' : 'portrait');

    return get(LEAVE).dataset;
  };

  it('is the least width at which it stands whole', () => {
    const heights = { 400: 1667, 480: 1448, 600: 1214, 720: 892, 840: 814, 960: 737, 1080: 737 };

    expect(drawnAt(ON_ITS_SIDE, { ...heights, 1154: 737 })).toMatchObject({
      wide: '960',
      unseen: 'false',
    });
    expect(drawnAt(UPRIGHT, { ...heights, 794: 892 }).wide).toBe('720');
    expect(get(`${LEAVE}.at.720`).dataset.position).toBe('absolute');
  });

  it('is 400, and scrolls, where it stands whole at none, and is not seen until that is known', () => {
    expect(drawnAt(UPRIGHT, { 400: 1700, 480: 1500 })).toMatchObject({
      wide: '794',
      unseen: 'true',
    });
    expect(
      drawnAt(UPRIGHT, { 400: 1700, 480: 1500, 600: 1300, 720: 1200, 794: 1190 }),
    ).toMatchObject({ wide: '400', unseen: 'false' });
  });

  it('is as wide as a phone lets it be, and any other question 400', () => {
    Object.assign(shell, { stacked: true });
    draw('leave-many-unconfirmed');
    expect(get(LEAVE).dataset.wide).toBe('335');
    Object.assign(shell, { window: ON_ITS_SIDE });
    draw('leave-next', 'landscape');

    expect(get(LEAVE).dataset.wide).toBe('400');
  });

  it('is the ordinary 320 below them', () => {
    Object.assign(shell, { window: ON_ITS_SIDE });
    draw('leave-many-unconfirmed', 'landscape');

    expect(get(LEAVE).dataset.wide).toBe('320');
  });
});

describe('more people than the plan has room for (AG-06)', () => {
  const NAMING_EVENT = 'naming-ceremony';
  const people = () =>
    guestsIn(visitNow(), NAMING_EVENT)?.reduce((sum, one) => sum + 1 + one.companions.length, 0);
  const add = () => {
    press('review.add');
    act(() => vi.advanceTimersByTime(2000));
  };

  it('adds nobody and keeps the rows', () => {
    draw('no-room');
    add();

    expect([get('review').dataset.trouble, people()]).toEqual(['noRoom', 93]);
    expect(get('review').dataset.rows?.split('|')).toHaveLength(6);
  });

  it('adds nobody where somebody else takes the last place first, and counts who they added', () => {
    draw('room-taken');
    expect(people()).toBe(93);
    add();
    expect([get('review').dataset.trouble, people()]).toEqual(['noRoom', 94]);
    expect(get('review').dataset.rows?.split('|')).toHaveLength(6);
    expect(get('review').dataset.listed).toBe('94');
  });

  it('adds the seven that fit, and the plan is then full', () => {
    draw('room-fits');
    add();

    expect([find('review'), people()]).toEqual([null, 100]);
  });
});

describe('a question taller than its screen (86 to 89)', () => {
  const EDGE = 'demo.addingGuests.leave.under';
  const edgeSeen = () => get(EDGE).dataset.unseen === 'false';

  it('marks its lower edge until both its buttons are in view', () => {
    Object.assign(shell, { stacked: true, body: { room: 615, content: 1301 } });
    draw('leave-next');
    const body = get('demo.addingGuests.leave.body');
    const scrollTo = (y: number) =>
      act(() => {
        body.scrollTop = y;
        body.dispatchEvent(new Event('scroll'));
      });
    expect(edgeSeen()).toBe(true);
    scrollTo(500);
    expect(edgeSeen()).toBe(true);
    scrollTo(686);
    expect(edgeSeen()).toBe(false);
    scrollTo(0);

    expect(edgeSeen()).toBe(true);
  });

  it('leaves it clear where it all fits', () => {
    Object.assign(shell, { stacked: true, body: { room: 1056, content: 1056 } });
    draw('leave-next', 'portrait');

    expect(edgeSeen()).toBe(false);
  });
});
