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

const { backBeneath, holdPickerBack, pickerTookBack } = await import('./listPickerBack.ts');
const { usePickerBack: pickerBackHook } = await import('./usePickerBack.ts');
vi.useFakeTimers();

describe('Back while a list picker owns the screen', () => {
  const press = () => [...listeners].reverse().some((back) => back({ timeStamp: 0 }));

  it.each(['activity', 'window'])('closes an opening picker from the %s', (channel) => {
    const parent = vi.fn(() => true);
    listeners.add(parent);
    const close = vi.fn(() => held.release());
    const held = holdPickerBack(close);

    expect(channel === 'activity' ? press() : pickerTookBack()).toBe(true);
    expect(close).toHaveBeenCalledOnce();
    expect(parent).not.toHaveBeenCalled();
    expect(pickerTookBack()).toBe(false);
    expect(press()).toBe(true);
    expect(parent).toHaveBeenCalledOnce();
    listeners.delete(parent);
  });

  it('passes Back immediately after a choice releases the picker', () => {
    const close = vi.fn();
    const held = holdPickerBack(close);
    held.release();

    expect(pickerTookBack()).toBe(false);
    expect(close).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
  });

  it.each(['activity', 'window'])('hands a %s Back to the form as the picker leaves', (channel) => {
    const parent = vi.fn(() => true);
    listeners.add(parent);
    const close = vi.fn();
    const leave = vi.fn();
    const held = holdPickerBack(close);
    held.handOff(leave);

    expect(channel === 'activity' ? press() : pickerTookBack()).toBe(true);
    expect(leave).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
    expect(parent).not.toHaveBeenCalled();

    held.release();
    expect(press()).toBe(true);
    expect(parent).toHaveBeenCalledOnce();
    listeners.delete(parent);
  });

  it('keeps the current picker when an earlier one unmounts', () => {
    const earlier = holdPickerBack(vi.fn());
    const current = vi.fn();
    const held = holdPickerBack(current);
    earlier.release();

    expect(press()).toBe(true);
    expect(current).toHaveBeenCalledOnce();
    held.release();
  });

  it('passes Back natively while the ListPicker window is open and while it leaves', () => {
    const picker = readFileSync(join(import.meta.dirname, 'ListPicker.tsx'), 'utf8');
    expect(picker).toMatch(
      /<EscapeAsBack\s+backBeneath\s+keysBack=\{onBackAfterPicker == null \? undefined : back\}\s+leaving=\{!open && !readerOn\}/,
    );
    expect(picker).toContain('heldBack.current?.handOff(back.onBack)');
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
      /if \(back && pressed\) keysBack = !keysHidden && keysUp\(\)\s*if \(pressed\) \{\s*keysAsked = false\s*pickerKeysBackAt = NEVER\s*\}\s*if \(back && pressed\) keysToScreen = [^\n]*\n\s*if \(back && pressed && keysBack[^\n]*\n\s*if \(back && keysBack\) \{/,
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

  it('keeps the Country dialog in place until Android finishes hiding its keyboard', () => {
    const picker = readFileSync(join(import.meta.dirname, 'ListPicker.tsx'), 'utf8');
    expect(picker).toContain(
      'onBackAfterPicker == null ? undefined : windowRef.current?.hideKeysBeforeLeaving?.()',
    );
    expect(picker).toMatch(/pendingChoice\.choose\([\s\S]*?\bcommit,\s*\)/);
    expect(module()).toContain('imeAnimations.isEmpty() && !imeVisible()');
    expect(module()).toContain(
      'if (readyToLeave(now) || now >= finishKeysHideAt) finishKeysHide()',
    );
    expect(module()).toContain(
      'finishKeysHideAt = keysHideDeadline(lastChoice.at, SystemClock.uptimeMillis())',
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
    expect(module()).toMatch(/MotionEvent\.ACTION_DOWN\) \{\s*startPress\(\)/);
    expect(module()).toMatch(
      /private fun startPress\(\) \{\s*forgetTap\(\)\s*keysAsked = false\s*pickerKeysBackAt = NEVER/,
    );
  });

  it('reads keys whose field has gone as already going', () => {
    expect(module()).toMatch(
      /if \(leaving \|\| keysAsked\) return false[\s\S]*if \(window\.currentFocus\?\.onCheckIsTextEditor\(\) != true\) return false/,
    );
  });

  it('holds a picker Back even if Android cancels its release before the picker closes (qa5 #196716)', () => {
    expect(module()).toMatch(
      /private fun screenAsks\(at: Long\) = asksAfterTap\(asksOnKeys, at, lastTap\)/,
    );
    expect(module()).toMatch(
      /if \(back && pressed\) keysToScreen = keysBack && screenAsks\(event\.downTime\)/,
    );
    expect(module()).toMatch(
      /if \(keysToScreen\) \{\s*askScreen\(event\.eventTime\)\s*\} else if \(leaving\) \{\s*passBack\(\)\s*\} else if \(event\.isCanceled\) \{\s*forgetTap\(\)/,
    );
    expect(module()).toMatch(
      /if \(keysUp\(\)\) \{\s*val now = SystemClock\.uptimeMillis\(\)\s*if \(screenAsks\(now\)\) askScreen\(now\) else hideKeys\(\)/,
    );
    expect(module()).toMatch(
      /private fun askScreen\(at: Long\) \{\s*hideKeys\(\)\s*keysAsked = true\s*pickerKeysBackAt = at\s*if \(!asksOnKeys\) finishPickerKeysBack\(\)\s*\}/,
    );
    expect(module()).toMatch(
      /var asksOnKeys = false\s*set\(value\) \{\s*field = value\s*if \(!value\) finishPickerKeysBack\(\)\s*hearBackOverKeys\(\)\s*\}/,
    );
    expect(module()).toMatch(
      /private fun finishPickerKeysBack\(\) \{\s*val at = pickerKeysBackAt\s*pickerKeysBackAt = NEVER\s*if \(shouldDeliverPickerBack\(at, lastChoice\.at, SystemClock\.uptimeMillis\(\)\)\) onKeysBack\(mapOf\(\)\)\s*\}/,
    );
    expect(module()).toMatch(/Prop\("asksOnKeys"\)[^\n]*\n\s*Events\("onKeysBack"\)/);
  });

  it('only spends a held window Back on the picker if JS has yet to accept the choice', () => {
    expect(module()).toMatch(
      /fun hideKeysBeforeLeaving\(promise: Promise\) \{\s*lastChoice\.accept\(\)/,
    );
    expect(module()).toMatch(
      /private fun choiceBackLate\(at: Long\) \{\s*if \(pickerKeysBackAt != at \|\| !asksOnKeys \|\| lastChoice\.accepted\) return\s*pickerKeysBackAt = NEVER\s*passBack\(\)/,
    );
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

  it.each(['EnquiryFormScreen.tsx', '../demo/enquiries/EnquiryForm.tsx'])(
    'routes Country Back to Cancel on New enquiry in %s',
    (file) => {
      expect(source(file)).toContain(
        'onBackAfterPicker={editing == null && !busy ? cancel : undefined}',
      );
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

  it('keeps a choice through the touch an edge swipe starts with, and ends it as a tap lifts (qa #200482)', () => {
    const native = module();
    const press = /private fun startPress\(\) \{([^}]*)\}/.exec(native)?.[1];
    expect(press).toContain('pickerKeysBackAt = NEVER');
    expect(press).not.toContain('lastChoice');
    expect(native).toMatch(/ACTION_DOWN -> choiceTap\.down\([^\n]*\n\s*MotionEvent\.ACTION_MOVE/);
    expect(native).toMatch(/ACTION_CANCEL -> choiceTap\.drop\(\)\n/);
    expect(native).toMatch(/ACTION_UP -> \{\s*lastChoice\.forget\(\)\s*if \(!choiceTap\.up\(/);
    expect(native).toContain('if (!lastChoice.holdsBack(asksOnKeys, now)) return passBack()');
  });

  it('keeps the window and its focus until an edge swipe after a choice has given its Back (qa #200840)', () => {
    const native = module();
    expect(native).toContain(
      'private fun readyToLeave(now: Long) = keysAreHidden() && !swipe.pending(now)',
    );
    expect(native).toMatch(
      /if \(!leaving\) window\.clearFlags\(passThrough\)\s*else if \(!swipe\.pending\([^\n]*\)\) window\.addFlags\(passThrough\)/,
    );
    expect(native).toContain('if (back && event.action == KeyEvent.ACTION_UP) endSwipe()');
    expect(native).toContain('AsyncFunction("untilSwipeEnds")');
  });

  it('releases the swipe hold on predictive Back completion or cancellation', () => {
    const native = module();
    expect(native).toMatch(
      /private val passing =\s*object : OnBackPressedCallback\(false\) \{\s*override fun handleOnBackPressed\(\) \{\s*endSwipe\(\)\s*passBackAfterChoice\(\)\s*\}\s*override fun handleOnBackCancelled\(\) = endSwipe\(\)\s*\}/,
    );
    expect(native).toMatch(
      /private val keysAway =\s*object : OnBackPressedCallback\(false\) \{\s*override fun handleOnBackPressed\(\) \{\s*endSwipe\(\)[\s\S]*?override fun handleOnBackCancelled\(\) = endSwipe\(\)\s*\}\s*private val keysWatch/,
    );
  });

  it('outranks the keyboard for Back while the picker asks, so a swipe that beats its hide is heard (qa2 #202482)', () => {
    const native = module();
    const overKeys = readFileSync(
      join(
        import.meta.dirname,
        '../../modules/escape-as-back/android/src/main/java/expo/modules/escapeasback/BackOverKeys.kt',
      ),
      'utf8',
    );
    expect(overKeys).toContain(
      'registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_OVERLAY, callback)',
    );
    expect(overKeys).toContain('private val callback = OnBackInvokedCallback { onBack() }');
    expect(native).toMatch(/if \(!value\) finishPickerKeysBack\(\)\s*hearBackOverKeys\(\)/);
    expect(native).toContain(
      'backOverKeys?.hearOn(if (asksOnKeys && isAttachedToWindow) dialog?.window else null)',
    );
    expect(native).toMatch(
      /override fun onDetachedFromWindow\(\) \{[^}]*backOverKeys\?\.hearOn\(null\)/,
    );
    expect(native).toContain('keysAway.isEnabled = asksOnKeys && keysUp()');
  });

  it('hears a swipe after the picker closes in the same window (qa3 #201458)', () => {
    const native = module();
    const startsSwipe = native.slice(
      native.indexOf('private fun startsSwipe('),
      native.indexOf('private fun followSwipe('),
    );
    expect(startsSwipe).toContain(
      'if (!swipeFollowsChoice(event.eventTime, lastChoice.at)) return false',
    );
    expect(startsSwipe).not.toMatch(/asksOnKeys|passes\(\)/);
  });

  it('keeps that swipe from React Native, which would ignore the next press (qa #200840)', () => {
    expect(module()).toMatch(
      /swiping = startsSwipe\(event\)\s*\}\s*if \(swiping\) \{\s*(?:\/\/[^\n]*\s*)?followSwipe\(event\)\s*return true\s*\}[\s\S]*hideKeysOnChoice\(event\)\s*return inner\.dispatchTouchEvent\(event\)/,
    );
  });

  it('uses a TalkBack click as the picker press when no touch reaches the window (qa2 #197781)', () => {
    const native = module();
    expect(native).toContain('override fun requestSendAccessibilityEvent(');
    expect(native).toMatch(
      /if \(asksOnKeys && event\.eventType == AccessibilityEvent\.TYPE_VIEW_CLICKED\) \{\s*startPress\(\)\s*lastChoice\.forget\(\)\s*lastTap = SystemClock\.uptimeMillis\(\)\s*(?:\/\/[^\n]*\s*)?if \(focusedChoice\(\)\) noteChoice\(lastTap\)\s*\}/,
    );
    expect(native).toMatch(
      /private fun noteChoice\(at: Long\) \{\s*lastChoice\.chose\(at\)\s*if \(keysUp\(\)\) hideKeys\(\)/,
    );
    expect(native).toContain('return super.requestSendAccessibilityEvent(child, event)');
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

describe('a Back given past a standalone list picker', () => {
  it('reaches the activity as one Back', () => {
    const screen = vi.fn(() => true);
    listeners.add(screen);

    backBeneath();

    expect(screen).toHaveBeenCalledOnce();
    listeners.delete(screen);
  });
});
