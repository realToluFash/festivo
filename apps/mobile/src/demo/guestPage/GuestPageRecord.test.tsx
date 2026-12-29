// @vitest-environment jsdom
import { type ReactElement, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Refusal } from '../requiredFields/RequiredParts.tsx';
import { AgreeSheet, RecordSheet } from './GuestPageRecord.tsx';
import { EMEKA, LISTED, SOPHIE, detailsOf } from './guestPageSample.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const seen = vi.hoisted(() => ({ brought: [] as string[], focused: [] as string[] }));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('./GuestPageSpeech.tsx', () => ({
  useSpeech: () => ({ t: (key: string) => key, locale: 'en-GB' }),
}));
vi.mock('../../components/AlertLine.tsx', () => ({
  AlertLine: ({ text }: { text: string }) => <p role="alert">{text}</p>,
}));
vi.mock('../../components/Amber.tsx', () => ({
  Amber: () => null,
  AmberChoices: () => null,
  AmberLine: () => null,
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/GuestRecordHeading.tsx', () => ({ GuestRecordHeading: () => null }));
vi.mock('../../components/RadioMark.tsx', () => ({ RadioMark: () => null }));
vi.mock('../../components/ReplyMark.tsx', () => ({ ReplyMark: () => null }));
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: HTMLElement | null) =>
    seen.focused.push(view?.dataset.testid ?? 'nothing'),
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
const REPLY = 'guestList.chooseReply';
const HOW = 'guestList.chooseHow';
const AGREED = 'guestList.whatsAppChooseHow';

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(seen, { brought: [], focused: [] });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const saved = vi.fn();
const sheet = { open: true, guest, sending: false, refused: false, opener: { current: null } };
const draw = (form: ReactElement) => act(() => root.render(form));
const press = (testID: string) =>
  act(() => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`)?.click());
const errors = () => [...host.querySelectorAll('[role="alert"]')].map((one) => one.textContent);
/** What stands straight above and straight below an error. */
const around = (words: string) => {
  const error = [...host.querySelectorAll('[role="alert"]')].find(
    (one) => one.textContent === words,
  );
  const next = error?.nextElementSibling;

  return [
    error?.previousElementSibling?.textContent,
    (next?.matches('[data-testid]') ? next : next?.querySelector('[data-testid]'))?.getAttribute(
      'data-testid',
    ),
  ];
};

describe('Record a reply, saved with a question unanswered', () => {
  beforeEach(() => draw(<RecordSheet {...sheet} onClose={() => {}} onSave={saved} />));

  it('says each error straight under its question, above the choices', () => {
    press('save');

    expect(around(REPLY)).toEqual(['guestList.theirReply', 'demo.guestPage.record.coming']);
    expect(around(HOW)).toEqual(['guestList.howTold', 'demo.guestPage.record.how.phone']);
  });

  it('brings the first question with an error, and focuses its first choice', () => {
    press('save');
    press('demo.guestPage.record.coming');
    press('save');

    expect(errors()).toEqual([HOW]);
    expect(seen.brought).toEqual(['guestList.theirReply', 'guestList.howTold']);
    expect(seen.focused).toEqual([
      'demo.guestPage.record.coming',
      'demo.guestPage.record.how.phone',
    ]);
    expect(saved).not.toHaveBeenCalled();
  });
});

describe('Record a reply, saved as Coming with nobody in the household ticked', () => {
  const WHO = 'guestList.householdTickWho';
  const HOLDER = 'demo.guestPage.record.holder';

  beforeEach(() => {
    draw(<RecordSheet {...sheet} guest={household} onClose={() => {}} onSave={saved} />);
    press('demo.guestPage.record.coming');
    press('demo.guestPage.record.how.phone');
    for (const tick of host.querySelectorAll<HTMLElement>('[data-checked="true"]')) {
      if (/record\.(holder|companion)/u.test(tick.dataset.testid ?? '')) act(() => tick.click());
    }
  });

  it('says the error straight under the question, brings it and focuses the first tick', () => {
    press('save');

    expect(errors()).toEqual([WHO]);
    expect(around(WHO)[0]).toBe('guestList.householdWhoComing');
    expect(seen.brought).toEqual(['guestList.householdWhoComing']);
    expect(seen.focused).toEqual([HOLDER]);
    expect(saved).not.toHaveBeenCalled();
  });

  it('takes the error away once somebody is ticked', () => {
    press('save');
    press(HOLDER);

    expect(errors()).toEqual([]);
  });
});

describe('Agreed to WhatsApp, saved without how they agreed', () => {
  it('says the error above the choices, brings the question and focuses its first choice', () => {
    draw(<AgreeSheet {...sheet} onClose={() => {}} onSave={saved} />);
    press('save');

    const [question, first] = around(AGREED);

    expect(question).toBe('guestList.whatsAppHow');
    expect(first).toMatch(/^demo\.guestPage\.agree\.how\./u);
    expect(seen.brought).toEqual([question]);
    expect(seen.focused).toEqual([first]);
    expect(saved).not.toHaveBeenCalled();
  });
});
