// @vitest-environment jsdom
import { type ComponentProps, type ReactElement, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import type { Refusal } from '../requiredFields/RequiredParts.tsx';
import { AgreeSheet, RecordSheet } from './GuestPageRecord.tsx';
import {
  ABIMBOLA,
  EMEKA,
  FEMI,
  FOLASADE,
  INES,
  LISTED,
  SOPHIE,
  detailsOf,
  repliesNotComing,
  withAnotherPlace,
} from './guestPageSample.ts';
import type { FormLayer } from './GuestPageLayer.tsx';
import { SpeechProvider } from './GuestPageSpeech.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const seen = vi.hoisted(() => ({ brought: [] as string[], focused: [] as string[] }));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('../../components/AlertLine.tsx', () => ({
  AlertLine: ({ text }: { text: string }) => <p role="alert">{text}</p>,
}));
vi.mock('../../components/Amber.tsx', () => {
  const Choice = ({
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
  );

  return {
    Amber: ({
      title,
      testID,
      children,
    }: {
      title: string;
      testID: string;
      children: ReactNode;
    }) => (
      <section data-testid={testID}>
        <h2>{title}</h2>
        {children}
      </section>
    ),
    AmberChoices: ({
      first,
      second,
    }: Record<'first' | 'second', ComponentProps<typeof Choice>>) => (
      <>
        <Choice {...first} />
        <Choice {...second} />
      </>
    ),
    AmberLine: ({ text }: { text: string }) => <p>{text}</p>,
  };
});
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/GuestRecordHeading.tsx', () => ({
  GuestRecordHeading: ({ name, holderLabel }: { name: string; holderLabel?: string }) => (
    <h1>{[name, holderLabel].filter((part) => part != null).join(', ')}</h1>
  ),
}));
vi.mock('../../components/RadioMark.tsx', () => ({ RadioMark: () => null }));
vi.mock('../../components/ReplyMark.tsx', () => ({ ReplyMark: () => null }));
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: HTMLElement | null) =>
    seen.focused.push(view?.dataset.testid ?? 'nothing'),
}));
vi.mock('../../components/Sheet.tsx', () => ({ useFocusBack: () => undefined }));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../guestList/GuestListParts.tsx', () => ({ ReplyMark: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('./GuestPageLayer.tsx', () => ({
  FORM_SIDE: 20,
  FormLayer: ({ verb, under, onCancel, children }: ComponentProps<typeof FormLayer>) => (
    <div>
      <button data-testid="save" disabled={verb.off} onClick={verb.onPress} />
      <button data-testid="cancel" onClick={onCancel} />
      <header>{under}</header>
      <main>{children}</main>
    </div>
  ),
}));
vi.mock('../../components/SummaryOverlays.tsx', () => ({
  FocusedScreen: ({ verb, children }: { verb: { onPress: () => void }; children: ReactNode }) => (
    <div>
      <button data-testid="save" onClick={verb.onPress} />
      {children}
    </div>
  ),
}));
vi.mock('../../components/Text.tsx', async () => ({ Text: (await drawn()).Drawn }));
vi.mock('../requiredFields/RequiredParts.tsx', async () => {
  const { useEffect } = await import('react');

  return {
    BringRefused: ({ refusal }: { refusal: Refusal | null }) => {
      useEffect(() => {
        if (refusal == null) return;
        const group = refusal.shown.current as unknown as HTMLElement | null;
        seen.brought.push(group?.firstElementChild?.textContent ?? 'nothing');
        refusal.settled();
      }, [refusal]);

      return null;
    },
  };
});

const named = (wanted: string) => {
  const listed = LISTED.find(({ name }) => name === wanted);
  if (listed == null) throw new Error(`${wanted} is not on the list.`);

  return detailsOf(listed);
};
const guest = named(EMEKA);
const household = named(SOPHIE);
const twoPlaces = withAnotherPlace(named(FEMI));
const REPLY = 'Choose their reply.';
const HOW = 'Choose how they told you.';
const COMING = 'demo.guestPage.record.coming';
const PHONE = 'demo.guestPage.record.how.phone';
const placeAt = (at: number, answer: 'coming' | 'notComing') =>
  `demo.guestPage.record.place.${at}.${answer}`;

let host: HTMLElement;
let root: Root;
const saved = vi.fn();
const closed = vi.fn();

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(seen, { brought: [], focused: [] });
  saved.mockReset();
  closed.mockReset();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const at = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const press = (testID: string) => act(() => at(testID)?.click());
const wrongs = () => [
  ...host.querySelectorAll('[role="alert"], [data-testid="demo.guestPage.record.wrong"]'),
];
const errors = () => wrongs().map((one) => one.textContent);
const under = () => host.querySelector('header')?.textContent;
const plain = (words: string | null | undefined) => (words ?? '').replaceAll('\u00a0', ' ');
const page = () => plain(host.querySelector('main')?.textContent);
const draw = (form: ReactElement) =>
  act(() => root.render(<SpeechProvider language="en">{form}</SpeechProvider>));
const sheet = { open: true, guest, sending: false, refused: false, opener: { current: null } };
const record = (part: Partial<ComponentProps<typeof RecordSheet>> = {}) =>
  draw(
    <RecordSheet
      {...sheet}
      event={TOLD.planning.event}
      started={false}
      onClose={closed}
      onSave={saved}
      {...part}
    />,
  );
/** What stands straight above and straight below an error. */
const around = (words: string) => {
  const error = wrongs().find((one) => one.textContent === words);
  const next = error?.nextElementSibling;

  return [
    error?.previousElementSibling?.textContent,
    (next?.matches('[data-testid]') ? next : next?.querySelector('[data-testid]'))?.getAttribute(
      'data-testid',
    ),
  ];
};

describe('the order Record a reply asks in (sc-190519)', () => {
  const order = (...words: string[]) => words.map((one) => page().indexOf(one));

  it('asks who comes with them straight under the reply, then says what it counts as', () => {
    record();
    press(COMING);
    const found = order(
      'Dr Emeka Nwosu, Invitation holder',
      'Their reply',
      'Who’s coming with them',
      'Is Adanna Nwosu coming?',
      'This counts as their reply',
      'How did they tell you?',
      'It counts in the numbers straight away',
    );

    expect(found).not.toContain(-1);
    expect(found).toEqual(found.toSorted((a, b) => a - b));
  });

  it('keeps that order in a household too, whose ticks stay', () => {
    record({ guest: household });
    press(COMING);
    const found = order('Their reply', 'Marc Laurent', 'This counts as their reply');

    expect(found).not.toContain(-1);
    expect(found).toEqual(found.toSorted((a, b) => a - b));
    expect(at('demo.guestPage.record.holder')?.dataset.checked).toBe('true');
    expect(at('demo.guestPage.record.place.0')).toBeNull();
  });

  it('asks nothing of a place until the guest is coming', () => {
    record();

    expect(page()).not.toContain('Is Adanna Nwosu coming?');
    expect(under()).toBe('');
    press('demo.guestPage.record.maybe');
    expect(page()).not.toContain('Is Adanna Nwosu coming?');
  });

  it('keeps a guest alone to the presses there were, with nothing of a companion', () => {
    record({ guest: named(ABIMBOLA) });
    press(COMING);
    press(PHONE);

    expect(page()).not.toContain('Invitation holder');
    expect(page()).not.toContain('Who’s coming with them');
    expect(under()).toBe('');
    press('save');
    expect(saved).toHaveBeenCalledExactlyOnceWith(
      { answer: 'coming', how: 'phone', companions: new Set(), holder: true },
      false,
    );
  });
});

describe('a place in Record a reply (sc-190519)', () => {
  it('starts without an answer where it was only held, and is counted as one', () => {
    record();
    press(COMING);

    expect(at(placeAt(0, 'coming'))?.dataset.checked).toBe('false');
    expect(at(placeAt(0, 'notComing'))?.dataset.checked).toBe('false');
    expect(plain(at('demo.guestPage.record.places')?.textContent)).toBe('1 place · Answer needed');
    expect(page()).toContain('Places change with Edit.');
    expect(page()).toContain('Held · Comes only if their host accepts.');
    expect(under()).toBe('1 coming · Dr Emeka Nwosu1 answer needed');
  });

  it('starts as a companion who has answered is, with nothing said of being held', () => {
    record({ guest: named(INES) });
    press(COMING);

    expect(at(placeAt(0, 'coming'))?.dataset.checked).toBe('true');
    expect(page()).not.toContain('Held');
    expect(under()).toBe('2 coming · Inês Duarte and Rui Duarte');
  });

  it('is asked whole wherever a choice is heard', () => {
    record();
    press(COMING);

    expect(at(placeAt(0, 'coming'))?.getAttribute('aria-label')).toBe(
      'Is Adanna Nwosu coming? Coming',
    );
    expect(at(placeAt(0, 'notComing'))?.getAttribute('aria-label')).toBe(
      'Is Adanna Nwosu coming? Not coming',
    );
  });

  it('is told from another with no name, in its words and aloud', () => {
    record({ guest: twoPlaces });
    press(COMING);
    const [first, second] = [0, 1].map((one) => at(`demo.guestPage.record.place.${one}`));

    expect(first?.textContent).not.toBe(second?.textContent);
    expect(at(placeAt(0, 'coming'))?.getAttribute('aria-label')).not.toBe(
      at(placeAt(1, 'coming'))?.getAttribute('aria-label'),
    );
  });

  it('is saved as it was answered, in a mix', () => {
    record({ guest: twoPlaces });
    press(COMING);
    press(PHONE);
    press(placeAt(0, 'notComing'));
    expect(plain(at('demo.guestPage.record.places')?.textContent)).toBe(
      '2 places · 0 coming · 1 answer needed',
    );
    press('save');
    expect(saved).not.toHaveBeenCalled();
    press(placeAt(1, 'coming'));
    press('save');

    expect(saved).toHaveBeenCalledExactlyOnceWith(
      {
        answer: 'coming',
        how: 'phone',
        companions: new Set([twoPlaces.companions[1]?.id]),
        holder: true,
      },
      false,
    );
  });
});

describe('what comes into sight in Record a reply (sc-190519)', () => {
  it('is the first place to answer as Coming is chosen, and focus stays on the reply', () => {
    record();
    press(COMING);

    expect(seen.brought).toEqual(['Is Adanna Nwosu coming?']);
    expect(seen.focused).toEqual([]);
  });

  it('is nothing where every place has its answer', () => {
    record({ guest: named(INES) });
    press(COMING);

    expect(seen.brought).toEqual([]);
  });

  it('is brought once, however often Coming is pressed', () => {
    record();
    press(COMING);
    press(COMING);

    expect(seen.brought).toHaveLength(1);
  });
});

describe('Record a reply, saved with a question unanswered', () => {
  it('says each error straight under its question, above the choices', () => {
    record();
    press('save');

    expect(around(REPLY)).toEqual(['Their reply', COMING]);
    expect(around(HOW)).toEqual(['How did they tell you?', PHONE]);
  });

  it('brings the first question with an error, and focuses its first choice', () => {
    record({ guest: named(ABIMBOLA) });
    press('save');
    press(COMING);
    press('save');

    expect(errors()).toEqual([HOW]);
    expect(seen.brought).toEqual(['Their reply', 'How did they tell you?']);
    expect(seen.focused).toEqual([COMING, PHONE]);
    expect(saved).not.toHaveBeenCalled();
  });

  it('marks every place without an answer, and focuses the first choice of the first', () => {
    record({ guest: twoPlaces });
    press(COMING);
    press(PHONE);
    press('save');

    expect(errors()).toEqual([
      'Choose whether they are coming.',
      'Choose whether they are coming.',
    ]);
    expect(seen.focused).toEqual([placeAt(0, 'coming')]);
    expect(saved).not.toHaveBeenCalled();
    press(placeAt(0, 'notComing'));
    expect(errors()).toHaveLength(1);
    press('save');
    expect(seen.focused).toEqual([placeAt(0, 'coming'), placeAt(1, 'coming')]);
  });

  it('is told of nothing by a state that begins with nothing pressed', () => {
    record({ starts: { answer: 'coming', how: 'phone', tried: true } });

    expect(errors()).toEqual(['Choose whether Adanna Nwosu is coming.']);
    expect(seen.focused).toEqual([placeAt(0, 'coming')]);
  });
});

describe('Record a reply, refused offline (sc-190519)', () => {
  it('is brought into sight, and gives way to a place left unanswered after it', () => {
    record();
    press('demo.guestPage.record.maybe');
    press(PHONE);
    press('save');
    record({ sending: true });
    record({ refused: true });
    expect(seen.brought).toEqual(['You are offline. Nothing was saved.']);

    press(COMING);
    expect(seen.brought.at(-1)).toBe('Is Adanna Nwosu coming?');
    expect(seen.focused).toEqual([]);
    press('save');
    expect(seen.brought).toHaveLength(3);
    expect(seen.focused).toEqual([placeAt(0, 'coming')]);
  });

  it('is brought into sight again each time it is refused', () => {
    record();
    press('demo.guestPage.record.maybe');
    press(PHONE);
    for (const times of [1, 2]) {
      press('save');
      record({ sending: true });
      record({ refused: true });
      expect(seen.brought).toHaveLength(times);
    }
  });
});

describe('Record a reply, saved as Coming with nobody in the household ticked', () => {
  const HOLDER = 'demo.guestPage.record.holder';

  beforeEach(() => {
    record({ guest: household });
    press(COMING);
    press(PHONE);
    for (const tick of host.querySelectorAll<HTMLElement>('[data-checked="true"]')) {
      if (/record\.(holder|companion)/u.test(tick.dataset.testid ?? '')) act(() => tick.click());
    }
    Object.assign(seen, { brought: [], focused: [] });
  });

  it('says the error straight under the question, brings it and focuses the first tick', () => {
    press('save');
    const [question] = around(errors()[0] ?? '');

    expect(errors()).toHaveLength(1);
    expect(seen.brought).toEqual([question]);
    expect(seen.focused).toEqual([HOLDER]);
    expect(saved).not.toHaveBeenCalled();
  });

  it('takes the error away once somebody is ticked', () => {
    press('save');
    press(HOLDER);

    expect(errors()).toEqual([]);
  });
});

describe('a reply of their own in Record a reply (sc-190519)', () => {
  const REPLACE = 'demo.guestPage.record.replaceYes';
  const KEEP = 'demo.guestPage.record.keep';

  it('is asked about before it is replaced', () => {
    record({ guest: named(INES) });
    press('demo.guestPage.record.notComing');
    press(PHONE);
    press('save');

    expect(saved).not.toHaveBeenCalled();
    expect(at(REPLACE)).not.toBeNull();
    press(REPLACE);
    expect(saved).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ answer: 'notComing', how: 'phone' }),
      true,
    );
  });

  it('is asked about when it came while the form was open, with what was chosen kept', () => {
    record();
    press(COMING);
    press(PHONE);
    press(placeAt(0, 'coming'));
    press('save');
    expect(saved).toHaveBeenCalledTimes(1);

    record({ guest: repliesNotComing(guest), theirs: true });
    expect(page()).toContain('Dr Emeka Nwosu');
    expect(at(placeAt(0, 'coming'))?.dataset.checked).toBe('true');
    expect(at('save')).toHaveProperty('disabled', true);
    press(REPLACE);
    expect(saved).toHaveBeenLastCalledWith(
      {
        answer: 'coming',
        how: 'phone',
        companions: new Set([guest.companions[0]?.id]),
        holder: true,
      },
      true,
    );
  });

  it('is not replaced while a place has no answer, though the reply changed under the question', () => {
    record({ guest: named(FOLASADE) });
    press('demo.guestPage.record.maybe');
    press(PHONE);
    press('save');
    press(COMING);
    press(REPLACE);

    expect(saved).not.toHaveBeenCalled();
    expect(errors()).toHaveLength(1);
    expect(seen.focused.at(-1)).toBe(placeAt(0, 'coming'));
    press(placeAt(0, 'notComing'));
    press(REPLACE);
    expect(saved).toHaveBeenCalledExactlyOnceWith(
      { answer: 'coming', how: 'phone', companions: new Set(), holder: true },
      true,
    );
  });

  it('is not replaced by a household with nobody ticked', () => {
    record({ guest: household, theirs: true });
    press(COMING);
    press(PHONE);
    for (const tick of host.querySelectorAll<HTMLElement>('[data-checked="true"]'))
      if (/record\.(holder|companion)/u.test(tick.dataset.testid ?? '')) act(() => tick.click());
    press(REPLACE);

    expect(saved).not.toHaveBeenCalled();
    expect(errors()).toHaveLength(1);
    expect(seen.focused.at(-1)).toBe('demo.guestPage.record.holder');
  });

  it('brings nothing back as the replacement is sent, though an error was shown before', () => {
    record({ guest: named(INES) });
    press('demo.guestPage.record.notComing');
    press('save');
    expect(seen.focused).toEqual([PHONE]);
    press(PHONE);
    press('save');
    Object.assign(seen, { brought: [], focused: [] });
    press(REPLACE);
    record({ guest: named(INES), sending: true });

    expect(saved).toHaveBeenCalledOnce();
    expect(seen.brought).toEqual([]);
    expect(seen.focused).toEqual([]);
  });

  it('is left as it is by Keep their reply', () => {
    record({ guest: repliesNotComing(guest), theirs: true });
    press(KEEP);

    expect(closed).toHaveBeenCalledOnce();
    expect(saved).not.toHaveBeenCalled();
  });
});

describe('what Record a reply says of their link (sc-190519)', () => {
  const CHANGE = 'can still change it from their link';
  const FOOT = 'It counts in the numbers straight away and goes in the activity log.';
  const REPLACES = 'Your answer takes the place of theirs, marked as recorded by you.';
  const ask = () => {
    press('demo.guestPage.record.notComing');
    press(PHONE);
    press('save');
  };

  it('is that they can still change it, until the event starts', () => {
    record({ guest: named(INES) });
    expect(page()).toContain(`${FOOT} Inês Duarte ${CHANGE}.`);
    ask();
    expect(page()).toContain(`${REPLACES} They ${CHANGE}.`);
  });

  it('is nothing once the event has started', () => {
    record({ guest: named(INES), started: true });
    expect(page()).toContain(FOOT);
    expect(page()).not.toContain('their link');
    ask();
    expect(page()).toContain(REPLACES);
    expect(page()).not.toContain('their link');
  });
});

describe('Agreed to WhatsApp, saved without how they agreed', () => {
  it('says the error above the choices, brings the question and focuses its first choice', () => {
    draw(<AgreeSheet {...sheet} onClose={() => {}} onSave={saved} />);
    press('save');

    const [error = ''] = errors();
    const [question, first] = around(error ?? '');

    expect(error).not.toBe('');
    expect(first).toMatch(/^demo\.guestPage\.agree\.how\./u);
    expect(seen.brought).toEqual([question]);
    expect(seen.focused).toEqual([first]);
    expect(saved).not.toHaveBeenCalled();
  });
});
