import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

const listeners = vi.hoisted(() => new Set<(event: { timeStamp: number }) => boolean>());
vi.mock('react-native', () => ({
  BackHandler: {
    addEventListener: (_: string, listener: (event: { timeStamp: number }) => boolean) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
  },
  // As React Native's own BackHandler hears it: the newest listener first, until one takes it.
  DeviceEventEmitter: {
    emit: (_: string, event: { timeStamp: number }) =>
      [...listeners].reverse().some((back) => back(event)),
  },
}));

// Just enough of React for one hook: state and refs keep their slot, and an effect runs after a render that changed its deps.
const hook = vi.hoisted(() => ({
  slots: [] as unknown[],
  at: 0,
  due: [] as (() => void)[],
}));
vi.mock('react', () => {
  const slot = <T>(first: () => T): T => (hook.slots[hook.at++] ??= first()) as T;
  return {
    useRef: (value: unknown) => slot(() => ({ current: value })),
    useState: (value: unknown) => {
      const state = slot(() => ({ value }));
      return [
        state.value,
        (next: unknown) => (state.value = typeof next === 'function' ? next(state.value) : next),
      ];
    },
    useEffect: (effect: () => unknown, deps?: unknown[]) => {
      const last = slot(() => ({ deps: undefined as unknown[] | undefined, ran: false }));
      if (last.ran && deps != null && deps.every((dep, i) => Object.is(dep, last.deps?.[i])))
        return;
      Object.assign(last, { deps, ran: true });
      hook.due.push(effect);
    },
  };
});

const {
  NEXT_BACK_MS,
  backBeneath,
  holdBack,
  pickerTookBack,
  useEarlyBack: hooked,
} = await import('./earlyBack.ts');
const { usePickerBack: pickerBackHook } = await import('./usePickerBack.ts');
vi.useFakeTimers();
// On Android `performance.now()` and a Back's stamp read one clock.
vi.spyOn(performance, 'now').mockImplementation(() => Date.now());

// Android's stamp for a Back handed over as it is pressed; a late one passes an earlier stamp.
const press = (at = Date.now()) => [...listeners].map((back) => back({ timeStamp: at }));
const windowTookBack = (at = Date.now()) => pickerTookBack(at);

describe('an early Back goes to the opening picker, not what is beneath (sc-44486)', () => {
  it('takes Back from a window under it and from the screen, and drops a second delivery', () => {
    expect(windowTookBack()).toBe(false);

    const close = vi.fn();
    const { release } = holdBack(close);

    expect(windowTookBack()).toBe(true);
    expect(press()).toEqual([true]);
    expect(close).toHaveBeenCalledTimes(2);

    release();

    // The same Back's second delivery: taken, with nothing left to close.
    expect(windowTookBack()).toBe(true);
    expect(press()).toEqual([true]);
    expect(close).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(NEXT_BACK_MS);

    expect(windowTookBack()).toBe(false);
    expect(listeners.size).toBe(0);
  });

  it('passes on a Back pressed in time to act, however late the early one was handed over', () => {
    const pressedAt = Date.now();
    vi.advanceTimersByTime(NEXT_BACK_MS);
    const { release } = holdBack(vi.fn());
    press(pressedAt);
    release();

    expect(press(pressedAt + NEXT_BACK_MS)).toEqual([false]);
    expect(listeners.size).toBe(0);
    vi.runAllTimers();
  });

  it('passes on a Back pressed in time to act, handed over before the release', () => {
    const close = vi.fn();
    const { release } = holdBack(close);
    const pressedAt = Date.now();
    press(pressedAt);

    expect(press(pressedAt + NEXT_BACK_MS)).toEqual([false]);
    expect(close).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
    release();
    vi.runAllTimers();
    expect(windowTookBack()).toBe(false);
  });

  it('passes a second Back handed over before the release of the picker the first one closed (qa2 #126354)', () => {
    const close = vi.fn();
    const { opened, release } = holdBack(close);
    opened();
    const pressedAt = Date.now();

    expect(press(pressedAt)).toEqual([true]);
    expect(press(pressedAt + NEXT_BACK_MS - 1)).toEqual([true]);
    expect(press(pressedAt + NEXT_BACK_MS)).toEqual([false]);
    expect(close).toHaveBeenCalledTimes(2);
    expect(listeners.size).toBe(0);
    release();
    expect(windowTookBack()).toBe(false);
  });

  it('drops a second delivery, however late it is handed over', () => {
    const { release } = holdBack(vi.fn());
    const pressedAt = Date.now();
    press(pressedAt);
    release();
    vi.advanceTimersByTime(NEXT_BACK_MS - 1);

    expect(windowTookBack(pressedAt + 300)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(listeners.size).toBe(0);
  });

  it('drops nothing after a close with no Back, however soon', () => {
    holdBack(vi.fn()).release();

    expect(windowTookBack()).toBe(false);
    expect(listeners.size).toBe(0);
  });

  it('drops nothing after a Back on a picker that had finished opening', () => {
    const hold = holdBack(vi.fn());
    hold.opened();
    press();
    hold.release();

    expect(windowTookBack()).toBe(false);
    expect(listeners.size).toBe(0);
  });

  it('still drops when the picker finishes opening after an early Back', () => {
    const hold = holdBack(vi.fn());
    press();
    hold.opened();
    hold.release();

    expect(windowTookBack()).toBe(true);
    vi.advanceTimersByTime(NEXT_BACK_MS);
    expect(listeners.size).toBe(0);
  });

  it('passes on the next Back when the early one is handed over after the opening', () => {
    const close = vi.fn();
    const hold = holdBack(close);
    const pressedAt = Date.now();
    vi.advanceTimersByTime(NEXT_BACK_MS);
    hold.opened();

    expect(press(pressedAt)).toEqual([true]);
    expect(press(pressedAt + NEXT_BACK_MS)).toEqual([false]);
    expect(close).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
    hold.release();
    vi.runAllTimers();
  });

  it('keeps a newer hold when an older one is released', () => {
    const old = holdBack(vi.fn());
    windowTookBack();
    const newer = holdBack(vi.fn());
    old.release();
    vi.advanceTimersByTime(NEXT_BACK_MS);

    expect(windowTookBack()).toBe(true);
    newer.release();
    vi.advanceTimersByTime(NEXT_BACK_MS);
    expect(windowTookBack()).toBe(false);
  });
});

describe('the hold a picker takes at its tap (sc-44486)', () => {
  let open = false;
  let opened = false;
  const render = () => {
    hook.at = 0;
    const takeBack = hooked(open, opened, () => (open = false));
    hook.due.splice(0).forEach((effect) => effect());
    return takeBack;
  };
  it('is released after a Back that shuts the picker before its opening renders', () => {
    render()();
    open = true;
    expect(press()).toEqual([true]);
    render();
    vi.advanceTimersByTime(NEXT_BACK_MS);

    expect(listeners.size).toBe(0);
    expect(windowTookBack()).toBe(false);
  });

  it('ends at once on a Back after the picker says it has opened', () => {
    render()();
    open = true;
    render();
    opened = true;
    render();
    press();
    opened = false;
    render();

    expect(listeners.size).toBe(0);
  });

  it('closes the menu on a Back pressed before it is in place, and the screen hears only the Back after (sc-104924)', () => {
    const screen = vi.fn(() => true);
    listeners.add(screen);
    const back = (at = Date.now()) =>
      [...listeners].reverse().some((heard) => heard({ timeStamp: at }));

    render()();
    open = true;
    render();
    vi.advanceTimersByTime(100);
    const early = Date.now();

    expect(back(early)).toBe(true);
    expect(open).toBe(false);
    render();
    vi.advanceTimersByTime(300);
    // The same Back handed to the window beneath as the menu goes.
    expect(windowTookBack(early)).toBe(true);
    expect(screen).not.toHaveBeenCalled();

    vi.advanceTimersByTime(700);
    expect(back()).toBe(true);
    expect(screen).toHaveBeenCalledOnce();
    listeners.delete(screen);
  });

  const source = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8');

  it('is told when the list menu has risen into place', () => {
    expect(source('ListPicker.tsx')).toMatch(
      /motion\.start\(\(\{ finished \}\) => \{\s*if \(finished && shown\) setInPlace\(true\);/,
    );
  });

  it('passes a Back its window is given once the menu has closed to the screen (sc-104924)', () => {
    expect(source('ListPicker.tsx')).toMatch(
      /if \(pickerTookBack\(timeStamp\)\) return;\s*if \(open\) close\(\);\s*else if \(Platform\.OS === 'android'\) backBeneath\(timeStamp\);/,
    );
  });

  it('has its window pass every Back to the screen natively, as JS may have let go of it before reading it (qa2 #126354)', () => {
    expect(source('ListPicker.tsx')).toContain(
      '<EscapeAsBack backBeneath leaving={!open && !readerOn} />',
    );
    expect(
      source(
        '../../modules/escape-as-back/android/src/main/java/expo/modules/escapeasback/EscapeAsBackModule.kt',
      ),
    ).toContain('if (!passes() || !back) return inner.dispatchKeyEvent(event)');
  });

  it('has its leaving window give up focus, so no Back is handed to it as it is torn down (qa2 #126023)', () => {
    const module = source(
      '../../modules/escape-as-back/android/src/main/java/expo/modules/escapeasback/EscapeAsBackModule.kt',
    );
    expect(module).toContain(
      'if (leaving) window.addFlags(passThrough) else window.clearFlags(passThrough)',
    );
    expect(module).toMatch(/passing\.isEnabled = passes\(\)\s*passThrough\(\)/);
  });

  it('gets the Back a window under the picker is given', () => {
    expect(source('SummaryOverlays.tsx')).toMatch(
      /onRequestClose=\{\(\{ timeStamp \}\) => \{\s*if \(!pickerTookBack\(timeStamp\)\) onBack\(\);/,
    );
  });
});

describe("Android's Back with the keys up puts them away first (sc-188405)", () => {
  const module = () =>
    readFileSync(
      join(
        import.meta.dirname,
        '../../modules/escape-as-back/android/src/main/java/expo/modules/escapeasback/EscapeAsBackModule.kt',
      ),
      'utf8',
    );

  it('hides the keys on the Back key before any layer hears it, and leaves Escape alone', () => {
    expect(module()).toMatch(
      /if \(back && pressed\) keysBack = !keysHidden && keysUp\(\)\s*if \(pressed\) keysAsked = false\s*if \(back && pressed\) keysToScreen = [^\n]*\n\s*if \(back && pressed && keysBack[^\n]*\n\s*if \(back && keysBack\) \{/,
    );
    expect(module().match(/.*keysBack = .*keysUp\(\)/g)).toEqual([
      '      if (back && pressed) keysBack = !keysHidden && keysUp()',
    ]);
    expect(module()).toMatch(/val back = event\.keyCode == KeyEvent\.KEYCODE_BACK\n/);
  });

  it('passes on a Back whose key-down the window took before it gave up focus to leave (qa2 #192598)', () => {
    expect(module()).toContain(
      'if (back && pressed) passingBack = passes() && (keysHidden || !keysUp())',
    );
    expect(module()).toMatch(
      /if \(back && event\.isCanceled && passingBack && leaving\) passBack\(\)[\s\S]*if \(event\.isCanceled && \(back \|\| event\.keyCode == KeyEvent\.KEYCODE_ESCAPE\)\) return true/,
    );
  });

  it('lets a leaving window pass its Back beneath while its insets still show the keys', () => {
    expect(module()).toMatch(
      /private fun keysUp\(\): Boolean \{\s*(\/\/.*\s*)?if \(leaving \|\| keysAsked\) return false/,
    );
    expect(module()).toMatch(
      /keysAway\.isEnabled = keysUp\(\)\s*passing\.isEnabled = passes\(\)\s*passThrough\(\)/,
    );
  });

  it('gives a page of its own window the Back that a tap leaving the page spent on the keys (qa2 #193740)', () => {
    expect(module()).toMatch(
      /if \(back && pressed && keysBack && !keysToScreen && event\.downTime - lastTap < LATE\) holdField\(\)/,
    );
    expect(module()).toMatch(
      /else if \(held != null\) \{\s*keysBackAfterTap = event\.eventTime\s*hidePending = dialog\?\.window\?\.decorView\?\.postDelayed\(keysAfterTap, SETTLE\) == true/,
    );
    expect(module()).toMatch(
      /onViewDetachedFromWindow[\s\S]*if \(SystemClock\.uptimeMillis\(\) - keysBackAfterTap < LATE\) backAgain\(\)/,
    );
    expect(module()).toMatch(
      /if \(passes\(\)\) passBack\(\) else dialog\?\.onBackPressedDispatcher\?\.onBackPressed\(\)/,
    );
  });

  it('gives a Back on at once when the tap swaps the page while the Back is held (lead, PR #7795)', () => {
    expect(module()).toMatch(/if \(keysField !== view \|\| keysBack\) return/);
    expect(module()).toMatch(
      /else if \(held != null && !held\.isAttachedToWindow\) \{\s*(\/\/.*\s*)?backAgain\(\)/,
    );
  });

  it('waits for the tap to swap the page before a Back pressed at once is spent on the keys (qa2 #194425)', () => {
    expect(module()).toMatch(
      /private val keysAfterTap = Runnable \{\s*hidePending = false\s*if \(keysField\?\.let\(::inWindow\) == true\) hideKeys\(\)\s*\}/,
    );
    expect(module()).toMatch(
      /OnGlobalLayoutListener \{\s*keysAway\.isEnabled = keysUp\(\)\s*if \(fieldLeft\(\)\) backAgain\(\)/,
    );
    expect(module()).toMatch(
      /return !keysBack && SystemClock\.uptimeMillis\(\) - keysBackAfterTap < LATE && !inWindow\(field\)/,
    );
    expect(module()).toMatch(
      /private fun forgetTap\(\) \{\s*dialog\?\.window\?\.decorView\?\.removeCallbacks\(keysAfterTap\)/,
    );
  });

  it('spends a waiting Back on the keys at once when a second Back comes inside the wait, so that one closes the picker', () => {
    expect(module()).toMatch(
      /val keysHidden = pressed && hideWaiting\(\)\s*if \(pressed\) forgetTap\(\)/,
    );
    expect(module()).toMatch(/if \(back && pressed\) keysBack = !keysHidden && keysUp\(\)/);
    expect(module()).toMatch(
      /private fun hideWaiting\(\): Boolean \{\s*if \(!hidePending\) return false[\s\S]*?hideKeys\(\)\s*keysAway\.isEnabled = false\s*return true/,
    );
    expect(module()).toMatch(/removeCallbacks\(keysAfterTap\)\s*hidePending = false/);
  });

  it('lets go of the held field whenever the replay window ends', () => {
    expect(module()).toMatch(
      /private fun forgetTap\(\) \{\s*dialog[^\n]*\n\s*hidePending = false\s*keysBackAfterTap = NEVER\s*keysField\?\.removeOnAttachStateChangeListener\(fieldGone\)\s*keysField = null/,
    );
    expect(module()).toMatch(/override fun onDetachedFromWindow\(\) \{[^}]*forgetTap\(\)/);
    expect(module()).toMatch(/if \(pressed\) forgetTap\(\)/);
    expect(module()).toMatch(/MotionEvent\.ACTION_DOWN\) \{\s*forgetTap\(\)\s*keysAsked = false/);
  });

  it('reads keys whose field has gone as already going', () => {
    expect(module()).toMatch(
      /if \(leaving \|\| keysAsked\) return false[\s\S]*if \(window\.currentFocus\?\.onCheckIsTextEditor\(\) != true\) return false/,
    );
  });

  it('hands a Back pressed hard after a tap to a screen that asks, judged as it goes down (qa2 #194674)', () => {
    expect(module()).toMatch(
      /private fun screenAsks\(at: Long\) = asksAfterTap\(asksOnKeys, at, lastTap\)/,
    );
    expect(module()).toMatch(
      /if \(back && pressed\) keysToScreen = keysBack && screenAsks\(event\.downTime\)/,
    );
    expect(module()).toMatch(
      /else if \(event\.isCanceled\) \{\s*forgetTap\(\)\s*\} else if \(keysToScreen\) \{\s*askScreen\(\)\s*\}/,
    );
    expect(module()).toMatch(
      /if \(keysUp\(\)\) \{\s*if \(screenAsks\(SystemClock\.uptimeMillis\(\)\)\) askScreen\(\) else hideKeys\(\)/,
    );
    expect(module()).toMatch(
      /private fun askScreen\(\) \{\s*hideKeys\(\)\s*keysAsked = true\s*onKeysBack\(mapOf\(\)\)\s*\}/,
    );
    expect(module()).toMatch(/Prop\("asksOnKeys"\)[^\n]*\n\s*Events\("onKeysBack"\)/);
  });

  it("asks its keys callback first on the window's Back dispatcher", () => {
    expect(module()).toMatch(
      /addCallback\(owner, passing\)\s*owner\.onBackPressedDispatcher\.addCallback\(owner, keysAway\)/,
    );
  });
});

describe('Organisation General reads a Back pressed hard after a tap in its picker (qa2 #194674)', () => {
  const source = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8');

  it.each(['OrganisationDetails.tsx', '../demo/settings/ZoneDetails.tsx'])(
    'keeps the keyboard Back handler on both pages in %s',
    (file) => {
      const details = source(file);
      expect(details).toContain('const keysBack = pickerKeysBack(leaves.leave);');
      expect(details.match(/keysBack=\{keysBack\}/g)).toHaveLength(2);
    },
  );

  it.each(['GuestForm.tsx', 'PeopleParts.tsx', 'NewEvent.tsx'])(
    'routes picker Back to the form cancel handler in %s',
    (file) => {
      const form = source(file);
      expect(form).toContain('keysBack={keysBack(cancel)}');
      expect(form).not.toContain('useEarlyBack');
    },
  );

  it('carries the ask from the focused screen to the native view', () => {
    expect(source('SummaryOverlays.tsx')).toMatch(
      /keysBack == null \? \(\s*children\s*\) : \(\s*<EscapeAsBack keysBack=\{keysBack\}>\{children\}<\/EscapeAsBack>/,
    );
    expect(source('SummaryOverlays.tsx')).toMatch(/\{keysBack == null && <EscapeAsBack \/>\}/);
    expect(source('SummaryOverlays.tsx')).toMatch(/origin=\{origin\}\s*keysBack=\{keysBack\}/);
    expect(source('EscapeAsBack.tsx')).toMatch(
      /asksOnKeys=\{keysBack\?\.asks \?\? false\}\s*onKeysBack=\{keysBack\?\.onBack\}/,
    );
  });
});

describe('Back during a picker handoff', () => {
  function openPicker() {
    hook.at = 0;
    hook.slots = [];
    return pickerBackHook('zone');
  }

  it('leaves the picker alone when Back hides the keyboard', () => {
    const picker = openPicker();
    const leave = vi.fn();
    const dismiss = vi.fn();
    const back = picker.keysBack(leave);

    expect(back.asks).toBe(true);
    back.onBack();
    vi.runAllTimers();
    expect(leave).not.toHaveBeenCalled();

    back.onWindowBack?.(dismiss);
    expect(dismiss).toHaveBeenCalledOnce();
    expect(leave).not.toHaveBeenCalled();
  });

  it.each(['keyboard', 'window'])('hands a %s Back to the form after a choice', (channel) => {
    const picker = openPicker();
    const leave = vi.fn();
    const dismiss = vi.fn();
    const back = picker.keysBack(leave);

    picker.show(null);
    if (channel === 'keyboard') back.onBack();
    else back.onWindowBack?.(dismiss);

    expect(leave).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(leave).toHaveBeenCalledOnce();
    expect(dismiss).not.toHaveBeenCalled();

    hook.at = 0;
    expect(pickerBackHook('zone').keysBack(leave).asks).toBe(false);
  });
});

describe('a Back pressed hard after a tap is heard before the keys take it (qa2 #194827)', () => {
  const module = () =>
    readFileSync(
      join(
        import.meta.dirname,
        '../../modules/escape-as-back/android/src/main/java/expo/modules/escapeasback/EscapeAsBackModule.kt',
      ),
      'utf8',
    );

  it('takes the Back ahead of the keys only when the screen asks, and keeps its release', () => {
    expect(module()).toMatch(
      /override fun dispatchKeyEventPreIme\(event: KeyEvent\): Boolean \{\s*if \(event\.keyCode == KeyEvent\.KEYCODE_BACK && beforeKeys\(event\)\) return backKey\?\.dispatchKeyEvent\(event\) \?: false\s*return super\.dispatchKeyEventPreIme\(event\)/,
    );
    expect(module()).toMatch(
      /private fun beforeKeys\(event: KeyEvent\) =\s*backBeforeKeys\(\s*pressed = event\.action == KeyEvent\.ACTION_DOWN && event\.repeatCount == 0,\s*at = event\.downTime,\s*keysUp = keysUp\(\),\s*asks = asksOnKeys,\s*lastTap = lastTap,\s*takenToScreen = keysBack && keysToScreen,/,
    );
    expect(module()).toMatch(
      /window\.callback = BackKeyBeneath\(window\.callback\)\.also \{ backKey = it \}/,
    );
  });

  it('wraps the window round its field when the screen asks, and stays out of touch and sight otherwise', () => {
    const view = readFileSync(join(import.meta.dirname, 'EscapeAsBack.tsx'), 'utf8');
    expect(view).toMatch(/return children \?\? null;/);
    expect(view).toMatch(
      /if \(children != null\) \{\s*return \(\s*<EscapeAsBackView\s*style=\{StyleSheet\.absoluteFill\}\s*collapsable=\{false\}\s*backBeneath/,
    );
    expect(view).toMatch(/style=\{styles\.none\}\s*collapsable=\{false\}\s*pointerEvents="none"/);
  });
});

describe('a Back given past a closed picker (sc-104924)', () => {
  it('reaches the screen beneath as one Back does', () => {
    const screen = vi.fn(() => true);
    listeners.add(screen);

    backBeneath(Date.now());

    expect(screen).toHaveBeenCalledOnce();
    expect(screen).toHaveBeenCalledWith({ timeStamp: Date.now() });
    listeners.delete(screen);
  });

  it('is still dropped as a second delivery of an early Back', () => {
    const { release } = holdBack(vi.fn());
    const early = Date.now();
    press(early);
    release();
    const screen = vi.fn(() => true);
    listeners.add(screen);

    vi.advanceTimersByTime(100);
    if (!windowTookBack(early)) backBeneath(early);

    expect(screen).not.toHaveBeenCalled();
    vi.advanceTimersByTime(NEXT_BACK_MS);
    listeners.delete(screen);
  });
});
