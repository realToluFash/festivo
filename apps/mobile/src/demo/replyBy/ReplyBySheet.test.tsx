// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, type Ref, act, useImperativeHandle } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LinkOpens, linkOpening } from '../datePicker/linkOpens.ts';
import type { Picking } from '../datePicker/MomentPick.tsx';
import { heardInOrder, heardOf, shell } from '../addingGuests/drawnForTests.tsx';
import type { Layout } from '../guestList/guestListRules.ts';
import type { ReplyByEvent } from './replyByLines.ts';
import { type Opens, type Refused, ReplyBySheet, type Saving } from './ReplyBySheet.tsx';
import type { Language } from './replyByWords.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const seen = vi.hoisted(() => ({
  column: false,
  picks: '',
  opened: [] as { field: string; opensOn: string | undefined }[],
  said: [] as string[],
  sending: [] as string[],
  focus: [] as string[],
  shown: [] as string[],
  covered: false,
  keys: 0,
}));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('expo-router', async () => (await drawn()).ROUTER);
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../datePicker/MomentPick.tsx', () => ({
  pick: (picking: Picking, hold: (picking: Picking) => void) => {
    seen.opened.push({ field: picking.field.date, opensOn: picking.opensOn?.date });
    hold(picking);
  },
  PickerLayer: ({ picking, onClose }: { picking: Picking; onClose: () => void }) => (
    <button
      data-testid="done"
      onClick={() => {
        picking.take({ ...picking.field, date: seen.picks });
        onClose();
      }}
    />
  ),
  rememberOpener: () => undefined,
}));
vi.mock('../../components/ReadOut.tsx', async () => ({
  ...(await drawn()).READ_OUT,
  useSendingWords: (words: string | undefined) => {
    if (words != null) seen.sending.push(words);
  },
  sayThenMove: (words: string, move: () => void) => {
    seen.said.push(words);
    move();

    return () => undefined;
  },
}));
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/keyboardWatch.ts', () => ({}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: HTMLElement | null) =>
    seen.focus.push(view?.dataset.testid ?? view?.textContent ?? ''),
}));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../../components/Title.tsx', async () => (await drawn()).TITLE);
vi.mock('../addingGuests/AddingGuestsColumn.tsx', () => ({
  useFormColumn: () => ({ column: seen.column, measure: null }),
}));
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../Behind.tsx', async () => {
  const { Behind } = await import('../behindForTests.tsx');

  return {
    Behind: (props: ComponentProps<typeof Behind>) => {
      seen.covered = props.covered;

      return <Behind {...props} />;
    },
  };
});
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../layerHooks.ts', async () => ({
  hiddenBehind: (covered: boolean) => ({ accessibilityElementsHidden: covered }),
  useArrival: () => ({ current: null }),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../../components/Measured.tsx', () => ({
  Measured: ({ children }: { children: ReactNode }) => <aside data-unheard>{children}</aside>,
}));
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  LayerBody: ({ handle, children }: { handle?: Ref<unknown>; children: ReactNode }) => {
    useImperativeHandle(handle, () => ({
      show: (view: HTMLElement | null) => seen.shown.push(view?.innerHTML ?? ''),
    }));

    return <main>{children}</main>;
  },
  useKeysAtFoot: () => seen.keys,
  useWholeWindow: () => ({ width: 393, height: 852 }),
}));

const NAMED = 'Adaeze & Tunde’s wedding · Thu 5 Nov';
const EVENT: ReplyByEvent = {
  named: NAMED,
  startsAt: '2026-11-05T18:00:00Z',
  zone: 'Europe/London',
  saved: null,
  noReply: { guests: 21, companions: 0 },
  now: '2026-10-24T08:41:00Z',
};
const KEPT = { ...EVENT, saved: '2026-11-04' };
const TOO_LATE = 'Choose a date before the event starts.';

let host: HTMLElement;
let root: Root;
const saved = vi.fn();
const closed = vi.fn();

const draw = ({
  event = EVENT,
  language = 'en',
  saving = 'none',
  opens,
  refused = null,
  layout = 'phone',
}: {
  event?: ReplyByEvent;
  language?: Language;
  saving?: Saving;
  opens?: Opens;
  refused?: Refused | null;
  layout?: Layout;
} = {}) => {
  shell.layout = layout;
  act(() =>
    root.render(
      <ReplyBySheet
        {...{ event, language, saving, opens, refused }}
        onSave={saved}
        onClose={closed}
      />,
    ),
  );
};
const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="demo.replyBy.${id}"]`);
const words = (id: string) => heardOf(at(id));
const off = (id: string) => at(id)?.dataset.disabled === 'true';
const press = (...ids: string[]) =>
  ids.forEach((id) => {
    const view = at(id);
    if (view == null) throw new Error(`${id} is not on the page`);
    act(() => view.click());
  });
const choose = (day: string) => {
  seen.picks = day;
  press('date');
  act(() => host.querySelector<HTMLElement>('[data-testid="done"]')?.click());
};
const systemBack = () => act(() => void shell.systemBack.at(-1)?.());

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  saved.mockReset();
  closed.mockReset();
  Object.assign(seen, {
    column: false,
    opened: [],
    said: [],
    sending: [],
    focus: [],
    shown: [],
    keys: 0,
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  Object.assign(shell, { layout: 'phone', stacked: false, systemBack: [] });
  vi.unstubAllGlobals();
});

describe('Reply by with no date yet (sc-190521)', () => {
  it('shows an empty field, what a date does, and nothing to save', () => {
    draw();

    expect([words('date'), at('date')?.ariaLabel]).toEqual(['Date', 'Reply by, Not chosen']);
    expect(words('hint')).toBe(
      'Replies close at the end of this day, 23:59 London time. Leave it empty and replies stay open until the event starts.',
    );
    expect([at('remove'), at('preview'), off('save')]).toEqual([null, null, true]);
  });

  it('opens the picker on today where the event is, whatever the phone says, the field still empty', () => {
    draw();
    choose('2026-11-04');
    draw({ event: { ...EVENT, zone: 'Pacific/Auckland', now: '2026-10-24T12:30:00Z' } });
    press('remove', 'date');

    expect(seen.opened).toEqual([
      { field: '', opensOn: '2026-10-24' },
      { field: '', opensOn: '2026-10-25' },
    ]);
  });

  it('opens the picker by itself, and once, from a link that opens on it', () => {
    act(() =>
      root.render(
        <LinkOpens.Provider value={linkOpening({})}>
          <ReplyBySheet event={EVENT} language="en" saving="none" onSave={saved} onClose={closed} />
        </LinkOpens.Provider>,
      ),
    );
    expect(seen.opened).toEqual([{ field: '', opensOn: '2026-10-24' }]);
    expect(seen.covered).toBe(true);
  });

  it('shows the chosen day and what guests will read, and saves it once', () => {
    draw();
    choose('2026-11-04');

    expect(words('date')).toBe('Wed, 4 Nov 2026');
    expect(words('preview')).toBe(
      'On the guests’ page“Please answer by Wednesday 4 November. You can change your answer any time before then.”',
    );
    press('save', 'save');
    expect(saved.mock.calls).toEqual([['2026-11-04']]);
  });

  it('says that the save is on its way, and takes no other press until it is back', () => {
    draw({ opens: { day: '2026-11-04' } });
    press('save');
    draw({ saving: 'onItsWay' });

    expect([words('save'), off('save'), off('back'), off('date'), off('remove')]).toEqual([
      'Saving…',
      true,
      true,
      true,
      true,
    ]);
    systemBack();
    expect([closed.mock.calls, saved.mock.calls.length, at('discard')]).toEqual([[], 1, null]);
  });

  it('keeps the sheet and the day when the save fails, brings the notice in sight, and sends again', () => {
    draw({ opens: { day: '2026-11-04' } });
    press('save');
    draw({ saving: 'onItsWay' });
    draw({ saving: 'failed' });
    act(() => vi.advanceTimersByTime(100));

    expect(words('failed')).toBe('Not saved. Your changes are still here. Try again.');
    expect(seen.shown).toEqual([expect.stringContaining('demo.replyBy.failed')]);
    expect([words('date'), off('save')]).toEqual(['Wed, 4 Nov 2026', false]);
    press('save');
    expect(saved.mock.calls).toEqual([['2026-11-04'], ['2026-11-04']]);
    expect(closed).not.toHaveBeenCalled();
  });
});

describe('a keyboard while something is over the sheet', () => {
  it('is kept out of the sheet by its picker and by its question, and let back in after', () => {
    draw();
    const covered = [seen.covered];
    const see = () => covered.push(seen.covered);
    seen.picks = '2026-11-04';
    press('date');
    see();
    act(() => host.querySelector<HTMLElement>('[data-testid="done"]')?.click());
    see();
    systemBack();
    see();
    press('discard.keep');
    see();

    expect(covered).toEqual([false, true, false, true, false]);
  });
});

describe('a save the event itself refused (sc-190515)', () => {
  const REFUSED: Refused = {
    notice: 'Why',
    locks: false,
    waits: false,
    onLeave: () => undefined,
    question: null,
  };
  const refuse = (refused: Partial<Refused> = {}) =>
    draw({ opens: { day: '2026-11-04' }, refused: { ...REFUSED, ...refused } });

  it('says why in sight, keeps the day, and rests Save', () => {
    refuse();
    act(() => vi.advanceTimersByTime(100));

    expect(seen.shown).toEqual(['Why']);
    expect([words('date'), off('date'), off('save')]).toEqual(['Wed, 4 Nov 2026', false, true]);
  });

  it.each(['locks', 'waits'] as const)(
    'opens nothing where it %s, and can still be left',
    (key) => {
      refuse({ [key]: true });
      expect([off('date'), off('remove')]).toEqual([true, true]);
      press('back');

      expect(at('discard')).not.toBeNull();
    },
  );

  it('asks its owner’s question over the sheet, and answers Back with what changes nothing', () => {
    const onKeep = vi.fn();
    const ways = { keep: 'Keep', confirm: 'Show', onKeep, onConfirm: vi.fn() };
    refuse({ question: { title: 'Show the latest?', line: '', ...ways } });
    expect(seen.covered).toBe(true);
    systemBack();
    expect(onKeep).toHaveBeenCalledTimes(1);
    press('latest.confirm');

    expect(ways.onConfirm).toHaveBeenCalledTimes(1);
    expect([at('discard'), closed.mock.calls]).toEqual([null, []]);
  });
});

describe('a day that is refused', () => {
  it.each(['2026-11-05', '2026-11-06'])('says so at the field, and sends nothing: %s', (day) => {
    draw();
    choose(day);
    expect([words('error'), words('hint') != null, at('preview')]).toEqual([null, true, null]);
    press('save');

    expect([words('error'), at('hint')]).toEqual([TOO_LATE, null]);
    expect([seen.said, seen.focus]).toEqual([[TOO_LATE], ['demo.replyBy.date']]);
    expect([saved.mock.calls, at('close')]).toEqual([[], null]);
  });

  it('counts the event’s first day where the event is', () => {
    const event = { ...EVENT, zone: 'Pacific/Auckland' };
    draw({ event, opens: { day: '2026-11-05' } });
    press('save');
    expect([words('error'), saved.mock.calls]).toEqual([null, [['2026-11-05']]]);
    choose('2026-11-06');
    press('save');

    expect([words('error'), saved.mock.calls.length]).toEqual([TOO_LATE, 1]);
  });

  it('stops saying so once another day is chosen', () => {
    draw({ opens: { day: '2026-11-05', shows: 'refused' } });
    expect(words('error')).toBe(TOO_LATE);
    choose('2026-11-06');
    expect(at('error')).toBeNull();
    choose('2026-11-03');
    press('save');

    expect(saved.mock.calls).toEqual([['2026-11-03']]);
  });
});

describe('a day that closes replies', () => {
  it('asks before a day gone by closes them now, and keeps the sheet as it was', () => {
    draw();
    choose('2026-10-23');
    expect(at('preview')).toBeNull();
    press('save');
    expect(words('close')).toBe(
      'Close replies now?21 haven’t replied. Replies close as soon as you confirm.If you can manage guests, choose Let them change their reply in a guest’s details to reopen replies for them, even if they have never replied.Keep editingClose replies now',
    );
    expect(host.querySelector<HTMLElement>('[data-testid="demo.replyBy"]')?.dataset.unheard).toBe(
      'true',
    );
    press('close.keep');

    expect([at('close'), words('date'), saved.mock.calls]).toEqual([null, 'Fri, 23 Oct 2026', []]);
    press('save', 'close.confirm');
    expect([at('close'), saved.mock.calls]).toEqual([null, [['2026-10-23']]]);
  });

  it('asks before an earlier day than the saved one, and names the one that is kept', () => {
    draw({ event: KEPT });
    expect(off('save')).toBe(true);
    choose('2026-11-01');
    press('save');

    expect(words('close')).toMatch(
      /^Close replies sooner\?21 haven’t replied\. Replies close on Sunday 1 November at 23:59 \(London\)\./u,
    );
    expect([words('close.keep'), words('close.confirm')]).toEqual([
      'Keep Wednesday 4 November',
      'Close replies sooner',
    ]);
    press('close.confirm');
    expect(saved.mock.calls).toEqual([['2026-11-01']]);
  });

  it.each([
    ['a later day', { ...KEPT, saved: '2026-11-01' }, '2026-11-03'],
    ['today', EVENT, '2026-10-24'],
    ['nobody still to reply', { ...KEPT, noReply: { guests: 0, companions: 0 } }, '2026-10-23'],
  ])('asks nothing for %s', (_what, event, day) => {
    draw({ event });
    choose(day);
    press('save');

    expect([at('close'), saved.mock.calls]).toEqual([null, [[day]]]);
  });

  it('takes a saved date away without asking, the screen reader back on the field', () => {
    draw({ event: KEPT });
    press('remove');
    expect([words('date'), at('remove'), at('preview'), seen.focus]).toEqual([
      'Date',
      null,
      null,
      ['demo.replyBy.date'],
    ]);
    press('save');

    expect(saved.mock.calls).toEqual([[null]]);
  });
});

describe('leaving it', () => {
  const ways = [
    ['Cancel', () => press('back')],
    ['Back', systemBack],
    ['The dimmed page', () => press('outside')],
  ] as const;

  it.each(ways)('%s closes it with nothing changed', (_way, leave) => {
    draw({ event: KEPT, layout: 'landscape' });
    leave();

    expect([closed.mock.calls.length, saved.mock.calls]).toEqual([1, []]);
  });

  it.each(ways)('%s asks first once the day is another one', (_way, leave) => {
    draw({ layout: 'portrait' });
    choose('2026-11-04');
    leave();
    expect(words('discard')).toBe(
      'Discard your change?What you changed here is not saved.Keep editingDiscard',
    );
    press('discard.keep');
    expect([at('discard'), words('date')]).toEqual([null, 'Wed, 4 Nov 2026']);
    leave();
    systemBack();
    expect([at('discard'), closed.mock.calls]).toEqual([null, []]);
    leave();
    press('discard.confirm');

    expect([closed.mock.calls.length, saved.mock.calls]).toEqual([1, []]);
  });

  it('answers a question about closing with Back as Keep does', () => {
    draw({ opens: { day: '2026-10-23', shows: 'close' } });
    systemBack();

    expect([at('close'), closed.mock.calls, saved.mock.calls]).toEqual([null, [], []]);
  });
});

describe('the room it has', () => {
  const box = () =>
    host.querySelector<HTMLElement>('[data-testid="demo.replyBy"] main')?.parentElement;

  it('ends over the keys on a phone, and stands over them on an iPad', () => {
    draw();
    expect(at('outside')).toBeNull();
    seen.keys = 336;
    draw();
    expect(box()?.dataset.lift).toBe('336');
    draw({ layout: 'landscape' });

    expect(box()?.dataset.most).toBe(String(852 - 336 - 2 * 24));
    expect(box()?.parentElement?.dataset.lift).toBe('336');
  });
});

describe('what heads it', () => {
  it.each(['phone', 'portrait'] as const)('names the event over its title, %s', (layout) => {
    draw({ layout });

    expect(host.textContent).toContain(NAMED);
    expect(heardInOrder(host)).toEqual(['Cancel', 'Reply by', NAMED, 'Save']);
  });

  it.each([false, true])(
    'shows the event in the menu alone on an iPad on its side, and says it once with the title (AM-03)',
    (column) => {
      seen.column = column;
      draw({ layout: 'landscape' });

      expect(host.textContent).not.toContain(NAMED);
      expect(host.querySelectorAll(`[aria-label="Reply by, ${NAMED}"]`)).toHaveLength(1);
      expect(host.querySelectorAll(`[aria-label*="${NAMED}"]`)).toHaveLength(1);
    },
  );

  it.each(['phone', 'portrait'] as const)('says the title alone under the event, %s', (layout) => {
    draw({ layout });

    expect(host.querySelector('[aria-label="Reply by"]')).not.toBeNull();
    expect(host.querySelector(`[aria-label*="${NAMED}"]`)).toBeNull();
  });

  it('keeps the day, the question and the field through a turn', () => {
    draw({ layout: 'portrait' });
    choose('2026-10-23');
    press('save');
    const field = at('date');
    const asked = at('close');
    draw({ layout: 'landscape' });

    expect([at('date'), at('close')]).toEqual([field, asked]);
    expect(words('date')).toBe('Fri, 23 Oct 2026');
  });

  it('leads the page with its title and ends it with Save where the bar would fill the screen', () => {
    seen.column = true;
    shell.stacked = true;
    draw({ opens: { day: '2026-11-04' } });

    const room = () => at('save')?.querySelector('aside')?.textContent;
    expect(room()).toBe('SaveSaving…');
    const page = heardOf(host.querySelector('main'));
    expect(page).toMatch(/^Adaeze.*Reply by.*Save$/u);
    expect(heardOf(host)?.replace(page ?? '', '')).toBe('Cancel');
    press('save');
    draw({ saving: 'onItsWay' });
    expect(room()).toBe('SaveSaving…');
    expect([words('save'), off('save'), seen.sending]).toEqual(['Saving…', true, ['Saving…']]);
  });

  it('has room in the bar’s Save for the saving word before it is pressed', () => {
    draw({ opens: { day: '2026-11-04' } });
    const room = () => at('save')?.querySelector('[data-unheard="true"]')?.textContent;

    expect([room(), words('save')]).toEqual(['SaveSaving…', 'Save']);
    press('save');
    draw({ saving: 'onItsWay' });
    expect([room(), words('save')]).toEqual(['SaveSaving…', 'Saving…']);
  });

  it.each([
    ['es', 'Plazo de respuesta', 'mié, 4 nov 2026', 'Guardar'],
    ['fr', 'Date limite de réponse', 'mer. 4 nov. 2026', 'Enregistrer'],
    ['pt', 'Prazo de resposta', 'quarta, 4/11/2026', 'Guardar'],
  ] as const)('speaks %s', (language, title, day, save) => {
    draw({ language, opens: { day: '2026-11-04' } });

    expect(host.textContent).toContain(title);
    expect([words('date'), words('save')]).toEqual([day, save]);
  });
});
