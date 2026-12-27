import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// A window that goes as another comes must take its turn, or an iPad shows the second over nothing (sc-23267).
const HANDED_OVER = ['Sheet.tsx'];

function modals(file: string): string[] {
  const text = readFileSync(join(import.meta.dirname, file), 'utf8');

  return [...text.matchAll(/<Modal\b[\s\S]*?\n\s*>/g)].map(([tag]) => tag);
}

describe('the switcher and every sheet take turns for the window', () => {
  it.each(HANDED_OVER)(
    'in %s, a Modal is up only on its turn and says when it has gone',
    (file) => {
      const tags = modals(file);

      expect(tags).not.toHaveLength(0);
      for (const tag of tags) {
        expect(tag).toContain('visible={shown}');
        expect(tag).toContain('onDismiss={gone}');
      }
    },
  );

  it.each(HANDED_OVER)('in %s, the turn comes from the app’s one registry', (file) => {
    const text = readFileSync(join(import.meta.dirname, file), 'utf8');

    expect(text).toMatch(/const \{ shown, gone \} = useWindowTurn\(/);
  });
});

describe('a sheet’s entry, on a cold first open', () => {
  const sheet = readFileSync(join(import.meta.dirname, 'Sheet.tsx'), 'utf8');

  it('starts once the window’s views are laid out, not when the sheet is asked for', () => {
    expect(sheet).toMatch(/onLayout=\{\(event\) => \{[\s\S]*?setLaidOut\(true\);/);
    expect(sheet).toContain('if (!laidOut) return;');
  });

  it('waits again on the next open, once its window has gone', () => {
    expect(sheet).toMatch(
      /if \(!shown && \(onScreen \|\| laidOut\)\) \{[\s\S]*?setLaidOut\(false\);/,
    );
  });

  it('ends on the values it set out to reach', () => {
    expect(sheet).toMatch(/if \(!finished\) return;[\s\S]*?fade\.setValue\(1\);/);
  });
});

describe('a sheet whose heading takes focus as it opens (sc-11032)', () => {
  const sheet = readFileSync(join(import.meta.dirname, 'Sheet.tsx'), 'utf8');
  const language = readFileSync(join(import.meta.dirname, 'LanguageChoice.tsx'), 'utf8');

  it('opens on Android with nothing in it for TalkBack to name the window by', () => {
    expect(sheet).toMatch(
      /useUnnamedWindow\(\s*Platform\.OS === 'android' && headingTakesFocus && shown,\s*onScreen,?\s*\)/,
    );
    expect(sheet).toContain("importantForAccessibility={unnamed ? 'no-hide-descendants' : 'auto'}");
  });

  it('names its Android window by a text TalkBack speaks as nothing, as a task screen does (#41817)', () => {
    expect(sheet).toMatch(
      /onDismiss=\{gone\}\s*>\s*\{Platform\.OS === 'android' && headingTakesFocus && <SilentWindowName \/>\}/,
    );
  });

  it('counts the hidden time from when Android has put the window up, not from the render', () => {
    expect(sheet).toContain('onShow={() => setOnScreen(true)}');
    expect(sheet).toContain('if (!hides || !onScreen || !waiting) return;');
  });

  it('stays hidden for a share of the settle time, long enough for TalkBack to name the window', () => {
    const [, delay] = sheet.match(/const wait = \(opening \? arriving : 0\) \+ ([^;]+);/) ?? [];

    expect(delay).toMatch(/^SETTLED_MS( \/ [1-9]\d*)?$/);
    expect(sheet).toContain('setTimeout(() => setAnnounced({ step }), wait)');
  });

  it('is how the language choice opens', () => {
    expect(language).toMatch(/headingTakesFocus\s+testID="language\.sheet"/);
  });
});

describe('a focused screen whose title takes focus with each new step (sc-11032)', () => {
  const screen = readFileSync(join(import.meta.dirname, 'SummaryOverlays.tsx'), 'utf8');

  it('hides on Android through the sheet’s own wait, restarted by each new title', () => {
    expect(screen).toMatch(
      /useUnnamedWindow\(\s*Platform\.OS === 'android',\s*onScreen,\s*title,\s*reduced \? 0 : WINDOW_ARRIVES_MS,?\s*\)/,
    );
  });

  it('stays hidden as it opens until its slide or fade has ended, so TalkBack has no title to name it by (#40692)', () => {
    const sheet = readFileSync(join(import.meta.dirname, 'Sheet.tsx'), 'utf8');

    expect(sheet).toContain('export const WINDOW_ARRIVES_MS = 200;');
    expect(screen).toMatch(/animationType=\{reduced \? 'none' : slides \? 'slide' : 'fade'\}/);
  });

  it('gives every Android window it opens, an ask and a menu too, a name TalkBack speaks as nothing, above every other text in it (#41817)', () => {
    expect(screen).toMatch(
      /onDismiss=\{gone\}\s*>\s*\{Platform\.OS === 'android' && <SilentWindowName \/>\}\s*<WindowArriving\.Provider value=\{windowArrival\(slidesIn, arriving\)\}>\s*<OwnWindowOrigin[^>]*>\s*\{keysBack == null \? \(\s*children\s*\) : \(\s*<EscapeAsBack keysBack=\{keysBack\}>\{children\}<\/EscapeAsBack>\s*\)\}/,
    );
    expect(screen.match(/<SilentWindowName \/>/g)).toHaveLength(1);
  });

  it('takes that silent name from the sheet, above every other text in the window', () => {
    const sheet = readFileSync(join(import.meta.dirname, 'Sheet.tsx'), 'utf8');

    expect(screen).toMatch(/import \{\s*SilentWindowName,[^}]*\} from '\.\/Sheet\.tsx';/);
    expect(sheet).toContain("const SILENT = '\\u200b';");
    expect(sheet).toMatch(/windowName: \{ position: 'absolute', top: -1,/);
  });

  it('moves focus the way an answer does, through useFocusOnAnswer', () => {
    expect(screen).toMatch(/useFocusOnAnswer\(step, target[,)]/);
  });

  it('moves focus on Android as the title is revealed, leaving TalkBack no gap to read it first', () => {
    expect(screen).toContain(
      "useFocusOnAnswer(step, target, Platform.OS === 'android' ? 0 : SETTLED_MS)",
    );
  });

  it('lets Turn on two-factor’s failure take focus as one item, not read out as well', () => {
    const summary = readFileSync(join(import.meta.dirname, 'Summary.tsx'), 'utf8');
    const twoFactor = readFileSync(join(import.meta.dirname, 'SecurityTwoFactor.tsx'), 'utf8');

    expect(summary).toContain('quietAtMount: focused');
    expect(summary).toContain('accessible={focused || undefined}');
    expect(twoFactor).toMatch(/<SectionFailed[^>]*takesFocus/);
  });
});

describe('Create an organisation on Android, where a native animation’s end can be lost (qa3, #39178)', () => {
  const walk = readFileSync(join(import.meta.dirname, 'CreateWalkWindow.tsx'), 'utf8');
  const switcher = readFileSync(join(import.meta.dirname, 'OrgDropDown.tsx'), 'utf8');
  const motion = readFileSync(join(import.meta.dirname, '..', 'motion.ts'), 'utf8');

  it('keys each step by its turn, so the step leaving and the one arriving never share a key', () => {
    expect(walk).toContain('key={live ? turn : turn - 1}');
  });

  it('starts the arriving step’s glide once its views are laid out', () => {
    expect(walk).toContain('onLayout={live ? () => play(turn) : undefined}');
  });

  it('settles the turn on a timer when the glide’s end never comes', () => {
    expect(walk).toContain('settling.current = setTimeout(settle, turnMs + SETTLED_MS);');
  });

  it.each([
    ['the walk', walk],
    ['the switcher', switcher],
  ])('lets %s’s window go through fadeAway, its timer cancelled on cleanup', (_, text) => {
    expect(text).toContain('return fadeAway(fade, SETTLED_MS, () => setPresent(false));');
  });

  it('has fadeAway end the window on its timer as well as on the fade’s end', () => {
    expect(motion).toContain('const lost = setTimeout(end, tokens.motionFast + grace);');
    expect(motion).toContain('}).start(end);');
  });

  it('has fadeAway call gone at most once, and never after its cancel', () => {
    expect(motion).toContain('if (done) return;');
    expect(motion).toMatch(/return \(\) => \{\s+done = true;\s+clearTimeout\(lost\);/);
  });
});

describe('a window that opens through a Modal of its own (sc-42690)', () => {
  const read = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8');

  it.each(['OrgDropDown.tsx', 'CalendarOverlays.tsx', 'CreateWalkWindow.tsx', 'ListPicker.tsx'])(
    'in %s, names its Android window by a text TalkBack speaks as nothing, above every other text in it',
    (file) => {
      const text = read(file);

      expect(text).toMatch(/import \{\s*SilentWindowName,[^}]*\} from '\.\/Sheet\.tsx';/);
      expect(text).toMatch(/\n\s*>\s*\{Platform\.OS === 'android' && <SilentWindowName \/>\}/);
      expect(text.match(/<SilentWindowName \/>/g)).toHaveLength(1);
    },
  );

  describe('a list picker’s menu', () => {
    const picker = read('ListPicker.tsx');
    const focusBack = read('pickerFocusBack.ts');

    it('hides on Android through the sheet’s own wait, from when its window is up until it has slid in', () => {
      expect(picker).toContain('onShow={risen}');
      expect(picker).toContain('const onScreen = windowUp && pickerShown;');
      expect(picker).toMatch(
        /useUnnamedWindow\(\s*Platform\.OS === 'android' && pickerShown,\s*onScreen,\s*null,\s*reduced \? 0 : WINDOW_ARRIVES_MS,?\s*\)/,
      );
      expect(picker).toContain(
        "importantForAccessibility={unnamed ? 'no-hide-descendants' : 'auto'}",
      );
    });

    it('slides inside a window already in place on Android, never as a window sliding (qa #42888)', () => {
      expect(picker).toContain("const SLIDES_INSIDE = Platform.OS === 'android';");
      expect(picker).toContain("animationType={SLIDES_INSIDE ? 'none' : 'slide'}");
      expect(picker).toContain('const windowShown = useModalOpen(open || windowUp);');
      expect(picker).toContain('visible={windowShown}');
      expect(picker).toContain('SLIDES_INSIDE && { transform: [{ translateY: slide }] }');
      expect(picker).toMatch(
        /const gone = setTimeout\(\(\) => \{[\s\S]*?untilSwipeEnds\?\.\(\);\s*if \(swipe == null\) takeDown\(\);\s*else void swipe\.then\(takeDown, takeDown\);\s*\}, duration\);/,
      );
    });

    it('moves TalkBack’s focus to its title once revealed, on Android only', () => {
      expect(picker).toMatch(
        /useFocusOnAnswer\(\s*Platform\.OS === 'android' && onScreen && !unnamed \? true : undefined,\s*heading,\s*0,?\s*\)/,
      );
      expect(picker).toMatch(/<Text\s+ref=\{heading\}[^>]*accessibilityRole="header"/);
    });

    it('hands TalkBack back to the picker however the menu closes, on Android only (sc-43908)', () => {
      expect(picker).toMatch(
        /const closeWindow = \(\) => \{\s*focusBack\.closing\(\);[^}]*show\(null\);/,
      );
      expect(picker.match(/show\(null\)/g)).toHaveLength(1);
      expect(picker).toContain('onRequestClose={backFromWindow}');
      expect(picker).toContain("if (Platform.OS === 'android') back.onWindowBack?.(closeOnBack);");
      expect(picker).toContain('onAccessibilityEscape={close}');
      expect(picker).toMatch(/onPress=\{close\}[^>]*testID=\{`\$\{testID\}\.close`\}/);
      expect(picker).toMatch(
        /const close = \(\) => \{\s*pendingChoice\.cancel\(\);[^}]*closeWindow\(\);/,
      );
      expect(picker).toMatch(/onPress=\{\(\) => choose\(item\.code\)\}[^>]*testID=/);
      expect(picker).toMatch(
        /const choose = \(code: string\) => \{\s*const commit = \(\) => \{\s*onChange\(code\);[^{}]*if \(Platform\.OS === 'android' && onBackAfterPicker != null\) \{[^{}]*closeWindow\(\);\s*\} else \{\s*close\(\);/,
      );
      expect(picker).toContain('const focusBack = usePickerFocusBack(!windowShown, false, true);');
      expect(picker).toMatch(
        /onPress=\{\(\) => \{\s*controlTaken\(\);\s*focusBack\.opening\(field\);\s*show\(true\);/,
      );
    });

    it('blurs nothing as the menu’s window shows, where the keyboard hide had TalkBack say "keyboard hidden" at the open (qa #52739)', () => {
      expect(picker).not.toContain('blurNatively(');
      expect(focusBack.match(/blurNatively\(/g)).toHaveLength(1);
    });

    it("blurs the field it found natively, which TextInput skips once the menu's search has taken focus (sc-44356, lead on #2327)", () => {
      expect(picker).not.toMatch(/\.blur\(\)/);
      expect(focusBack).not.toMatch(/\.blur\(\)/);
      const watch = readFileSync(join(import.meta.dirname, 'keyboardWatch.ts'), 'utf8');
      expect(watch).toMatch(
        /export function blurNatively\(field: HostInstance\): void \{\s*endRaiseWatch\(\);\s*textInput\.blur\(field\);\s*\}/,
      );
      expect(watch).toMatch(/const textInput = codegenNativeCommands</);
    });

    it('blurs nothing at the tap, where hiding the keyboard behind the opening menu made TalkBack say "keyboard hidden" (qa #50794)', () => {
      const press = picker.slice(
        picker.indexOf('onPress={() => {'),
        picker.indexOf('setOpen(true);'),
      );
      expect(press).not.toContain('blur');
    });

    it('draws only the rows in sight until its title has taken focus, under TalkBack on Android (qa2 #43597)', () => {
      expect(picker).toMatch(
        /useListFilling\(\s*Platform\.OS === 'android' && readerOn,\s*windowShown,\s*onScreen && !unnamed,?\s*\)/,
      );
      expect(picker).toContain('windowSize={listFilling ? 1 : undefined}');
      expect(picker).toContain('const fill = setTimeout(() => setFilled(true), SETTLED_MS);');
      expect(picker).toContain('if (!up && filled) setFilled(false);');
    });
  });

  it('opens the switcher from TalkBack’s double tap without a click, on Android only (qa2 #43597)', () => {
    const pill = read('OrgPill.tsx');

    expect(pill).toContain('{...quietTap(onPress, expanded)}');
    expect(pill).toContain("if (Platform.OS !== 'android' || expanded == null) return {};");
    expect(pill).toContain('return pressOnDoubleTap(onPress);');
    expect(read('screenReaderFocus.ts')).toContain(
      "if (event.nativeEvent.actionName === 'activate') onPress();",
    );
  });

  it('gives Today’s own opener the same quiet double tap (qa2 #44464)', () => {
    expect(read('TodayCover.tsx')).toContain('...quietTap(org.onPress, org.expanded),');
  });

  it('has Create an organisation’s search field take the keys while hidden on the tablet, then TalkBack’s focus on it (qa2 #44464)', () => {
    const walk = read('CreateWalkWindow.tsx');

    expect(walk).toContain("const talkBack = Platform.OS === 'android' && readerOn;");
    expect(walk).toMatch(
      /const unnamed = useUnnamedWindow\(\s*talkBack && shown,\s*onScreen,\s*null,\s*phone \? WINDOW_ARRIVES_MS : arriving,\s*\);/,
    );
    expect(walk).toContain('onShow={() => setOnScreen(true)}');
    expect(walk).toMatch(/const behind = walk\.asking \|\| unnamed \?/);
    expect(walk).toMatch(
      /!talkBack \|\| phone \|\| !onScreen \|\| !unnamed \|\| opening\.walk\.asking\) return;\s+if \(opening\.focus !== 'search'\) return;\s+const keys = setTimeout\(\(\) => search\.current\?\.focus\(\), arriving\);/,
    );
  });

  it('with TalkBack on, moves only TalkBack’s focus onto Create an organisation’s name field, named throughout, and leaves its keys to a double tap (qa3 #53015, Decided, 15 Nov)', () => {
    const walk = read('CreateWalkWindow.tsx');
    const steps = read('CreateWalkSteps.tsx');

    expect(walk).toMatch(
      /!talkBack \|\| !onScreen \|\| unnamed \|\| opening\.walk\.asking\) return;\s+\/\/ .*\s+if \(opening\.focus === 'name'\) \{\s+moveScreenReaderFocus\(field\.current\);\s+return;\s+\}\s+const input = opening\.focus === 'search' \? search\.current : null;/,
    );
    expect(walk).not.toContain('nameless');
    expect(walk.match(/field\.current\?\.focus\(\)/g)).toHaveLength(1);
    expect(steps).toContain("accessibilityLabel={t('createOrganisation.name')}");
    expect(steps).toContain('accessibilityHint={refusal ?? help}');
  });

  it('raises the keys on Create an organisation’s search field once shown, moving TalkBack’s focus only onto a field still focused (qa3 #45182)', () => {
    expect(read('CreateWalkWindow.tsx')).toMatch(
      /\/\/ .*\s+if \(input\.isFocused\(\)\) moveScreenReaderFocus\(input\);\s+if \(phone\) holding\.current = input;\s+raiseKeysOn\(input\);\s+\}, \[talkBack, onScreen, unnamed, opening, phone\]\);/,
    );
  });

  it('on the phone, hides Create an organisation’s search field until it has taken input focus, names it while still hidden and shows it a moment later, unnames it again before raising its keys once more only while still hidden, and leaves TalkBack to move its own focus onto either (qa4 #48525, #48921, #52119, qa2 #49329, #49366, #49942, #50682)', () => {
    const walk = read('CreateWalkWindow.tsx');
    const steps = read('CreateWalkSteps.tsx');

    expect(walk).toMatch(
      /const quiet =\s+talkBack && phone && !voiced && opening\.focus === 'search' && !opening\.walk\.asking;/,
    );
    expect(walk).toContain("quiet={live && quiet && opening.focus === 'search'}");
    expect(walk).not.toContain('voice()');
    expect(steps).not.toContain('onTaken');
    expect(walk).not.toContain('voicing');
    expect(walk).toMatch(
      /const taken = \(\) => \{\s+if \(quiet && onScreen && !unnamed\) setNamed\(true\);/,
    );
    expect(walk).toContain('if (focused && live) taken();');
    expect(walk).toMatch(
      /if \(!quiet \|\| !onScreen \|\| unnamed \|\| named\) return;\s+const reachable = setTimeout\(\(\) => setNamed\(true\), KEYS_AWAITED_MS\);/,
    );
    expect(walk).toMatch(
      /if \(!quiet \|\| !named\) return;\s+const settled = setTimeout\(\(\) => setVoiced\(true\), NAMED_SETTLES_MS\);/,
    );
    expect(walk).toMatch(
      /if \(!quiet \|\| !named\) \{\s+raiseKeysOn\(input\);\s+return;\s+\}\s+regaining\.current = input;\s+setNamed\(false\);\s+setVoiced\(false\);/,
    );
    expect(walk).toMatch(
      /if \(!quiet \|\| named \|\| input == null\) return;\s+regaining\.current = null;\s+raiseKeysOn\(input\);\s+\}, \[quiet, named\]\);/,
    );
    expect(steps.match(/importantForAccessibility=\{quiet \? 'no' : 'auto'\}/g)).toHaveLength(1);
  });

  it('raises the keys once more on a field that gives up focus before the keys it was raised with come up (qa3 #47084)', () => {
    const walk = read('CreateWalkWindow.tsx');

    expect(walk).toMatch(
      /Keyboard\.addListener\('keyboardDidShow', \(\) => \{\s+holding\.current = null;/,
    );
    expect(walk).toMatch(
      /const keysLost = \(\) => \{\s+const input = holding\.current;\s+holding\.current = null;\s+if \(input == null \|\| !open \|\| walk\.asking\) return;/,
    );
    expect(walk).toContain('onLeft={live ? keysLost : undefined}');
    expect(walk).toContain('if (!focused && live) keysLost();');
    expect(walk.match(/^ {4}holding\.current = null;$/gm)).toHaveLength(3);
    expect(read('CreateWalkSteps.tsx')).toMatch(/setFocused\(false\);\s+onLeft\?\.\(\);/);
  });

  it('with TalkBack on, gives Create an organisation’s buttons no input focus to take from its field as it is revealed (qa2 #46600)', () => {
    const walk = read('CreateWalkWindow.tsx');
    const parts = read('CreateWalkParts.tsx');

    expect(walk.match(/<NavAction\s+takesFocus=\{!talkBack\}/g)).toHaveLength(3);
    expect(walk.match(/<WalkButton\s+takesFocus=\{!talkBack\}/g)).toHaveLength(3);
    expect(walk.match(/<(NavAction|WalkButton)\b/g)).toHaveLength(6);
    expect(parts.match(/\{\.\.\.takingFocus\(takesFocus, /g)).toHaveLength(2);
    expect(walk).not.toContain('takingFocus');
  });

  it('presses a button left without input focus from TalkBack’s double tap, which its click no longer reaches (lead, PR #2155)', () => {
    expect(read('CreateWalkParts.tsx')).toContain(
      'return { focusable: false, ...pressOnDoubleTap(onPress) };',
    );
  });

  it('keeps main’s keys after the window settles with TalkBack off, on the phone and the tablet (lead, PR #2098)', () => {
    const walk = read('CreateWalkWindow.tsx');

    expect(walk).toMatch(
      /if \(talkBack \|\| !shown \|\| opening\.walk\.asking\) return;\s+const wait = setTimeout\(\(\) => \{\s+if \(opening\.focus === 'search'\) search\.current\?\.focus\(\);\s+else if \(opening\.focus === 'name'\) field\.current\?\.focus\(\);\s+else moveScreenReaderFocus\(question\.current\);\s+\}, SETTLED_MS\);/,
    );
    expect(walk).toContain(
      'const arriving = reduced ? 0 : phone ? WINDOW_ARRIVES_MS : tokens.motionBase;',
    );
  });
});

describe('an anchored menu starts TalkBack on its first row (sc-52641)', () => {
  const read = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8');
  const overlays = read('SummaryOverlays.tsx');

  it('hides the menu on Android from when its window is up until it has arrived', () => {
    expect(overlays).toMatch(
      /useUnnamedWindow\(\s*Platform\.OS === 'android' && first != null,\s*onScreen,\s*null,\s*reduced \? 0 : WINDOW_ARRIVES_MS,?\s*\)/,
    );
    expect(overlays).toContain('onShow={() => setOnScreen(true)}');
    expect(overlays).toMatch(/<MenuLayer\s+\{\.\.\.menu\}\s+hidden=\{arriving\}/);
    expect(overlays).toContain("const reach = hidden ? 'no-hide-descendants' : 'auto';");
    expect(overlays.match(/importantForAccessibility=\{reach\}/g)).toHaveLength(1);
  });

  it('keeps Close the menu out of reach until focus is on the first row, so TalkBack never reads it first (#53461)', () => {
    expect(overlays).toContain(
      "importantForAccessibility={outsideHidden ? 'no-hide-descendants' : reach}",
    );
    expect(overlays).toContain(
      "outsideHidden={Platform.OS === 'android' && first != null && !focused}",
    );
    expect(overlays).toContain('const reached = setTimeout(() => setFocused(true), SETTLED_MS);');
    expect(overlays).toContain('if (!landed && focused) setFocused(false);');
  });

  it('then moves TalkBack’s focus to its first row, on Android only', () => {
    expect(overlays).toContain('const landed = onScreen && first != null && !arriving;');
    expect(overlays).toMatch(
      /if \(!landed \|\| Platform\.OS !== 'android'\) return;\s*const wait = setTimeout\(\(\) => moveScreenReaderFocus\(first\.current\)\);/,
    );
  });

  it.each([
    ['SummaryOverlays.tsx', 'FilterMenu'],
    ['CalendarControls.tsx', 'ShowMenu'],
    ['EventGuests.tsx', 'FilterChoice'],
    ['EventsSearch.tsx', 'EventsFilterMenu'],
  ])('in %s, %s hands its first row to the menu', (file, menu) => {
    const text = read(file);
    const body = text.slice(text.indexOf(`function ${menu}`));
    const opened = body.slice(0, body.indexOf('</AnchoredMenu>'));

    expect(opened).toContain('const first = useRef<ViewInstance>(null);');
    const [tag = ''] = opened.match(/<AnchoredMenu\b[\s\S]*?(\n\s*>|\/>)/) ?? [];

    expect(tag).toContain('first={first}');
    expect(opened).toMatch(/ref=\{(index === 0 \? first : undefined|first)\}/);
  });
});

describe('going back up from a level of Events’ Filter (sc-53520)', () => {
  const search = readFileSync(join(import.meta.dirname, 'EventsSearch.tsx'), 'utf8');
  const menu = search.slice(search.indexOf('function EventsFilterMenu'));
  const body = menu.slice(0, menu.indexOf('</AnchoredMenu>'));

  it.each([
    ['type', 'first'],
    ['when', 'whenRow'],
    ['hosts', 'hostsRow'],
  ])('puts TalkBack’s focus back on the row the %s level came from', (level, row) => {
    expect(body).toContain(`onBack={() => back('${level}')}`);
    expect(body).toContain(`${level}: ${row}`);
    expect(body).toMatch(
      new RegExp(`ref=\\{${row}\\}[\\s\\S]*?testID="events\\.filter\\.${level}"`),
    );
  });

  it('moves it on Android only, once the menu’s rows are back', () => {
    expect(body).toMatch(
      /if \(Platform\.OS !== 'android' \|\| level !== 'top' \|\| cameFrom == null\) return;[\s\S]*?const wait = setTimeout\(\(\) => moveScreenReaderFocus\(row\.current\)\);/,
    );
  });

  it('forgets the level as the menu closes, so Android’s Back still hands focus to Filter', () => {
    expect(body).toMatch(/const close = \(\) => \{\s*setLevel\('top'\);\s*setCameFrom\(null\);/);
  });
});

describe('the country list’s sticky heading (sc-101592)', () => {
  const steps = readFileSync(join(import.meta.dirname, 'CreateWalkSteps.tsx'), 'utf8');

  it('pins the same index whether searching or not, which threw addViewAt on Android', () => {
    expect(steps).toContain('const STICKY = [1];');
    expect(steps).toContain('stickyHeaderIndices={STICKY}');
    expect(steps).not.toMatch(/stickyHeaderIndices=\{(?!STICKY\})/);
  });

  it('keeps the heading first in the items, searching or not', () => {
    expect(steps).toMatch(/const items: readonly Item\[\] = \[\s*HEADING,\s*\.\.\.shown\.map/);
  });
});
