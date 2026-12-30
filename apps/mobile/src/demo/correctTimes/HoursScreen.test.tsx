// @vitest-environment jsdom
import {
  type ComponentProps,
  type ReactNode,
  type Ref,
  act,
  useEffect,
  useImperativeHandle,
} from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Picking } from '../../components/MomentPick.tsx';
import { shell } from '../addingGuests/drawnForTests.tsx';
import type { PillButton } from '../coverEditor/CoverEditorKit.tsx';
import type { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import type { Layout } from '../guestList/guestListRules.ts';
import { fieldDay } from '../replyBy/replyByLines.ts';
import { speechIn } from '../replyBy/replyByWords.ts';
import type { StageToast } from '../overviewStages/StageToast.tsx';
import type { Language } from '../writeToGuests/writeWords.ts';
import type { StateKey } from './hoursStates.ts';
import { HoursScreen } from './HoursScreen.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const seen = vi.hoisted(() => ({
  column: false,
  keys: 0,
  picks: '',
  opener: null as { current: unknown } | null,
  said: [] as string[],
  focus: [] as string[],
  shown: [] as string[],
}));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
  G: () => null,
  Path: () => null,
  Rect: () => null,
}));
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('expo-router', async () => (await drawn()).ROUTER);
vi.mock('../../components/Field.tsx', () => ({
  TextField: ({
    ref,
    value,
    submitting = false,
    editable = true,
    onChangeText,
    onSubmitEditing,
    accessibilityLabel,
    accessibilityHint,
    testID,
  }: {
    ref: Ref<HTMLInputElement>;
    value: string;
    submitting?: boolean;
    editable?: boolean;
    onChangeText: (typed: string) => void;
    onSubmitEditing: () => void;
    accessibilityLabel: string;
    accessibilityHint: string;
    testID: string;
  }) => (
    <input
      ref={ref}
      value={value}
      readOnly={submitting}
      disabled={!editable}
      onChange={(event) => onChangeText(event.target.value)}
      onKeyDown={({ key }) => key === 'Enter' && onSubmitEditing()}
      aria-label={accessibilityLabel}
      aria-description={accessibilityHint}
      data-testid={testID}
    />
  ),
}));
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => ({}) }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../../components/StatusMark.tsx', () => ({
  ShapeMark: ({ kind }: { kind: string }) => <i data-testid="mark">{kind}</i>,
}));
vi.mock('../../components/Title.tsx', async () => ({ Title: (await drawn()).Drawn }));
vi.mock('@react-native-community/datetimepicker', () => ({
  DateTimePickerAndroid: { dismiss: vi.fn() },
}));
vi.mock('../../components/MomentPick.tsx', () => ({
  pick: (picking: Picking, hold: (picking: Picking) => void) => hold(picking),
  PickerLayer: ({ picking, onClose }: { picking: Picking; onClose: () => void }) => {
    useEffect(
      () => () => {
        const back = seen.opener?.current as HTMLElement | null | undefined;
        if (back != null) seen.focus.push(back.dataset.testid ?? '');
      },
      [],
    );

    return (
      <button
        data-testid="done"
        title={picking.title}
        onClick={() => {
          picking.take({ ...picking.field, date: seen.picks });
          onClose();
        }}
      />
    );
  },
  rememberOpener: (ref: { current: unknown }) => {
    seen.opener = ref;
  },
}));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { useEffect, useRef } = await import('react');
  const say = (words: string) => {
    seen.said.push(words);

    return () => undefined;
  };

  return {
    readOut: say,
    sayThenMove: (words: string, move: () => void) => {
      say(words);
      move();

      return () => undefined;
    },
    useReadOut: (
      words: string | null,
      { quietAtMount = false }: { quietAtMount?: boolean } = {},
    ) => {
      const quiet = useRef(quietAtMount);
      useEffect(() => {
        if (words != null && !quiet.current) say(words);
        quiet.current = false;
      }, [words]);
    },
    useSendingWords: () => undefined,
  };
});
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/keyboardWatch.ts', () => ({
  putKeysAway: () => (document.activeElement as HTMLElement).blur(),
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: HTMLElement | null) =>
    seen.focus.push(view?.dataset.testid ?? view?.textContent ?? ''),
}));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../addingGuests/AddingGuestsColumn.tsx', () => ({
  useFormColumn: () => ({ column: seen.column, measure: null }),
}));
vi.mock('../addingGuests/AddingGuestsParts.tsx', async () => ({
  Card: (await drawn()).Drawn,
  QUIET: '',
}));
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => ({
  ...(await drawn()).AUTOMATIC,
  MoreFade: ({ shown }: { shown: boolean }) => <i data-testid="fade">{String(shown)}</i>,
}));
vi.mock('../Behind.tsx', async () => ({ Behind: (await import('../behindForTests.tsx')).Behind }));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => ({
  ...(await drawn()).KIT,
  PillButton: ({ label, says, ref, onPress, testID }: ComponentProps<typeof PillButton>) => (
    <button
      ref={ref as unknown as Ref<HTMLButtonElement>}
      aria-label={says}
      onClick={onPress}
      data-testid={testID}
    >
      {label}
    </button>
  ),
}));
vi.mock('../DemoScreen.tsx', () => ({ goBack: vi.fn() }));
vi.mock('../guestPage/GuestPageParts.tsx', async () => {
  const { Drawn } = (await drawn()) as unknown as { Drawn: (props: object) => ReactNode };

  return {
    NoticeCard: ({ look, title, line, fix, beside, testID }: ComponentProps<typeof NoticeCard>) => (
      <p data-testid={testID} data-look={look} data-beside={beside}>
        {[title, line].filter((part) => part != null).join(' ')}
        {fix != null && (
          <button
            data-testid={fix.testID}
            disabled={fix.off === true}
            onClick={() => fix.onPress(null)}
          >
            {fix.label}
          </button>
        )}
      </p>
    ),
    Pair: ({ label, value }: { label: string; value: string }) => (
      <Drawn>{`${label} ${value}`}</Drawn>
    ),
    Rule: () => null,
    said: (parts: readonly (string | null | undefined)[]) =>
      parts.filter((part) => part != null && part !== '').join(' · '),
  };
});
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: (covered: boolean) => ({ accessibilityElementsHidden: covered }),
  useArrival: () => ({ current: null }),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../overviewStages/StageToast.tsx', () => ({
  StageToast: ({ words, closeSays, onClose }: ComponentProps<typeof StageToast>) => (
    <p data-testid="toast">
      {words}
      <button aria-label={closeSays} data-testid="toast.close" onClick={onClose} />
    </p>
  ),
}));
vi.mock('../WholeLine.tsx', async () => {
  const { WHOLE_LINE } = await drawn();
  const { Wording } = WHOLE_LINE;

  return {
    ...WHOLE_LINE,
    Wording: ({
      accessible = false,
      heading = false,
      ...props
    }: ComponentProps<typeof Wording> & { accessible?: boolean; heading?: boolean }) =>
      accessible && heading ? (
        <h2>
          <Wording {...props} />
        </h2>
      ) : (
        <Wording {...props} />
      ),
  };
});
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  LayerBody: ({
    handle,
    startsAtEnd = false,
    onMore,
    children,
    testID,
  }: {
    handle?: Ref<unknown>;
    startsAtEnd?: boolean;
    onMore: (more: boolean) => void;
    children: ReactNode;
    testID: string;
  }) => {
    useEffect(() => onMore(true), [onMore]);
    useImperativeHandle(handle, () => ({
      show: (view: HTMLElement | null) =>
        seen.shown.push(view?.dataset.testid ?? view?.textContent ?? ''),
    }));

    return (
      <main data-testid={testID} data-at-end={startsAtEnd}>
        {children}
      </main>
    );
  },
  Over: ({
    head,
    children,
    covered,
    onClose,
    testID,
  }: {
    head: ReactNode;
    children: ReactNode;
    covered: boolean;
    onClose: () => void;
    testID: string;
  }) => (
    <section data-testid={testID} data-covered={covered}>
      <button data-testid={`${testID}.outside`} onClick={onClose} />
      {head}
      {children}
    </section>
  ),
  useKeysAtFoot: () => seen.keys,
  useWholeWindow: () => ({ width: 393, height: 852 }),
}));

const SHEET = 'demo.hours.sheet';
const CHIDI = 'demo.hours.chidi.2026-11-05';
const NGOZI = 'demo.hours.ngozi.2026-11-05';
const TARIQ = 'demo.hours.tariq.2026-11-05';

const shellWindow = shell.window;
let host: HTMLElement;
let root: Root;

const draw = (
  state: StateKey,
  { language = 'en', layout = 'phone' }: { language?: Language; layout?: Layout } = {},
) => {
  shell.layout = layout;
  act(() => root.render(<HoursScreen key={state} state={state} language={language} />));
};
const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const words = (id: string) => at(id)?.textContent?.replaceAll('\u00a0', ' ') ?? null;
const press = (...ids: string[]) =>
  ids.forEach((id) => {
    const view = at(id);
    if (view == null) throw new Error(`${id} is not on the page`);
    act(() => view.click());
  });
const inSheet = (id: string) => at(`${SHEET}.${id}`);
const field = (side: 'in' | 'out') => inSheet(`${side}.time`) as HTMLInputElement;
const type = (side: 'in' | 'out', time: string) =>
  act(() => {
    const box = field(side);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(box, time);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
const saveOff = () => inSheet('save')?.dataset.disabled === 'true';
const save = () => press(`${SHEET}.save`);
const wait = () => act(() => vi.advanceTimersByTime(2000));
/** Until the server has answered, and what follows has moved. */
const answer = () => {
  wait();
  wait();
};
const systemBack = () => act(() => void shell.systemBack.at(-1)?.());

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(seen, { column: false, keys: 0, opener: null, said: [], focus: [], shown: [] });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  Object.assign(shell, {
    layout: 'phone',
    stacked: false,
    systemBack: [],
    window: shellWindow,
  });
  vi.unstubAllGlobals();
});

describe('Hours (sc-190515, 33 to 44)', () => {
  it('names the event, adds up its hours and has a card a person', () => {
    draw('page');

    expect(words('demo.hours.page')).toContain('Adaeze & Tunde’s wedding · Hours');
    expect(words('demo.hours.summary')).toContain('11 h 43 min of 16 h 30 min scheduled');
    expect(words(NGOZI)).toContain('Not clocked out · Counted to 23:30, the scheduled end');
    expect(at(`${NGOZI}.correct`)?.ariaLabel).toBe('Correct times, Ngozi Eze');
    expect(at('demo.hours.back')?.ariaLabel).toBe('Back to Staff');
  });

  it('has a row a shift on an iPad, and the phone’s card there at the accessibility sizes', () => {
    draw('page', { layout: 'landscape' });
    const wide = words(CHIDI);
    shell.stacked = true;
    draw('page', { layout: 'portrait' });

    expect(wide).toBe(
      'Chidi OkekeWaiterScheduled18:00 to 23:00 · 5 hClockedIn 17:52 · Out 23:10Hours5 h 18 minCorrect times',
    );
    expect(words(CHIDI)).toContain('Scheduled 18:00 to 23:00 · 5 h');
  });

  it('fades at a phone’s foot alone, and opens on the correction just saved', () => {
    const seenAt = (layout: Layout) => {
      draw('saved', { layout });

      return [words('fade'), at('demo.hours.page')?.dataset.atEnd];
    };

    expect(seenAt('phone')).toEqual(['true', 'true']);
    expect(seenAt('landscape')).toEqual(['false', 'false']);
    draw('page');
    expect(at('demo.hours.page')?.dataset.atEnd).toBe('false');
  });

  it.each(['phone', 'landscape'] as const)('says who is off the roster since, on %s', (layout) => {
    draw('removed', { layout });

    expect(words(`${CHIDI}.removed`)).toBe('Removed from the roster');
    expect(at(`${NGOZI}.removed`)).toBeNull();
    expect(at(`${CHIDI}.correct`)).not.toBeNull();
  });

  it('leaves the hours out while shifts are on, and says when clocking in opened', () => {
    draw('on-shift');

    expect(words('demo.hours.summary')).toBe('As of 19:402 of 3 clocked in');
    expect(words(TARIQ)).toContain('Not clocked in yetClock-in opened at 15:30');
    expect(words(TARIQ)).not.toContain('0 h');
  });

  it('gives somebody who may only look the reason, and nothing to press', () => {
    draw('view-only');

    expect(words('demo.hours.readOnly')).toBe(
      'You can see the hours. Correcting a time needs permission to manage staff.',
    );
    expect(host.querySelectorAll('[data-testid$=".correct"]')).toHaveLength(0);
  });

  it('says what it is loading, that nobody is on a shift, or that it could not load', () => {
    draw('loading');
    const loading = at('demo.hours.loading')?.ariaLabel;
    draw('empty');

    expect(loading).toBe('Loading hours worked');
    expect(words('demo.hours.empty')).toBe(
      'Nobody is on a shift yetHours show here once people are assigned to shifts.',
    );
    expect(at('demo.hours.summary')).toBeNull();
    draw('not-loaded');
    press('demo.hours.tryAgain');
    expect(at('demo.hours.loading')).not.toBeNull();
    answer();
    expect(at('demo.hours.notLoaded')).not.toBeNull();
    press('demo.hours.tryAgain');
    answer();
    expect(at(CHIDI)).not.toBeNull();
  });
});

describe('Correct times (34 to 38)', () => {
  it('opens on the shift’s times with nothing to save, and closes at once', () => {
    draw('page');
    press(`${CHIDI}.correct`);

    expect([field('in').value, field('out').value, saveOff()]).toEqual(['17:52', '23:10', true]);
    expect(at(SHEET)?.textContent).toContain('Chidi OkekeWaiter · Thu 5 Nov, 18:00 to 23:00');
    press(`${SHEET}.back`);
    expect(at(SHEET)).toBeNull();
    answer();
    expect(seen.focus).toEqual([`${CHIDI}.correct`]);
  });

  it('says on each Time what was recorded, how to write it and what is wrong', () => {
    draw('refused');

    expect(field('in').ariaLabel).toBe('Clocked in, Time');
    expect(field('in').getAttribute('aria-description')).toBe('Recorded 17:05 · 24-hour, as 01:15');
    expect(field('out').getAttribute('aria-description')).toBe(
      'Enter the time they finished. · Not recorded, counted to 23:30 · 24-hour, as 01:15',
    );
  });

  it('saves, closes, and shows the new times and who corrected them', () => {
    draw('page');
    press(`${NGOZI}.correct`);
    type('out', '23:10');
    save();

    expect(at(SHEET)).not.toBeNull();
    answer();
    expect([at(SHEET), words('toast')]).toEqual([null, 'Ngozi Eze’s times saved.']);
    expect(words(NGOZI)).toContain('corrected from no clock-out by Folake Adeyemi, Friday 09:40');
    expect(words('demo.hours.summary')).toContain('11 h 23 min of 16 h 30 min scheduled');
  });

  it('sends one correction however often Save is pressed', () => {
    draw('page');
    press(`${TARIQ}.correct`);
    act(() => {
      inSheet('save')?.click();
      inSheet('save')?.click();
    });
    answer();

    expect(words(`${SHEET}.notice`)).toBe('Not saved. Your changes are still here. Try again.');
    save();
    save();
    answer();
    expect(words('toast')).toBe('Tariq Hassan’s times saved.');
    press(`${CHIDI}.correct`);
    expect(at('toast')).toBeNull();
  });

  it('keeps what is typed and the way out while a save is on its way', () => {
    draw('correct');
    save();
    for (const out of [systemBack, () => press(`${SHEET}.outside`)]) {
      out();
      expect([at(SHEET) == null, inSheet('discard')]).toEqual([false, null]);
    }

    expect([field('out').readOnly, inSheet('out.date')?.dataset.disabled]).toEqual([true, 'true']);
  });

  it('asks before a change is lost, and keeps it unless told to discard it', () => {
    draw('correct');
    for (const out of [() => press(`${SHEET}.back`), systemBack, () => press(`${SHEET}.outside`)]) {
      out();
      expect(words(`${SHEET}.discard`)).toContain('Discard your change?');
      systemBack();
      expect([inSheet('discard'), field('out').value]).toEqual([null, '23:10']);
    }
    press(`${SHEET}.back`, `${SHEET}.discard.confirm`);

    expect(at(SHEET)).toBeNull();
    expect(words(NGOZI)).toContain('No clock-out');
    expect(at('toast')).toBeNull();
  });
});

describe('a time that is not right (35 and its close-ups)', () => {
  const refuse = (typed: () => void) => {
    draw('page');
    press(`${CHIDI}.correct`);
    typed();
    save();
  };

  it('is shown at its Time, which takes the cursor, and goes once it is right', () => {
    refuse(() => type('out', ''));

    expect(words(`${SHEET}.out.time.error`)).toBe('Enter the time they finished.');
    expect(document.activeElement).toBe(field('out'));
    expect(seen.said).toEqual(['Enter the time they finished.']);
    type('out', '17:00');
    expect(words(`${SHEET}.out.time.error`)).toBe('The end must be after the start.');
    type('out', '23:20');
    expect(inSheet('out.time.error')).toBeNull();
    save();
    answer();
    expect(words(CHIDI)).toContain('In 17:52 · Out 23:20');
  });

  it('is not spoken of before Save is pressed', () => {
    draw('page');
    press(`${CHIDI}.correct`);
    type('in', '');

    expect([inSheet('in.time.error'), saveOff()]).toEqual([null, false]);
  });

  it('puts a start that is missing before the end', () => {
    refuse(() => {
      type('in', '');
      type('out', '');
    });

    expect(words(`${SHEET}.in.time.error`)).toBe('Enter the time they started.');
    expect(inSheet('out.time.error')).toBeNull();
    expect(document.activeElement).toBe(field('in'));
  });

  it('stands at the Date where a shift is longer than a day', () => {
    refuse(() => {
      seen.picks = '2026-11-07';
      press(`${SHEET}.out.date`, 'done');
    });

    expect(words(`${SHEET}.out.date.error`)).toBe(
      'A shift cannot be longer than 24 hours. Check the dates.',
    );
    expect(inSheet('out.time.error')).toBeNull();
    expect(inSheet('out.date')?.getAttribute('aria-description')).toBe(
      'A shift cannot be longer than 24 hours. Check the dates.',
    );
    expect([seen.focus.at(-1), seen.shown]).toEqual([`${SHEET}.out.date`, [`${SHEET}.out.date`]]);
  });
});

describe('a shift that is still on (40, 41, 50 to 52)', () => {
  it('asks for no clock-out, and correcting the start leaves them on shift', () => {
    draw('on-shift');
    press(`${NGOZI}.correct`);

    expect([field('out').value, saveOff()]).toEqual(['', true]);
    expect(at(SHEET)?.textContent).toContain('Not recorded');
    type('in', '17:00');
    save();
    answer();
    expect(words(NGOZI)).toContain('Clocked in · 17:00');
    expect(words('demo.hours.summary')).toContain('2 of 3 clocked in');
  });

  it('holds the correction where they clocked out meanwhile, until the time is read', () => {
    draw('on-shift');
    press(`${CHIDI}.correct`);
    type('in', '18:00');
    save();
    answer();

    expect(words(`${SHEET}.notice`)).toContain('A clock-out was recorded while you were editing.');
    expect(at(SHEET)?.textContent).toContain('Recorded. Time unavailable.');
    expect([field('in').value, field('out').value, field('out').disabled, saveOff()]).toEqual([
      '18:00',
      '',
      true,
      true,
    ]);
    expect(inSheet('out.date')?.dataset.disabled).toBe('true');
    expect(seen.shown).toHaveLength(1);
  });

  it('says so each time the latest does not load, and keeps the correction', () => {
    draw('latest-not-loaded');
    const failed = 'Could not load the latest version.';
    expect(words(`${SHEET}.notice`)).toContain(failed);
    draw('clocked-out');
    seen.said = [];
    press(`${SHEET}.notice.latest`, `${SHEET}.notice.latest`);
    expect((inSheet('notice.latest') as HTMLButtonElement).disabled).toBe(true);
    answer();

    expect(words(`${SHEET}.notice`)).toContain(failed);
    expect([seen.said, field('in').value, saveOff()]).toEqual([[failed], '18:00', true]);
  });

  it('fills the clock-out in once it is read, keeps the clock-in, and saves both', () => {
    draw('latest-not-loaded');
    wait();
    seen.focus = [];
    field('in').focus();
    press(`${SHEET}.notice.latest`);
    expect(document.activeElement).toBe(document.body);
    answer();

    expect([field('in').value, field('out').value, field('out').disabled]).toEqual([
      '18:00',
      '19:38',
      false,
    ]);
    expect([inSheet('notice'), saveOff()]).toEqual([null, false]);
    expect(seen.focus).toEqual(['Clocked out']);
    expect(words('demo.hours.summary')).toContain('1 of 3 clocked in');
    save();
    save();
    answer();
    expect(words(CHIDI)).toContain('In 18:00 · Out 19:38');
  });
});

describe('the latest times landing on what was opened while they loaded', () => {
  const showLatestThen = (then: () => void) => {
    draw('latest-not-loaded');
    wait();
    press(`${SHEET}.notice.latest`);
    then();
    seen.focus = [];
    answer();
    expect(field('out').value).toBe('19:38');
  };

  it('puts the keys away', () => {
    showLatestThen(() => field('in').focus());

    expect(document.activeElement).toBe(document.body);
    expect(seen.focus).toEqual(['Clocked out']);
  });

  it('closes the picker, whose button does not take the screen reader back', () => {
    showLatestThen(() => press(`${SHEET}.in.date`));

    expect(at('done')).toBeNull();
    expect(seen.focus).toEqual(['Clocked out']);
  });

  it('waits for a question to be answered, then goes to the clock-out and not the title', () => {
    showLatestThen(() => press(`${SHEET}.back`));

    expect(inSheet('discard')).not.toBeNull();
    expect(seen.focus).not.toContain('Clocked out');
    seen.focus = [];
    press(`${SHEET}.discard.keep`);
    wait();
    expect(seen.focus).toEqual(['Clocked out']);
    seen.focus = [];
    press(`${SHEET}.back`, `${SHEET}.discard.keep`);
    wait();
    expect(seen.focus).toEqual(['Correct times']);
  });
});

describe('a save that cannot be tried again (49 and its close-ups)', () => {
  it('says it cannot be confirmed, offers nothing, and asks before it is left', () => {
    draw('never-confirmed');
    press(`${NGOZI}.correct`);
    save();
    answer();

    expect(words(`${SHEET}.notice`)).toBe(
      'Could not confirm whether the correction was saved. Your changes are still here.',
    );
    expect([at(`${SHEET}.notice`)?.dataset.look, saveOff()]).toEqual(['topaz', true]);
    press(`${SHEET}.back`);
    expect(words(`${SHEET}.leave`)).toContain('Leave this correction?');
    press(`${SHEET}.leave.keep`);
    expect(at(SHEET)).not.toBeNull();
    press(`${SHEET}.back`, `${SHEET}.leave.confirm`);
    expect([at(SHEET), at('toast')]).toEqual([null, null]);
    expect(words(NGOZI)).toContain('No clock-out');
  });

  it('gives a manager’s own shift the server’s own sentence, with Save at rest', () => {
    draw('two-days');
    press('demo.hours.you.2026-11-05.correct');
    type('out', '23:45');
    save();
    answer();

    expect(words(`${SHEET}.notice`)).toBe(
      'Somebody else who manages staff for this event has to correct your times.',
    );
    expect(saveOff()).toBe(true);
    press(`${SHEET}.back`);
    expect(words(`${SHEET}.discard`)).toContain('Discard your change?');
  });

  it('puts each day over its shifts, and goes back to the shift that was corrected', () => {
    const friday = 'demo.hours.chidi.2026-11-06';
    draw('on-two-days');
    const page = host.textContent ?? '';
    const places = ['Thursday 5 November', 'Tariq Hassan', 'Friday 6 November'].map((part) =>
      page.indexOf(part),
    );

    expect(places).toEqual([...places].sort((one, other) => one - other));
    expect(places).not.toContain(-1);
    expect(at(`${friday}.correct`)?.ariaLabel).toContain('Friday 6 November, 12:00 to 17:00');

    press(`${friday}.correct`);
    expect(at(SHEET)?.textContent).toContain('Fri 6 Nov, 12:00 to 17:00');
    type('out', '17:12');
    save();
    answer();

    expect(words(friday)).toContain('5 h 17 min');
    expect(seen.focus.at(-1)).toBe(`${friday}.correct`);
  });

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'has a screen reader reach each day as a heading, on %s',
    (layout) => {
      draw('on-two-days', { layout });

      const heard = [...host.querySelectorAll('h2')].map((heading) => heading.textContent);
      expect(heard).toEqual(expect.arrayContaining(['Thursday 5 November', 'Friday 6 November']));
    },
  );

  it('has no day over its shifts where they all start on one', () => {
    draw('page');

    expect(host.textContent).not.toContain('Thursday 5 November');
  });

  it('tells one person’s two shifts apart', () => {
    draw('two-days');
    press('demo.hours.ngozi.2026-11-04.correct');

    expect(at(SHEET)?.textContent).toContain('Bar · Wed 4 Nov, 18:00 to Thu 5 Nov, 00:30');
    expect(inSheet('out.date')?.ariaLabel).toBe(
      `Clocked out, Date, ${fieldDay(speechIn('en'), '2026-11-05')}`,
    );
  });
});

describe('what the sheet makes room for', () => {
  it('ends over the keyboard beside its page, where the sheet itself stays as tall', () => {
    seen.keys = 400;
    draw('correct', { layout: 'landscape' });
    expect(inSheet('overKeys')?.dataset.under).toBe('400');
    draw('correct', { layout: 'portrait' });
    expect(inSheet('overKeys')?.dataset.under).toBe('0');
  });

  it('gives a narrow phone’s Date what its Time can spare', () => {
    const timeAcross = (width: number) => {
      shell.window = { ...shellWindow, width };
      draw('correct');

      return Number(field('in').parentElement?.dataset.wide);
    };

    expect(timeAcross(375)).toBeLessThan(timeAcross(393));
  });
});

describe('at the larger text sizes', () => {
  it('gives a role a line of its own under the name, where beside it it would shrink', () => {
    const basisOf = () =>
      [...(at('demo.hours.page')?.querySelectorAll<HTMLElement>('div') ?? [])].find(
        ({ textContent, dataset }) => textContent === 'Waiter' && dataset.basis != null,
      )?.dataset.basis;
    draw('page');
    expect(basisOf()).toBeUndefined();
    shell.stacked = true;
    draw('page');
    expect(basisOf()).toBe('100%');
  });

  it('has Save once, at the end of what scrolls, where its bar has no room for it', () => {
    seen.column = true;
    draw('correct');

    expect(host.querySelectorAll(`[data-testid="${SHEET}.save"]`)).toHaveLength(1);
    expect(at(`${SHEET}.body`)?.contains(inSheet('save'))).toBe(true);
  });
});

describe('in the other languages', () => {
  it('takes its words from the app, and its Close', () => {
    draw('saved', { language: 'fr' });

    expect(words('toast')).toBe('Heures enregistrées pour Ngozi Eze.');
    expect(at('toast.close')?.ariaLabel).toBe('Fermer');
    draw('clocked-out', { language: 'fr' });
    expect(at(SHEET)?.textContent).toContain('Départ pointé. Heure indisponible.');
  });
});
