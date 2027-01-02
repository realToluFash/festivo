import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { describe, expect, it } from 'vitest';

// The kit only holds if screens cannot quietly go around it, so its rules are read from the source.
const KIT_STYLES = [
  'cta',
  'ctaOff',
  'ctaBusy',
  'input',
  'inputWrong',
  'inputWithReveal',
  'reveal',
  'code',
  'fieldError',
  'mark',
  'footnote',
  'footnoteAction',
  'card',
  'brandRow',
  'phoneContent',
  'portraitContent',
  'landscapeContent',
];
const SHELL_READERS = ['/settingsShell.ts', '/Summary.tsx'];
const KIT_FIELDS = ['TextField', 'UnitField', 'PasswordField', 'CodeField'];

describe('nothing loads react-native whole at run time', () => {
  it("in no import('react-native') in the app", () => {
    const offenders = sources(['src', 'app'])
      .filter(({ text }) => /import\(\s*['"]react-native['"]\s*\)/u.test(text))
      .map(({ path }) => path);

    expect(
      offenders,
      'Its namespace copy reads PushNotificationIOS, which throws in Expo Go: import the name statically, from a module loaded lazily if need be (src/devReload.ts).',
    ).toEqual([]);
  });
});

describe('a picked photo is read through pickedBytes (sc-53493)', () => {
  it('in no .blob() in the app', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      text
        .split('\n')
        .map((line, index) => ({ line: index + 1, code: line.trim() }))
        .filter(({ code }) => !/^(\/\/|\/\*|\*)/u.test(code) && /\.blob\(\)/u.test(code))
        .map(({ line }) => `${path}:${line}`),
    );

    expect(
      offenders,
      'A fetch(uri).blob() reaches an Android PUT as the text `File not found`: read the file with pickedBytes from src/kit/pickedBytes.ts.',
    ).toEqual([]);
  });
});

describe('a product part reads the shell only where the shell is mounted', () => {
  it('in no component outside the Settings parts', () => {
    const offenders = sources(['src/components'])
      .filter(
        ({ path, text }) =>
          !SHELL_READERS.some((name) => path.endsWith(name)) && /\buseShell\(\)/u.test(text),
      )
      .map(({ path }) => path);

    expect(
      offenders,
      'useShell() throws outside Settings (sc-48600): read useShellLayout() from src/components/settingsShell.ts.',
    ).toEqual([]);
  });
});

describe("every TextInput starts from the kit's defaults", () => {
  it('in every TextInput in the app', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      selfClosing('TextInput', text)
        .filter((tag) => !startsFromKitDefaults(tag.markup))
        .map((tag) => `${path}:${tag.line}`),
    );

    expect(
      offenders,
      'Spread fieldDefaults(), codeProps() or passwordProps() from src/kit/fields.ts.',
    ).toEqual([]);
  });

  it('notices a TextInput that sets its own props instead', () => {
    expect(
      selfClosing('TextInput', '<TextInput\n  style={styles.input}\n/>').filter(
        (tag) => !startsFromKitDefaults(tag.markup),
      ),
    ).toHaveLength(1);
    expect(selfClosing('TextInput', 'const input = useRef<TextInputInstance>(null);')).toHaveLength(
      0,
    );
    expect(
      selfClosing('TextInput', '<TextInput {...fieldDefaults(Platform.OS)} style={x} />').filter(
        (tag) => !startsFromKitDefaults(tag.markup),
      ),
    ).toHaveLength(0);
  });
});

describe('the account cards share one frame', () => {
  it('draws the card frame only in cardFrame.ts', () => {
    const offenders = sources(['src', 'app'])
      .filter(({ path }) => !path.endsWith('cardFrame.ts'))
      .filter(({ text }) => /padding: tokens\.space3xl, maxWidth: 640\b/u.test(text))
      .map(({ path }) => path);

    expect(offenders, 'Use cardFrame(kind) from src/components/cardFrame.ts.').toEqual([]);
  });
});

describe('a field shows focus on its own edge, drawn only in Field.tsx (sc-28849)', () => {
  it('in every source', () => {
    const offenders = sources(['src', 'app'])
      .filter(({ path }) => !path.endsWith('components/Field.tsx'))
      .filter(({ text }) => drawsFocusEdge(text))
      .map(({ path }) => path);

    expect(
      offenders,
      'Use focusEdge() or <FocusEdge /> from src/components/Field.tsx; no outline ring.',
    ).toEqual([]);
  });

  it('notices an outline ring and an overlay of its own', () => {
    expect(drawsFocusEdge('focused: { outlineWidth: 2, outlineColor: tokens.colorAccent },')).toBe(
      true,
    );
    expect(
      drawsFocusEdge(
        "ring: {\n  position: 'absolute',\n  top: -1,\n  borderWidth: 2,\n  borderColor: tokens.colorAccent,\n},",
      ),
    ).toBe(true);
    expect(drawsFocusEdge('ringOn: { borderWidth: 2, borderColor: tokens.colorAccent },')).toBe(
      false,
    );
  });
});

describe('screen reader focus moves on both platforms', () => {
  it('is moved only in screenReaderFocus.ts', () => {
    const offenders = sources(['src', 'app'])
      .filter(({ path }) => !path.endsWith('/screenReaderFocus.ts'))
      .filter(({ text }) => movesFocus(text))
      .map(({ path }) => path);

    expect(
      offenders,
      'Use moveScreenReaderFocus(view) from src/components/screenReaderFocus.ts.',
    ).toEqual([]);
  });

  it('notices a screen that moves focus itself', () => {
    expect(movesFocus('if (node != null) AccessibilityInfo.setAccessibilityFocus(node);')).toBe(
      true,
    );
    expect(movesFocus("AccessibilityInfo.sendAccessibilityEvent(view, 'focus');")).toBe(true);
    expect(movesFocus('moveScreenReaderFocus(ref.current);')).toBe(false);
  });
});

describe('a message is read out on both platforms', () => {
  // VoiceOver has no live region, and Fabric flattens away a layout-only View along with its live region, so a message marked with one can be silent (sc-10955).
  it('is marked only in ReadOut.tsx', () => {
    const offenders = sources(['src', 'app'])
      .filter(({ path }) => !path.endsWith('/ReadOut.tsx'))
      .filter(({ text }) => readsOut(text))
      .map(({ path }) => path);

    expect(
      offenders,
      'Use ReadOut, useReadOut or readOut from src/components/ReadOut.tsx.',
    ).toEqual([]);
  });

  it('notices a screen that marks a message itself', () => {
    expect(readsOut('<View accessibilityLiveRegion="polite">')).toBe(true);
    expect(readsOut('<Text style={styles.error} aria-live="polite">')).toBe(true);
    expect(readsOut('AccessibilityInfo.announceForAccessibility(words);')).toBe(true);
    expect(readsOut('<ReadOut words={saved}>')).toBe(false);
  });
});

describe('a screen reader skips the initials beside a name', () => {
  it('on both platforms, in every tile in the app', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      [...text.matchAll(/<Initials\b/gu)]
        .filter(
          (match) => !hiddenTile(text.slice(text.lastIndexOf('<View', match.index), match.index)),
        )
        .map((match) => `${path}:${text.slice(0, match.index).split('\n').length}`),
    );

    expect(offenders).toEqual([]);
  });

  it('draws them only through Initials.tsx', () => {
    const offenders = sources(['src', 'app'])
      .filter(({ path }) => !path.endsWith('/Initials.tsx'))
      .filter(({ text }) => /\{initials\(/u.test(text))
      .map(({ path }) => path);

    expect(offenders, 'Use <Initials name={…} /> from src/components/Initials.tsx.').toEqual([]);
  });

  it('whose text iOS cannot report', () => {
    const tags = sources(['src'])
      .filter(({ path }) => path.endsWith('/Initials.tsx'))
      .flatMap(({ text }) => textTags(text).map(({ markup }) => markup));

    expect(tags).toHaveLength(1);
    expect(tags.filter((markup) => !unreportable(markup) || !hidesItself(markup))).toEqual([]);
  });

  it('notices a tile Text that leaves its hiding to the View around it', () => {
    expect(
      hidesItself(
        '<Text {...rest} accessible={false} accessibilityElementsHidden importantForAccessibility="no">',
      ),
    ).toBe(true);
    expect(hidesItself('<Text {...rest} accessible={false} importantForAccessibility="no">')).toBe(
      false,
    );
    expect(hidesItself('<Text {...rest} accessible={false} accessibilityElementsHidden>')).toBe(
      false,
    );
    expect(
      hidesItself(
        '<Text accessibilityElementsHidden importantForAccessibility="no" {...rest} accessible={false}>',
      ),
    ).toBe(false);
  });

  it('notices a tile Android still reads', () => {
    expect(
      hiddenTile('<View accessibilityElementsHidden importantForAccessibility="no"><Text>'),
    ).toBe(false);
    expect(hiddenTile('<View style={styles.tile}><Text>')).toBe(false);
    expect(
      hiddenTile(
        '<View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Text>',
      ),
    ).toBe(true);
  });
});

describe('a Text hidden from screen readers stays hidden on iOS', () => {
  // iOS asks a Text for its items by `accessible` alone, so hiding it some other way fails on some opens (sc-10712).
  it('in every Text marked hidden in the app, or inside a View marked hidden', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      hiddenTexts(text)
        .filter((tag) => !unreportable(tag.markup, tag.when))
        .map((tag) => `${path}:${tag.line}`),
    );

    expect(
      offenders,
      'Give it accessible={false}, or accessible={x ? false : undefined} when hidden by x, after any spread.',
    ).toEqual([]);
  });

  it('notices a Text hidden by the View around it, and only while that View is open', () => {
    expect(
      hiddenTexts(
        '<View accessibilityElementsHidden>\n  <View style={s}>\n    <Text>✓</Text>\n  </View>\n</View>',
      ).map((tag) => tag.line),
    ).toEqual([3]);
    expect(
      hiddenTexts(
        '<View accessibilityElementsHidden>\n  <View style={s} />\n  <Text accessible={false}>✓</Text>\n</View>\n<Text>Saved</Text>',
      ).map((tag) => tag.line),
    ).toEqual([3]);
    expect(
      hiddenTexts('<Text accessibilityElementsHidden>✓</Text>').map((tag) => tag.line),
    ).toEqual([1]);
    expect(
      hiddenTexts('<View {...hidden}>\n  <Text>Zone</Text>\n</View>\n<Text>Saved</Text>'),
    ).toMatchObject([{ line: 2, when: 'closing' }]);
    expect(
      hiddenTexts('<View style={s} {...savedHidden}>\n  <Text>Zone</Text>\n</View>'),
    ).toMatchObject([{ line: 2, when: 'savedClosing' }]);
    expect(
      hiddenTexts(
        '<View {...hidden}>\n  <View {...stepHidden(busy)}>\n    <Text>Zone</Text>\n  </View>\n</View>',
      ),
    ).toMatchObject([{ line: 3, when: 'busy' }]);
    expect(hiddenTexts('<View {...fieldHidden}>\n  <Text>Zone</Text>\n</View>')).toMatchObject([
      { line: 2, when: 'closing' },
    ]);
  });

  it('notices a Text that iOS can still report', () => {
    expect(unreportable('<Text {...rest} accessible={false}>')).toBe(true);
    expect(unreportable('<Text accessible={false} {...rest}>')).toBe(false);
    expect(
      unreportable(
        '<Text accessibilityElementsHidden={closing} accessible={closing ? false : undefined}>',
        'closing',
      ),
    ).toBe(true);
    expect(
      unreportable('<Text accessible={closing ? false : undefined} {...rest}>', 'closing'),
    ).toBe(false);
    expect(unreportable('<Text accessible={saving ? false : undefined}>', 'closing')).toBe(false);
    expect(unreportable('<Text accessible={closing ? false : undefined}>')).toBe(false);
    expect(
      unreportable('<Text accessibilityElementsHidden={closing} accessible={!closing}>', 'closing'),
    ).toBe(false);
    expect(unreportable('<Text accessible={closing}>')).toBe(false);
    expect(unreportable('<Text accessibilityElementsHidden importantForAccessibility="no">')).toBe(
      false,
    );
  });
});

describe('a screen reader reaches what is inside a button', () => {
  // iOS reads a Pressable as one item, so a button inside another is out of VoiceOver's reach (sc-10712).
  it('in every Pressable in the app', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      nestedPressables(text).map((line) => `${path}:${line}`),
    );

    expect(offenders, 'Make the outer press a sibling, not a parent.').toEqual([]);
  });

  it('notices a Pressable inside another', () => {
    expect(
      nestedPressables(
        '<Pressable onPress={() => close()}>\n  <Pressable onPress={x} />\n</Pressable>',
      ),
    ).toEqual([2]);
    expect(
      nestedPressables(
        '<Pressable onPress={x} />\n<Pressable style={a > b ? s : t}>\n</Pressable>',
      ),
    ).toEqual([]);
  });
});

describe("every dialog closes by VoiceOver's escape (sc-11063)", () => {
  // React Native's Modal leaves the two-finger scrub unanswered, so each dialog answers it itself.
  it('in every file that opens a Modal', () => {
    const offenders = sources(['src', 'app'])
      .filter(({ text }) => escapesAnswered(text) < modalsOpened(text))
      .map(({ path }) => path);

    expect(
      offenders,
      "Pass onAccessibilityEscape the dialog's own close, on a View with collapsable={false} or accessibilityViewIsModal.",
    ).toEqual([]);
  });

  it('notices a Modal nothing escapes', () => {
    expect(modalsOpened('<Modal visible={open}>\n  <View />\n</Modal>')).toBe(1);
    expect(escapesAnswered('<Modal visible={open}>\n  <View />\n</Modal>')).toBe(0);
    expect(modalsOpened("import { Modal, type TextInputInstance } from 'react-native';")).toBe(0);
  });

  // Fabric flattens a View that only lays out, and its escape goes with it.
  it('notices an escape on a View that flattens away', () => {
    expect(escapesAnswered('<View style={s} onAccessibilityEscape={() => close()}>')).toBe(0);
    expect(escapesAnswered('<View collapsable={false} onAccessibilityEscape={onClose}>')).toBe(1);
    expect(
      escapesAnswered('<View\n  accessibilityViewIsModal\n  onAccessibilityEscape={onClose}\n>'),
    ).toBe(1);
    expect(escapesAnswered('<View collapsable onAccessibilityEscape={onClose}>')).toBe(0);
  });
});

describe('every Modal hears Escape as Back on Android (sc-112028)', () => {
  // Android's Dialog closes itself on Escape before React Native's Modal hears it, so each window holds EscapeAsBack.
  it('in every file that opens a Modal', () => {
    const offenders = sources(['src', 'app'])
      .filter(({ text }) => escapesAsBack(text) < modalsOpened(text))
      .map(({ path }) => path);

    expect(offenders, 'Put <EscapeAsBack /> inside the Modal.').toEqual([]);
  });

  it('notices a Modal without it', () => {
    expect(escapesAsBack('<Modal visible={open}>\n  <View />\n</Modal>')).toBe(0);
    expect(escapesAsBack('<Modal visible={open}>\n  <EscapeAsBack />\n</Modal>')).toBe(1);
    expect(
      escapesAsBack(
        '<Modal visible={open}>\n  <EscapeAsBack backBeneath leaving={!open} />\n</Modal>',
      ),
    ).toBe(1);
    expect(
      escapesAsBack('<Modal visible={open}><EscapeAsBack><View /></EscapeAsBack></Modal>'),
    ).toBe(1);
  });
});

describe('every Modal stays under the update-required state (sc-22962)', () => {
  // A Modal is a window of its own, so only useModalOpen keeps it from covering the update-required screen.
  it('in every Modal in the app', () => {
    const offenders = sources(['src', 'app'])
      .filter(({ text }) => modalsLeftOpen(text) > 0)
      .map(({ path }) => path);

    expect(
      offenders,
      "Take the Modal's visible from useModalOpen in src/updateRequired.ts.",
    ).toEqual([]);
  });

  it('passes a Modal whose visible comes from useModalOpen', () => {
    expect(modalsLeftOpen('<Modal visible={useModalOpen(open)}>\n</Modal>')).toBe(0);
    expect(
      modalsLeftOpen('const shown = useModalOpen(open);\n<Modal visible={shown}>\n</Modal>'),
    ).toBe(0);
    expect(modalsLeftOpen("import { Modal, type TextInputInstance } from 'react-native';")).toBe(0);
  });

  it('passes a Modal whose turn for the window comes after useModalOpen', () => {
    expect(
      modalsLeftOpen(
        'const { shown, gone } = useWindowTurn(useModalOpen(open));\n<Modal visible={shown}>\n</Modal>',
      ),
    ).toBe(0);
    expect(
      modalsLeftOpen('const { shown } = useWindowTurn(open);\n<Modal visible={shown}>\n</Modal>'),
    ).toBe(1);
  });

  it('notices a Modal that shows over the update-required state', () => {
    expect(modalsLeftOpen('<Modal visible={open}>\n</Modal>')).toBe(1);
    expect(modalsLeftOpen('<Modal transparent>\n</Modal>')).toBe(1);
    expect(modalsLeftOpen('<Modal visible={useModalOpen(open) || forced}>\n</Modal>')).toBe(1);
    expect(
      modalsLeftOpen(
        'const shown = useModalOpen(open) || forced;\n<Modal visible={shown}>\n</Modal>',
      ),
    ).toBe(1);
    expect(
      modalsLeftOpen(
        'const shown = useModalOpen(open);\n<Modal visible={shown}>\n</Modal>\n<Modal visible={open}>\n</Modal>',
      ),
    ).toBe(1);
  });
});

describe('a label goes only where a screen reader lands', () => {
  // VoiceOver never reads a label on a plain View, and TalkBack makes it a stop of its own (sc-11419, sc-11564).
  it('in every View and ScrollView in the app', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      labelsNobodyLandsOn(text).map((line) => `${path}:${line}`),
    );

    expect(
      offenders,
      'Drop the label, or make the View accessible when it is one item to read.',
    ).toEqual([]);
  });

  it('notices a label on a View no screen reader lands on', () => {
    expect(labelsNobodyLandsOn("<View style={s} accessibilityLabel={t('a')}>")).toEqual([1]);
    expect(
      labelsNobodyLandsOn(
        "<View>\n  <ScrollView\n    nestedScrollEnabled\n    accessibilityLabel={t('a')}\n  >",
      ),
    ).toEqual([2]);
    expect(labelsNobodyLandsOn('<Animated.View aria-label={name} />')).toEqual([1]);
    expect(labelsNobodyLandsOn("<View accessible={false} accessibilityLabel={t('a')}>")).toEqual([
      1,
    ]);
    expect(labelsNobodyLandsOn("<View style={s} accessible accessibilityLabel={t('a')}>")).toEqual(
      [],
    );
    expect(labelsNobodyLandsOn("<View {...heardOnly()} accessibilityLabel={t('a')}>")).toEqual([]);
    expect(
      labelsNobodyLandsOn(
        "<ScrollView\n  onLayout={(e) => f(e)}\n  accessibilityLabel={t('a')}\n>",
      ),
    ).toEqual([1]);
  });
});

describe('a screen reader reaches each button in a group', () => {
  // iOS reads an accessible View as one item, as it reads a Pressable, so the buttons inside it are out of reach (sc-11563).
  it('in every accessible View in the app', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      pressablesInAccessibleViews(text).map((line) => `${path}:${line}`),
    );

    expect(offenders, 'Take `accessible` off the group, so each button is its own item.').toEqual(
      [],
    );
  });

  it('notices a Pressable inside an accessible View', () => {
    expect(
      pressablesInAccessibleViews(
        '<View accessible accessibilityRole="radiogroup">\n  <Pressable onPress={x} />\n</View>',
      ),
    ).toEqual([2]);
    expect(
      pressablesInAccessibleViews(
        '<View accessible={shown}>\n  <Text>{words}</Text>\n  <Pressable onPress={x} />\n</View>',
      ),
    ).toEqual([3]);
    expect(
      pressablesInAccessibleViews('<View {...heardOnly()}>\n  <Pressable onPress={x} />\n</View>'),
    ).toEqual([2]);
    expect(
      pressablesInAccessibleViews(
        '<HeardAsOne said={words}>\n  <View>\n  </View>\n  <Pressable onPress={x} />\n</HeardAsOne>\n<Pressable onPress={x} />',
      ),
    ).toEqual([4]);
    expect(
      pressablesInAccessibleViews(
        '<View accessible />\n<View style={a > b ? s : t}>\n  <Pressable onPress={x} />\n</View>',
      ),
    ).toEqual([]);
    expect(
      pressablesInAccessibleViews(
        '<View accessible={false}>\n  <View>\n  </View>\n  <Pressable onPress={x} />\n</View>',
      ),
    ).toEqual([]);
  });
});

describe('a field that hides its selection hides its handles too (sc-80268)', () => {
  it('in every TextInput with a transparent selection, on Android where the kit gives the handles ink', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      selfClosing('TextInput', text)
        .filter(({ markup }) => markup.includes('selectionColor="transparent"'))
        .filter(({ markup }) => !markup.includes('selectionHandleColor="transparent"'))
        .map(({ line }) => `${path}:${line}`),
    );

    expect(offenders).toEqual([]);
  });
});

describe('a field is read by the name it shows', () => {
  // sc-11238: a label chosen once for the eye and once for the reader drifted apart (WCAG 2.5.3, Label in Name).
  // sc-11297: three fields in Ownership and leaving had no name, and TalkBack read each as "Edit box".
  it('in every TextField, PasswordField and CodeField in the app, which has a name', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      KIT_FIELDS.flatMap((name) =>
        selfClosing(name, text)
          .filter((tag) => !named(tag.markup))
          .map((tag) => `${path}:${tag.line}`),
      ),
    );

    expect(offenders, 'Give the field accessibilityLabel, its shown label.').toEqual([]);
  });

  it('notices a field with no name', () => {
    expect(named('<TextField\n  value={name}\n  testID="delete.name"\n')).toBe(false);
    expect(named('<CodeField {...sharedInput} ')).toBe(false);
    expect(named("<PasswordField\n  accessibilityLabel={t('leave.password')}\n")).toBe(true);
  });

  it('in every Field in the app', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      fieldsReadByAnotherName(text).map((line) => `${path}:${line}`),
    );

    expect(offenders, 'Give the control the accessibilityLabel its Field shows.').toEqual([]);
  });

  it('notices a field read by another name', () => {
    expect(
      fieldsReadByAnotherName(
        "<Field label={t('a')}>\n  <CodeField accessibilityLabel={t('b')} />\n</Field>",
      ),
    ).toEqual([1]);
    expect(
      fieldsReadByAnotherName(
        "<Field label={t(x ? 'a' : 'b')} error={e}>\n  <CodeField accessibilityLabel={t(x ? 'a' : 'b')} />\n</Field>",
      ),
    ).toEqual([]);
    expect(
      fieldsReadByAnotherName(
        "<Field\n  label={t(\n    x ? 'a' : 'b',\n  )}\n>\n  <CodeField\n    accessibilityLabel={t(\n      x ? 'a' : 'b',\n    )}\n  />\n</Field>",
      ),
    ).toEqual([]);
    expect(
      fieldsReadByAnotherName("<Field label={t('a')}>\n  <TextField value={v} />\n</Field>"),
    ).toEqual([]);
  });
});

describe('every text field is named through fieldName (sc-17333)', () => {
  // TalkBack reads a content description in place of what the field holds, and says it again on every key.
  it('in every TextInput in the app', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      inputsNamedAnotherWay(text).map((line) => `${path}:${line}`),
    );

    expect(offenders, 'Spread fieldName(...) after the props the TextInput is given.').toEqual([]);
  });

  it('notices a TextInput named another way', () => {
    expect(
      inputsNamedAnotherWay(
        '<TextInput\n  {...rest}\n  {...fieldName(Platform.OS, rest.accessibilityLabel, { labelID })}\n/>',
      ),
    ).toEqual([]);
    expect(
      inputsNamedAnotherWay(
        '<TextInput\n  {...rest}\n  {...refusedField(refused, rest, labelID)}\n/>',
      ),
    ).toEqual([]);
    expect(inputsNamedAnotherWay("<TextInput\n  accessibilityLabel={t('a')}\n/>")).toEqual([1]);
    expect(
      inputsNamedAnotherWay(
        '<TextInput\n  {...fieldName(Platform.OS, a, {})}\n  accessibilityValue={{ text: v }}\n/>',
      ),
    ).toEqual([1]);
  });
});

describe('a refused control says why, wherever it takes the red edge (sc-31323)', () => {
  // A control is read as invalid by its line, so one given the red edge without the line is refused in silence. The design demos say it beside the field instead.
  it('in every InsideField and picker in the app', () => {
    const offenders = sources(['src', 'app'])
      .filter(({ path }) => !path.includes('/demo/'))
      .flatMap(({ path, text }) => refusedInSilence(text).map((line) => `${path}:${line}`));

    expect(
      offenders,
      'Pass line= beside state= or wrong=, or set the picker inside a <Field error={…}>.',
    ).toEqual([]);
  });

  it('notices a red edge given without its line', () => {
    expect(refusedInSilence("<InsideField\n  label={t('a')}\n  state={s}\n/>")).toEqual([1]);
    expect(refusedInSilence('<InsideField state={s} line={error} />')).toEqual([]);
    expect(refusedInSilence('<InsideField label={a} />')).toEqual([]);
    expect(refusedInSilence('<CountryPicker\n  wrong={bad}\n/>')).toEqual([1]);
    expect(refusedInSilence('<ListPicker wrong={bad} line={error} />')).toEqual([]);
    expect(
      refusedInSilence('<Field label={a} error={e}>\n  <ListPicker wrong={bad} />\n</Field>'),
    ).toEqual([]);
    expect(refusedInSilence('<Field label={a}>\n  <ListPicker wrong={bad} />\n</Field>')).toEqual([
      2,
    ]);
    expect(
      refusedInSilence(
        '<Field label={a} error={e}>\n  <View />\n</Field>\n<CountryPicker wrong={bad} />',
      ),
    ).toEqual([4]);
  });
});

describe('a field hands its children the id its label shows under (sc-17333)', () => {
  // On Android a TextField is named only by this id; without it, fieldName falls back to a content description.
  it('in Field', () => {
    expect(
      labelLinkBroken(readFileSync(join('src', 'components', 'Field.tsx'), 'utf8')),
      'Give the label Text nativeID={labelID} and wrap the children in <FieldLabel value={labelID}>.',
    ).toBe(false);
  });

  it('notices a label and a provider that name different ids', () => {
    const shown = '<Text weight="semibold" nativeID={labelID}>\n  {label}\n</Text>';
    expect(labelLinkBroken(`${shown}\n<FieldLabel value={labelID}>{children}</FieldLabel>`)).toBe(
      false,
    );
    expect(labelLinkBroken(`${shown}\n<FieldLabel value={otherID}>{children}</FieldLabel>`)).toBe(
      true,
    );
    expect(
      labelLinkBroken(
        `${shown}\n<FieldLabel value={{ labelID, line: error, nameID }}>{children}</FieldLabel>`,
      ),
    ).toBe(false);
    expect(labelLinkBroken(`<Text>\n  {label}\n</Text>\n{children}`)).toBe(true);
  });
});

describe('changing the layout keeps the form', () => {
  // A frame that returns a different tree per layout remounts the form, and a rotation throws away what was typed.
  it('is one tree at every size in AuthFrame', () => {
    const frame = sources(['src/components']).find(({ path }) => path.endsWith('AuthFrame.tsx'));

    expect(frame, 'AuthFrame.tsx').toBeDefined();
    expect(frame?.text.match(/<Screen\b/gu)?.length, 'one <Screen>, not one per layout').toBe(1);
  });
});

describe('the app runs on Hermes', () => {
  // Hermes lacks these: a screen that calls one without its polyfill crashes on open (sc-509 QA, #1113).
  const POLYFILLED = { ListFormat: 'intl-listformat', DisplayNames: 'intl-displaynames' } as const;

  it('polyfills every Intl API it calls that Hermes lacks', () => {
    const polyfills = readFileSync(join(import.meta.dirname, 'intl.ts'), 'utf8');
    const missing = Object.entries(POLYFILLED).filter(
      ([api, pkg]) =>
        sources(['src', 'app']).some(({ text }) => text.includes(`Intl.${api}`)) &&
        !polyfills.includes(`@formatjs/${pkg}/polyfill.js`),
    );

    expect(missing.map(([api]) => api)).toEqual([]);
  });
});

describe('a field that takes a recovery code gets the full keyboard', () => {
  // sc-124 QA #1616: these fields fell back to the number pad, and a recovery code has letters and a hyphen.
  // Every proof, Sign out everywhere else among them, takes ConfirmScreen's.
  const RECOVERY_CODE_FIELDS = ['${testID}.code'];

  it.each(RECOVERY_CODE_FIELDS)('%s', (testID) => {
    const fields = sources(['src', 'app']).flatMap(({ text }) =>
      selfClosing('CodeField', text).filter(
        (tag) =>
          tag.markup.includes(`testID="${testID}"`) ||
          tag.markup.includes(`testID={\`${testID}\`}`),
      ),
    );

    expect(fields, `one CodeField with testID "${testID}"`).toHaveLength(1);
    expect(takesRecoveryCode(fields[0]?.markup ?? '')).toBe(true);
  });

  it('notices a CodeField that leaves it out', () => {
    expect(takesRecoveryCode('<CodeField\n  wrong={false}\n  testID="ways.code"\n')).toBe(false);
    expect(takesRecoveryCode('<CodeField takesRecoveryCode={false} testID="ways.code" ')).toBe(
      false,
    );
    expect(takesRecoveryCode('<CodeField\n  takesRecoveryCode\n  testID="ways.code"\n')).toBe(true);
  });
});

describe('a way back in Two-factor authentication is off while its request runs (sc-12537)', () => {
  it('on Cancel in Set up two-factor, which waits while the code is checked', () => {
    const text = readFileSync(join('src', 'components', 'SecurityTwoFactor.tsx'), 'utf8');
    const start = text.lastIndexOf('<FocusedScreen');
    const screen = text.slice(start, tagEnd(text, start));

    expect(propValue(screen, 'waits')).toBe('{checking}');
  });
});

describe('a text action keeps its consequence line while it checks (sc-120407)', () => {
  it('lays the checking line over the consequence, unseen and unread', () => {
    const text = readFileSync(join('src', 'components', 'SummaryRows.tsx'), 'utf8');
    const start = text.indexOf('export function TextAction(');
    const body = text.slice(start, text.indexOf('\n}\n', start));

    expect(body).toContain('consequenceCell(consequence, checking)');
    expect(body).toContain('<View style={cellBoxes.shared}>');
    expect(body).toMatch(
      /importantForAccessibility="no-hide-descendants"\s*>\s*<View style=\{cellBoxes\.unseen\}>\{line\(under\.words, under\.seen\)\}<\/View>/u,
    );
    expect(body).toContain('<View style={[cellBoxes.layer, cellBoxes.over]}>');
    expect(body).toContain('{line(over.words)}');
  });
});

describe('the ten recovery codes show in their own screen (sc-23282)', () => {
  it('with the codes and Finish inside it', () => {
    const text = readFileSync(join('src', 'components', 'SecurityTwoFactor.tsx'), 'utf8');
    const start = text.indexOf('<FocusedScreen');
    const screen = text.slice(start, text.indexOf('</FocusedScreen>', start));

    expect(screen).toContain("testID: 'security.codes.finish'");
    expect(screen).toContain('<CodesBody');
    expect(text.match(/<CodesBody\b/gu)).toHaveLength(1);
  });
});

describe('every field reports its focus to the lift (sc-29076)', () => {
  // An InsideField that never reported left every step's dock at `group: 0`, unseen until tablet landscape.
  const REPORTED_ELSEWHERE = {
    'src/components/PasswordField.tsx': 'rendered inside a Field, which reports',
    'src/components/ListPicker.tsx': 'rendered inside a Field, which reports',
  };

  it('in every component that renders a TextInput', () => {
    const offenders = sources(['src', 'app'])
      .filter(({ text }) => selfClosing('TextInput', text).length > 0)
      .filter(({ text }) => !/<Field\b|fieldFocused\(|useFocusedFieldWatch\(/u.test(text))
      .map(({ path }) => path.replace(/^.*\/apps\/mobile\//u, ''))
      .filter((path) => !(path in REPORTED_ELSEWHERE));

    expect(
      offenders,
      'Render the TextInput inside <Field>, or report its focus with useFocusedFieldWatch.',
    ).toEqual([]);
  });

  it('in every component taking useFocusedFieldWatch, spread on the View it watches', () => {
    const watching = sources(['src', 'app']).filter(({ text }) =>
      /=\s*useFocusedFieldWatch\(/u.test(text),
    );
    const offenders = watching
      .filter(({ text }) => {
        const ref = /const (\w+) = useFocusedFieldWatch\((\w+)\);/u.exec(text);

        return (
          !ref ||
          !new RegExp(`<View\\s+ref=\\{${ref[2]}\\}\\s+\\{\\.\\.\\.${ref[1]}\\}`, 'u').test(text)
        );
      })
      .map(({ path }) => path.replace(/^.*\/apps\/mobile\//u, ''));

    expect(watching.map(({ path }) => path.replace(/^.*\/apps\/mobile\//u, ''))).toEqual(
      expect.arrayContaining(['src/components/EventField.tsx', 'src/components/Field.tsx']),
    );
    expect(
      offenders,
      'Spread what useFocusedFieldWatch returns on the View its ref holds.',
    ).toEqual([]);
  });
});

describe('a shown password hides again on a send, a screen left and the app sent away (sc-79989)', () => {
  it('in every component that can show a password', () => {
    const offenders = sources(['src', 'app'])
      .filter(({ text }) => /(?:\.|&\s*)passwordProps\(/u.test(text))
      .filter(({ text }) => !/=\s*useRevealed\(/u.test(text))
      .map(({ path }) => path.replace(/^.*\/apps\/mobile\//u, ''));

    expect(offenders, 'Take what is shown from useRevealed in src/components/Field.tsx.').toEqual(
      [],
    );
  });
});

describe('a button or link taking keyboard focus moves on from the landing toast (sc-41296)', () => {
  const pressables = (file: string) => {
    const text = readFileSync(join(__dirname, file), 'utf8');

    return [...text.matchAll(/<(?:Pressable|PressFade)\b/gu)].map((tag) =>
      text.slice(tag.index, tagEnd(text, tag.index)),
    );
  };
  const tellsControlTaken = (markup: string) =>
    ['{controlTaken}', '{controlTakenThen(onFocus)}'].includes(propValue(markup, 'onFocus') ?? '');

  it("in every one of the kit's buttons, a notice's link and the step's top bar", () => {
    const kit = [
      ...pressables('components/Buttons.tsx'),
      ...pressables('components/Notice.tsx'),
      ...pressables('steps/StepScreen.tsx'),
    ];

    expect(kit.length).toBeGreaterThan(0);
    expect(kit.filter((markup) => !tellsControlTaken(markup))).toEqual([]);
  });

  it("but not in the toast's own Close", () => {
    expect(pressables('components/Toast.tsx').filter(tellsControlTaken)).toEqual([]);
  });
});

describe("React Native's view reports keyboard focus only on tvOS (sc-41330)", () => {
  // modules/keyboard-focus defines these methods on iOS (sc-164484 added Tab's round); an upgrade that defines one there too leaves two, and either may run.
  it('in RCTViewComponentView.mm', () => {
    const view = join(
      dirname(createRequire(import.meta.url).resolve('react-native/package.json')),
      'React/Fabric/Mounting/ComponentViews/View/RCTViewComponentView.mm',
    );

    expect(
      focusOutsideTv(readFileSync(view, 'utf8')),
      'React Native now reports focus on iOS itself: drop modules/keyboard-focus, or reconcile the two.',
    ).toEqual([]);
  });

  it('notices the method outside its #if TARGET_OS_TV block', () => {
    const method = '- (void)didUpdateFocusInContext:(UIFocusUpdateContext *)context\n{\n}\n';

    expect(focusOutsideTv(`#if TARGET_OS_TV\n${method}#endif\n`)).toEqual([]);
    expect(focusOutsideTv(`#if !TARGET_OS_TV\n${method}#endif\n`)).toEqual([2]);
    expect(focusOutsideTv(`#if TARGET_OS_TV\n#else\n${method}#endif\n`)).toEqual([3]);
    expect(focusOutsideTv(`#if !TARGET_OS_TV\n#else\n${method}#endif\n`)).toEqual([]);
    expect(focusOutsideTv(`#ifdef FOO\n#else\n${method}#endif\n`)).toEqual([3]);
    expect(focusOutsideTv(method)).toEqual([1]);
    expect(
      focusOutsideTv('- (BOOL)shouldUpdateFocusInContext:(UIFocusUpdateContext *)context\n'),
    ).toEqual([1]);
  });
});

describe('Your organisation mounts once it knows whether it lists invitations (sc-41296)', () => {
  it('so Organisation name never takes focus on a step that then drops it', () => {
    const text = readFileSync(join('app', 'complete-profile.tsx'), 'utf8');
    const waits = text.indexOf('if (!loaded.read || !offersRead) {');

    expect(waits).toBeGreaterThan(0);
    expect(waits).toBeLessThan(text.indexOf('<StepScreen nav={nav} foot={foot}>'));
  });
});

describe('a step still reading is not a landing the landing toast is said over (sc-87539)', () => {
  it('Your organisation waits as waiting', () => {
    const text = readFileSync(join('app', 'complete-profile.tsx'), 'utf8');
    const waits = text.indexOf('if (!loaded.read || !offersRead) {');

    expect(text.indexOf('<StepScreen nav={nav} waiting>', waits)).toBe(
      text.indexOf('<StepScreen', waits),
    );
  });

  it('StepScreen registers the step only once it is no longer waiting', () => {
    const text = readFileSync(join('src', 'steps', 'StepScreen.tsx'), 'utf8');
    const holds = text.indexOf('if (waiting) return undefined;');

    expect(holds).toBeGreaterThan(0);
    expect(holds).toBeLessThan(text.indexOf('const step = stepShown();'));
  });
});

describe('a step lifts inside its own StepScreen (sc-29069)', () => {
  it('in every component that renders a StepScreen', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      text
        .split(/^(?=(?:export )?(?:default )?function )/mu)
        .filter((component) => component.includes('<StepScreen') && liftsHere(component))
        .map(() => path.replace(/^.*\/apps\/mobile\//u, '')),
    );

    expect(
      offenders,
      'useAboveKeyboard above the StepScreen finds no scroll: use <AboveKeyboardView>.',
    ).toEqual([]);
  });

  it('notices a hook called beside the StepScreen it renders', () => {
    expect(liftsHere('const group = useAboveKeyboard();\nreturn <StepScreen />;')).toBe(true);
    expect(liftsHere('return <StepScreen><AboveKeyboardView /></StepScreen>;')).toBe(false);
  });
});

function liftsHere(component: string): boolean {
  return /\buseAboveKeyboard\(/u.test(component);
}

const FOCUS_THROUGH =
  'A refusal focuses through focusChecked or focusRefused: focus() skips a field Android left focused with the keys hidden.';

const linesOf = (file: string, text: string) =>
  text.split('\n').map((line, index) => ({ line, index, at: `${file}:${index + 1}` }));

// A full code moving on to the next one is return's move: the next field is not focused, so focus() cannot skip it.
function movesOn(line: string, above: string | undefined): boolean {
  const move = /^if \(field === '(\w+)'[^)]*\) \w+\.(\w+)\.current\?\.focus\(\);$/u.exec(
    line.trim(),
  );

  return above?.trim() === 'onFull={() => {' && move != null && move[1] !== move[2];
}

const bareFocus = (file: string, text: string) =>
  linesOf(file, text)
    .filter(({ line }) => /\.current\?\.focus\(\)/u.test(line))
    .filter(({ line }) => !/onSubmitEditing=|\? void submit\(\) :/u.test(line))
    .filter(({ line, index }) => !movesOn(line, text.split('\n')[index - 1]))
    .map(({ at }) => at);

const keysDropped = (file: string, text: string) =>
  linesOf(file, text).filter(({ line }) =>
    /Keyboard\.dismiss\(|putKeysAway\(|\.current\?\.blur\(\)/u.test(line),
  );

describe('a refused submit leaves the keyboard as it was, unless dropsKeysAfter says the name cannot fix it', () => {
  // sc-9471: a field disabled while saving lost its focus, so a server refusal closed the keyboard and a client one did not.
  // sc-20208: Confirm it's you, Sign out everywhere else and Two-factor.
  // sc-20209 carries it to adding and checking an address or a number, and to A few details. sc-20210: the signed-out forms.
  const HELD_FORMS = [
    'src/components/AccountConfirm.tsx',
    'src/components/SecurityPassword.tsx',
    'src/components/AccountName.tsx',
    'src/components/AccountZone.tsx',
    'src/components/SecurityTwoFactor.tsx',
    'src/components/SecondFactorStep.tsx',
    'src/steps/TwoFactorStep.tsx',
    'src/components/OrganisationDetails.tsx',
    'src/components/OrganisationJoining.tsx',
    'src/components/OrganisationOwnership.tsx',
    'src/components/AccountAdd.tsx',
    'src/components/AccountConfirm.tsx',
    'src/components/AccountVerify.tsx',
    'src/components/CodeForm.tsx',
    'src/components/PhoneEntry.tsx',
    'app/phone.tsx',
    'app/complete-profile.tsx',
    'app/verify-email.tsx',
    'app/verify-phone.tsx',
    'app/(sign-in)/sign-in.tsx',
    'app/register.tsx',
    'app/(sign-in)/forgot-password.tsx',
    'app/reset-password.tsx',
    'app/lost-two-factor.tsx',
  ];

  it.each(HELD_FORMS)('%s holds its fields rather than disabling them', (file) => {
    const text = readFileSync(join(...file.split('/')), 'utf8');
    const fields = [...KIT_FIELDS, 'PhoneEntry', 'CodeForm', 'InsideField', 'CodeBoxes'].flatMap(
      (name) => selfClosing(name, text),
    );

    expect(fields.length, `fields in ${file}`).toBeGreaterThan(0);
    expect(
      fields
        .filter((tag) => /\beditable=/u.test(tag.markup))
        // A field nobody types in, such as Sign in's address beside the provider buttons, is read-only from the start.
        .filter(
          (tag) => !tag.markup.includes('editable={false}') || tag.markup.includes('onChangeText='),
        )
        .map((tag) => `${file}:${tag.line}`),
      'Pass submitting={saving}: editable={false} drops the focus and the keyboard.',
    ).toEqual([]);
    expect(text, 'Pass submitting: editable: false drops the focus and the keyboard.').not.toMatch(
      /\beditable:/u,
    );
    expect(
      fields
        .filter((tag) => /\bonSubmitEditing=/u.test(tag.markup))
        .filter((tag) => !/onSubmitEditing=\{\(\) => \w+\.current\?\.focus\(\)\}/u.test(tag.markup))
        .filter((tag) => !tag.markup.includes('submitBehavior="submit"'))
        .map((tag) => `${file}:${tag.line}`),
      'A field that submits the form keeps its focus on return.',
    ).toEqual([]);
    expect(
      !text.includes('onSubmitEditing:') || text.includes("submitBehavior: 'submit'"),
      'Props that submit the form on return keep its focus.',
    ).toBe(true);
    expect(bareFocus(file, text), FOCUS_THROUGH).toEqual([]);
    expect(
      keysDropped(file, text)
        .filter(({ line }) => !line.includes('dropsKeysAfter('))
        .filter(({ line }) => line.trim() !== 'useEffect(() => putKeysAway(), []);'),
      'Drop the keys only through dropsKeysAfter, or as a step a success opens mounts: sc-9442 is the one exception to sc-9471.',
    ).toEqual([]);
  });

  it.each([
    ['OrganisationDetails.tsx', 'if (refused != null) focusRefused', '}, [refused]);'],
    ['OrganisationJoining.tsx', '} catch (refusal) {', '} finally {'],
  ])('%s focuses a field a server refusal names without raising the keys', (file, from, to) => {
    const text = readFileSync(join('src', 'components', file), 'utf8');
    const start = text.indexOf(from);
    const refused = start < 0 ? '' : text.slice(start, text.indexOf(to, start));

    expect(refused, `the refusal path in ${file}`).not.toBe('');
    expect(refused.match(/\bfocus\w*\(/gu), 'focusChecked and focus() raise hidden keys.').toEqual([
      'focusRefused(',
    ]);
  });
});

describe('Ask to join holds its message rather than disabling it (sc-9674)', () => {
  const JOIN = 'join/[token].tsx';
  const text = readFileSync(join('app', 'join', '[token].tsx'), 'utf8');

  it('in join/[token].tsx', () => {
    const fields = selfClosing('MessageBox', text);

    expect(fields).toHaveLength(1);
    expect(fields.filter((tag) => /\beditable=/u.test(tag.markup))).toEqual([]);
    expect(bareFocus(JOIN, text), FOCUS_THROUGH).toEqual([]);
    expect(text.match(/\bfocusChecked\(input\)/gu), 'the Message check').toHaveLength(1);
  });

  it('lifts its MessageBox again as a refusal or the count grows it (sc-57219)', () => {
    const box = readFileSync(join('src', 'steps', 'MessageBox.tsx'), 'utf8');
    const lift = /const \{ ref: (\w+), onLayout(?:: (\w+))? \} = useAboveKeyboard\(\);/u.exec(box);
    const group = lift?.[1] ?? '';
    const onLayout = lift?.[2] ?? 'onLayout';
    const outer = /return \(\s*<View\b([\s\S]*?)\n\s*>/u.exec(box)?.[1] ?? '';

    expect(lift, 'MessageBox takes both ref and onLayout from useAboveKeyboard').not.toBeNull();
    expect(outer, 'its group carries the ref').toMatch(
      new RegExp(String.raw`\bref=\{${group}\}`, 'u'),
    );
    expect(outer, 'and the onLayout that re-lifts it as it grows').toMatch(
      new RegExp(String.raw`\bonLayout=\{${onLayout}\}`, 'u'),
    );
  });

  it('drops the keys only when the link is dead, which no message can fix (sc-11741)', () => {
    const lines = text.split('\n');

    expect(keysDropped(JOIN, text).map(({ index }) => lines[index - 1]?.trim())).toEqual([
      "if (problem.is('request_link_dead')) {",
    ]);
  });
});

describe('Your password stays on screen when the transfer asks for a code (sc-9674)', () => {
  it('in OrganisationOwnership.tsx, whatever the pending proof', () => {
    const text = readFileSync(join('src', 'components', 'OrganisationOwnership.tsx'), 'utf8');
    const field = text.indexOf('testID="organisation.transfer.password"');
    const shown = text
      .slice(0, field)
      .split('\n')
      .findLast((line) => /^\s*\{.*&& \($/u.test(line));

    expect(field, 'the password field').toBeGreaterThan(-1);
    expect(shown, 'the condition that shows it').toBeDefined();
    expect(shown, 'Hiding it once a code is asked drops the focus and the keys.').not.toMatch(
      /\bpending\b/u,
    );
  });

  it('in OrganisationOwnership.tsx, freed again once the code step proof lapses', () => {
    const text = readFileSync(join('src', 'components', 'OrganisationOwnership.tsx'), 'utf8');

    expect(text, 'A lapse gated on vouched alone keeps the password held.').toMatch(
      /keptProofRanOut\(error, transferSentKept\(vouched, pending\)\)/u,
    );
  });

  it('in OrganisationOwnership.tsx, saying so on the password path, where no lapse notice shows', () => {
    const text = readFileSync(join('src', 'components', 'OrganisationOwnership.tsx'), 'utf8');
    const start = text.indexOf('if (keptProofRanOut(error,');
    const lapse = start < 0 ? '' : text.slice(start, text.indexOf('return;', start));

    expect(lapse, 'the lapse branch').not.toBe('');
    expect(text, 'The lapse notice names a provider.').toMatch(
      /const lapsed = expired && provider != null;/u,
    );
    expect(lapse, 'A lapse that sets nothing leaves a password owner no word why.').toMatch(
      /if \(provider == null\) setRefused\(\{ field: null, message: error\.problem\.title \}\)/u,
    );
  });
});

describe('after a sign-out limit lifts at the code step (sc-22601, pm 29 Nov)', () => {
  it('in SecurityPage.tsx, a lapsed held sign-in says so', () => {
    const text = readFileSync(join('src', 'components', 'SecurityPage.tsx'), 'utf8');
    const start = text.indexOf("if (next === 'startOver')");
    const branch = start < 0 ? '' : text.slice(start, text.indexOf('}', start));

    expect(branch, 'the branch back to the provider').not.toBe('');
    expect(branch, 'A plain start over drops back to the button without a word.').toMatch(
      /proving\.lapse\(\);/u,
    );
  });

  it('in ConfirmItsYou.tsx, a lapse puts the notice up as it starts over', () => {
    const text = readFileSync(join('src', 'components', 'ConfirmItsYou.tsx'), 'utf8');

    expect(text, 'A lapse that only starts over is back at the button with no notice.').toMatch(
      /function lapse\(\) \{\n\s*startOver\(\);\n\s*setExpired\(\{\}\);/u,
    );
  });
});

describe('a submit with the keys down keeps them down (sc-13408, sc-9674)', () => {
  it.each([
    ['src/components/OrganisationDetails.tsx', /^\s*setSaving\(true\);/u, 1],
    [
      'src/components/OrganisationJoining.tsx',
      /^\s*setBusy\(true\);\n\s*setFailed\(null\);\n\n\s*const domain/u,
      1,
    ],
    [
      'src/components/OrganisationOwnership.tsx',
      /^\s*setBusy\(true\);\n\s*set(Refused|Failed)\(null\);\n\n\s*try \{\n\s*(const proof|await calls\.deleteOrganisation)/u,
      2,
    ],
    ['app/join/[token].tsx', /^\s*setBusy\(true\);/u, 1],
  ])('%s lets go of a focused field before each send starts', (file, start, count) => {
    const text = readFileSync(join(...file.split('/')), 'utf8');
    const starts = [...text.matchAll(new RegExp(start.source, 'gmu'))].map((match) =>
      text.slice(0, match.index).split('\n').slice(-2, -1)[0]?.trim(),
    );

    expect(starts).toHaveLength(count);
    expect(starts.filter((before) => before !== 'keysStayDown();')).toEqual([]);
  });
});

describe('a signed-out submit sends one request, and none with the keys down opening them (sc-20210)', () => {
  // Where each submit starts its request, and what its first return waits on: the request, and a 429 where one locks the button.
  const SIGNED_OUT = [
    [
      'app/(sign-in)/sign-in.tsx',
      /^\s*onSubmit\(/u,
      ["status.kind === 'signingIn'", "status.kind === 'rateLimited'"],
    ],
    ['app/register.tsx', /^\s*setStatus\(\{ kind: 'submitting' \}\);/u, ['busy', 'locked']],
    ['app/(sign-in)/forgot-password.tsx', /^\s*void send\(/u, ["status.kind === 'sending'"]],
    [
      'app/reset-password.tsx',
      /^\s*setStatus\(\{ kind: 'saving'/u,
      ["status.kind !== 'ready' && status.kind !== 'failed'"],
    ],
    ['app/lost-two-factor.tsx', /^\s*setAsking\(true\);/u, ['asking']],
    [
      'src/components/SecondFactorStep.tsx',
      /^\s*setStatus\(\{ kind: 'checking' \}\);/u,
      ['checking', "status.kind === 'paused'"],
    ],
  ] as const;

  it.each(SIGNED_OUT)('%s lets go of a focused field before its request starts', (file, start) => {
    const lines = readFileSync(join(...file.split('/')), 'utf8').split('\n');
    const starts = lines.flatMap((line, index) => (start.test(line) ? [index] : []));

    expect(starts).toHaveLength(1);
    expect(starts.filter((index) => lines[index - 1]?.trim() !== 'keysStayDown();')).toEqual([]);
  });

  it.each(SIGNED_OUT)(
    '%s sends nothing while its request runs or a 429 holds it',
    (file, _start, waits) => {
      const text = readFileSync(join(...file.split('/')), 'utf8');
      const guard =
        /(?:const submit = \(\): void => \{|function submit\(\): (?:void|Promise<void>) \{)([\s\S]*?)\breturn;/u.exec(
          text,
        )?.[1];

      expect(guard, `submit in ${file}`).toBeDefined();
      expect(waits.filter((wait) => !guard?.includes(wait))).toEqual([]);
    },
  );

  it('on Create your account, while busy and locked mean the request and the 429', () => {
    const text = readFileSync(join('app', 'register.tsx'), 'utf8');

    expect(text).toContain("const busy = status.kind === 'submitting';");
    expect(text).toContain("const locked = status.kind === 'rateLimited';");
  });

  it('on Two-factor, while checking means the request', () => {
    const text = readFileSync(join('src', 'components', 'SecondFactorStep.tsx'), 'utf8');

    expect(text).toContain("const checking = status.kind === 'checking';");
  });
});

describe('Create your account opens on Android with its title whole (sc-35488)', () => {
  it('focuses its opening field once the screen has arrived, never with autoFocus there', () => {
    const text = readFileSync(join('app', 'register.tsx'), 'utf8');

    expect(text).toContain('useFocusOnArrival(nameField, opensOnName);');
    expect(text).toContain('useFocusOnArrival(emailField, opensOnEmail);');
    expect(text).toContain('autoFocus={!FOCUS_WAITS && opensOnName}');
    expect(text).toContain('autoFocus={!FOCUS_WAITS && opensOnEmail}');
  });
});

describe('a bar leaving the keys for the scroll settles the lifts made for less room (sc-35488)', () => {
  it('asks the scroll to settle as the foot goes inline', () => {
    expect(readFileSync(join('src', 'steps', 'StepScreen.tsx'), 'utf8')).toContain(
      'if (undocking) screenScroll.settle();',
    );
  });
});

describe('a refused code focuses its field through focusChecked (sc-20209)', () => {
  it('on Check your email, from its checks', () => {
    expect(readFileSync(join('app', 'verify-email.tsx'), 'utf8')).toMatch(
      /\(\) => focusChecked\(codeInput\),/u,
    );
  });

  it('on Check your messages, before the code check returns', () => {
    expect(readFileSync(join('app', 'verify-phone.tsx'), 'utf8')).toMatch(
      /if \(problem != null\) \{[^}]*\);\s*focusChecked\(codeInput\);\s*return;/u,
    );
  });
});

describe('a full email code moves on to the phone code without a check (sc-99215)', () => {
  it("on Lost your two-factor: a check's scroll brings only the boxes, under the group's lift over Paste", () => {
    expect(readFileSync(join('app', 'lost-two-factor.tsx'), 'utf8')).toMatch(
      /onFull=\{\(\) => \{\s*if \(field === 'emailCode' && hasPhone\) boxes\.phoneCode\.current\?\.focus\(\);/u,
    );
  });

  it('exempts only a move to another field, not a full code refocusing its own', () => {
    const onFull = (move: string) => `onFull={() => {\n  ${move}\n}}`;

    expect(
      bareFocus('a', onFull("if (field === 'emailCode') boxes.phoneCode.current?.focus();")),
    ).toEqual([]);
    expect(
      bareFocus('a', onFull("if (field === 'emailCode') boxes.emailCode.current?.focus();")),
    ).toEqual(['a:2']);
    expect(bareFocus('a', onFull('codeInput.current?.focus();'))).toEqual(['a:2']);
  });
});

describe('a second return key while the request runs sends nothing (sc-20209)', () => {
  it.each([
    ['src/components/AccountAdd.tsx', /^\s*setSending\(true\);/u, 'sending', 1],
    ['src/components/AccountName.tsx', /^\s*setSaving\(true\);/u, 'saving', 1],
    ['src/components/AccountZone.tsx', /^\s*setSaving\(true\);/u, 'saving', 1],
    ['src/components/AccountVerify.tsx', /^\s*setVerifying\(true\);/u, 'verifying', 1],
    ['app/phone.tsx', /^\s*setSending\(true\);/u, 'sending', 1],
    ['app/complete-profile.tsx', /^\s*setSaving\(true\);/u, 'saving', 2],
  ] satisfies [string, RegExp, string, number][])(
    '%s returns before each request while one runs',
    (file, start, flag, count) => {
      const lines = readFileSync(join(...file.split('/')), 'utf8').split('\n');
      const unguarded = lines.flatMap((line, index) => {
        if (!start.test(line)) return [];
        const header = lines.findLastIndex(
          (above, at) => at < index && /^\s*(async )?function \w+\(/u.test(above),
        );

        return new RegExp(`^\\s*if \\(${flag}\\b.*\\) return;$`, 'u').test(lines[header + 1] ?? '')
          ? [{ guarded: true }]
          : [{ guarded: false, at: `${file}:${index + 1}` }];
      });

      expect(unguarded).toHaveLength(count);
      expect(unguarded.filter(({ guarded }) => !guarded)).toEqual([]);
    },
  );

  it('CodeForm.tsx, for Check your email and Check your messages', () => {
    const field = selfClosing(
      'CodeField',
      readFileSync(join('src', 'components', 'CodeForm.tsx'), 'utf8'),
    );

    expect(field).toHaveLength(1);
    expect(field[0]?.markup).toMatch(
      /onSubmitEditing=\{\(\) => \{\s*if \(!verifying\) onVerify\(/u,
    );
  });
});

describe('a submit with the keys down keeps them down (sc-20208)', () => {
  it.each([
    ['ConfirmItsYou.tsx', 1],
    ['SecurityTwoFactor.tsx', 1],
  ])('%s lets go of a focused field before each request starts', (file, requests) => {
    const lines = readFileSync(join('src', 'components', file), 'utf8').split('\n');
    const starts = lines.flatMap((line, index) =>
      /^\s*set(Checking|Working)\(true\);/u.test(line) ? [index] : [],
    );

    expect(starts).toHaveLength(requests);
    expect(starts.filter((index) => lines[index - 1]?.trim() !== 'keysStayDown();')).toEqual([]);
  });
});

describe('a Password submit with the keys down keeps them down (sc-13408)', () => {
  it('lets go of a focused field before each request starts', () => {
    const lines = readFileSync(join('src', 'components', 'SecurityPassword.tsx'), 'utf8').split(
      '\n',
    );
    const starts = lines.flatMap((line, index) =>
      /^\s*set(Saving|Busy)\(true\);/u.test(line) ? [index] : [],
    );

    expect(starts).toHaveLength(4);
    expect(starts.filter((index) => lines[index - 1]?.trim() !== 'keysStayDown();')).toEqual([]);
  });
});

describe('a submit with the keys down keeps them down (sc-20209)', () => {
  it.each([
    ['src/components/AccountAdd.tsx', /^\s*setSending\(true\);/u, 1],
    ['src/components/AccountName.tsx', /^\s*setSaving\(true\);/u, 1],
    ['src/components/AccountZone.tsx', /^\s*setSaving\(true\);/u, 1],
    ['src/components/AccountVerify.tsx', /^\s*setVerifying\(true\);/u, 1],
    ['app/verify-email.tsx', /^\s*setStatus\(\{ kind: 'verifying' \}\);/u, 2],
    ['app/verify-phone.tsx', /^\s*setStatus\(\{ kind: 'verifying' \}\);/u, 1],
    ['app/phone.tsx', /^\s*setSending\(true\);/u, 1],
    ['app/complete-profile.tsx', /^\s*setSaving\(true\);/u, 2],
  ] satisfies [string, RegExp, number, string?][])(
    '%s lets go of a focused field before each request starts',
    (file, start, count, from: string = '') => {
      const text = readFileSync(join(...file.split('/')), 'utf8');
      const lines = text.slice(text.indexOf(from)).split('\n');
      const starts = lines.flatMap((line, index) => (start.test(line) ? [index] : []));

      expect(starts).toHaveLength(count);
      expect(starts.filter((index) => lines[index - 1]?.trim() !== 'keysStayDown();')).toEqual([]);
    },
  );
});

describe('a Cancel is off while the change beside it runs (sc-12545)', () => {
  it('in Password, where each screen that sends waits on Cancel while it is busy', () => {
    const source = readFileSync(join('src', 'components', 'SecurityPassword.tsx'), 'utf8');
    const screens = [...source.matchAll(/<FocusedScreen\b/gu)].map(({ index }) =>
      source.slice(index, tagEnd(source, index)),
    );

    expect(screens.map((screen) => propValue(screen, 'waits'))).toEqual([
      null,
      '{busy}',
      '{busy}',
      '{busy}',
      '{busy}',
    ]);
  });

  it.each([
    ['AccountName.tsx', 'saving'],
    ['AccountZone.tsx', 'saving'],
    ['AccountAdd.tsx', 'sending'],
    ['AccountConfirm.tsx', 'checking'],
  ])('in %s, where the focused screen waits on Cancel while %s', (file, busy) => {
    const source = readFileSync(join('src', 'components', file), 'utf8');
    const start = source.indexOf('<FocusedScreen');
    const screen = source.slice(start, tagEnd(source, start));

    expect(propValue(screen, 'waits')).toBe(`{${busy}}`);
  });
});

describe('Create an organisation cannot be closed while it sends (sc-25667)', () => {
  const text = () => readFileSync(join('src', 'components', 'CreateWalkWindow.tsx'), 'utf8');

  it('so Cancel, the scrim, back and the escape do nothing while it sends', () => {
    const source = text();

    expect(source).toMatch(/const cancel = \(\) => \{\s*if \(creating\) return;/u);
    expect(source).toMatch(/const escape = \(\) => \{[^}]*else if \(creating\) return;/u);
    expect(source).toMatch(/const goBack = \(\) => \{\s*if \(!creating\)/u);
  });

  it('and on the iPad reads its scrim as off while it sends', () => {
    const source = text();
    const start = source.lastIndexOf('<Pressable', source.indexOf('testID="createWalk.scrim"'));
    const scrim = source.slice(start, tagEnd(source, start));

    expect(propValue(scrim, 'onPress')).toBe('{cancel}');
    expect(propValue(scrim, 'disabled')).toBe('{creating}');
    expect(propValue(scrim, 'accessibilityState')).toBe('{{ disabled: creating }}');
  });

  it('and with TalkBack on, hides its scrim, so what is touched in the window keeps the focus (sc-106620)', () => {
    const source = text();
    const start = source.lastIndexOf('<Pressable', source.indexOf('testID="createWalk.scrim"'));
    const scrim = source.slice(start, tagEnd(source, start));

    expect(propValue(scrim, 'importantForAccessibility')).toBe(
      "{talkBack ? 'no-hide-descendants' : 'auto'}",
    );
  });

  it('where a held sheet ignores back, the escape and the scrim, and reads its scrim as off', () => {
    const source = readFileSync(join('src', 'components', 'Sheet.tsx'), 'utf8');
    const frame = source.slice(source.indexOf('function SheetFrame('));
    const tag = (name: string) => {
      const start = frame.indexOf(name);
      return frame.slice(start, tagEnd(frame, start));
    };

    expect(frame).toContain('const close = held ? () => undefined : onClose;');
    expect(frame).toContain('onBack = onClose');
    expect(frame).toContain('if (!held && !pickerTookBack()) onBack();');
    expect(propValue(tag('<Modal'), 'onRequestClose')).toBe('{back}');
    expect(frame).toContain('    else close();');
    expect(propValue(tag('<Pressable'), 'onPress')).toBe('{scrimTap}');
    expect(propValue(tag('<Pressable'), 'disabled')).toBe('{held}');
    expect(propValue(tag('<Pressable'), 'accessibilityState')).toBe('{{ disabled: held }}');
    expect(propValue(tag('accessibilityViewIsModal'), 'onAccessibilityEscape')).toBe('{close}');
  });
});

describe("a lapsed proof at Unlink goes back to Confirm it's you (sc-12545)", () => {
  it('on Security, before the refusal reaches the row', () => {
    const text = readFileSync(join('src', 'components', 'SecurityPage.tsx'), 'utf8');

    expect(text).toMatch(
      /if \(unlinkProofLapsed\(refusal\)\) \{\s*prove\('unlink', 'unlink'\);\s*return;/,
    );
  });
});

describe('a contact confirmation shows its request running, its way back off (sc-12546)', () => {
  const text = readFileSync(join('src', 'components', 'AccountPage.tsx'), 'utf8');
  const ask = (testID: string) => {
    const start = text.indexOf(`testID="${testID}"`);
    return text.slice(text.lastIndexOf('<Ask', start), start);
  };

  it.each([
    ['account.promote', 'contacts.promoting'],
    ['account.remove', 'contacts.removing'],
  ])('on %s, busy while it sends and Keep off until the answer', (testID, busy) => {
    expect(ask(testID)).toContain(`busy: acting ? t('${busy}') : undefined`);
    expect(ask(testID)).toContain('off: acting');
    expect(ask(testID)).toMatch(/onKeep=\{\(\) => \{\s*if \(!acting\) setAsk\(null\);/u);
  });

  it('with Make primary left open until its request answers, unless a proof is still to come', () => {
    expect(text).toMatch(
      /if \(proof == null\) \{\s*setAsk\(null\);\s*show\('confirm', 'promote'\);/u,
    );
  });
});

describe('a contact row ends Remove with an ellipsis only where it asks first (sc-23283)', () => {
  const text = readFileSync(join('src', 'components', 'AccountContacts.tsx'), 'utf8');
  const remove = selfClosing('TextAction', text).filter(
    ({ markup }) => propValue(markup, 'testID') === '{`account.${row.id}.remove`}',
  );

  it('as the one red Remove on the opened row', () => {
    expect(remove).toHaveLength(1);
    expect(remove[0]?.markup).toMatch(/\bremoves\b/u);
  });

  it('labelled Remove… on a row that asks, Remove on one that does not', () => {
    expect((propValue(remove[0]?.markup ?? '', 'label') ?? '').replace(/[\s,]+/gu, '')).toBe(
      "{t(offers.askBeforeRemoving?'contacts.removeAsks':'contacts.remove')}",
    );

    const { contacts } = JSON.parse(
      readFileSync(join('src', 'i18n', 'locales', 'en.json'), 'utf8'),
    ) as { contacts: Record<string, string> };
    expect(contacts.removeAsks).toMatch(/…$/u);
    expect(contacts.remove).not.toMatch(/…$/u);
  });
});

describe('Organisation asks before it destroys, the confirming button on top (sc-23176)', () => {
  const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
  const ownership = read('OrganisationOwnership.tsx');
  const joining = read('OrganisationJoining.tsx');

  it('opens each step that destroys with a text action that removes', () => {
    expect(ownership).toMatch(/leave: \{(?:\n.*){2}\n\s*removes: true,/u);
    expect(ownership).toMatch(/delete: \{(?:\n.*){2}\n\s*removes: true,/u);
    expect(ownership).toContain('removes={rows[step].removes}');

    for (const testID of [
      '{`organisation.domain.${domain}.remove`}',
      '"organisation.link.replace"',
    ]) {
      const [action] = selfClosing('TextAction', joining).filter(
        ({ markup }) => propValue(markup, 'testID') === testID,
      );
      expect(action?.markup, testID).toMatch(/^\s*removes$/mu);
    }
  });

  it('confirms each through the kit’s Ask, or a verb that removes', () => {
    for (const [text, confirm] of [
      [joining, "testID: 'organisation.domain.confirm',"],
      [joining, "testID: 'organisation.link.confirm',"],
      [ownership, "testID: 'organisation.leave.confirm',"],
      [ownership, "testID: 'organisation.delete.send',"],
    ] as const) {
      const said = new RegExp(`removes: true,[^}]*${confirm}|${confirm}[^}]*removes: true,`, 'u');
      expect(text, confirm).toMatch(said);
    }
  });

  it('ends every opener that asks first with an ellipsis', () => {
    const en = JSON.parse(readFileSync(join('src', 'i18n', 'locales', 'en.json'), 'utf8')) as {
      ownership: Record<string, string>;
      companyDomains: Record<string, string>;
      requestLink: Record<string, string>;
    };
    expect(en.ownership.leaveOpener).toMatch(/…$/u);
    expect(en.ownership.deleteOpener).toMatch(/…$/u);
    expect(en.companyDomains.remove).toMatch(/…$/u);
    expect(en.requestLink.replace).toMatch(/…$/u);
  });

  it('draws a radio with the kit’s RadioMark, never a copy of it', () => {
    const offenders = sources(['src', 'app'])
      .filter(
        ({ path, text }) => !path.endsWith('RadioMark.tsx') && /^\s{2}radioDot: /mu.test(text),
      )
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it('rings a radio at rest with the text field’s edge', () => {
    const text = readFileSync(join('src', 'components', 'RadioMark.tsx'), 'utf8');
    expect(text).toMatch(/^\s{2}ring: \{[^}]*borderColor: tokens\.colorFieldBorder,/mu);
  });
});

describe('a screen is a composition of the kit', () => {
  it('takes its fields from the kit, never a bare TextInput', () => {
    const offenders = sources(['app'])
      .filter(({ text }) =>
        /import\s*\{[^}]*(?<!type )\bTextInput\b[^}]*\}\s*from\s*'react-native'/u.test(text),
      )
      .map(({ path }) => path);

    expect(offenders, 'Use TextField, PasswordField or CodeField from src/components.').toEqual([]);
  });

  it('keeps no local copy of a style the kit provides', () => {
    const offenders = sources(['app']).flatMap(({ path, text }) =>
      KIT_STYLES.filter((key) => new RegExp(`^\\s{2}${key}: `, 'mu').test(text)).map(
        (key) => `${path}: ${key}`,
      ),
    );

    expect(offenders).toEqual([]);
  });
});

describe('every numbered step shares one mark (sc-18140)', () => {
  it('draws the step circle only in StepMark.tsx', () => {
    const offenders = sources(['src', 'app'])
      .filter(({ path }) => !path.endsWith('/StepMark.tsx'))
      .filter(({ text }) => drawsStepCircle(text))
      .map(({ path }) => path);

    expect(
      offenders,
      'Use <StepMark step={…} state={…} /> from src/components/StepMark.tsx.',
    ).toEqual([]);
  });

  it('notices a step circle drawn in place', () => {
    expect(drawsStepCircle('  const markSide = useMarkSide(tokens.space3xl);')).toBe(true);
    expect(drawsStepCircle('  const markSide = useMarkSide(tokens.sizeMark);')).toBe(false);
  });
});

describe('a mark or a pill grows with the text inside it (sc-13281)', () => {
  it('in every style in the app, which sizes it only through useMarkSide or minHeight', () => {
    const offenders = sources(['src', 'app']).flatMap(({ path, text }) =>
      fixedAroundText(text).map((line) => `${path}:${line}`),
    );

    expect(
      offenders,
      'Use useMarkSide(side) from src/components/markSide.ts, or minHeight.',
    ).toEqual([]);
  });

  it('notices a mark or a pill of a fixed size', () => {
    expect(
      fixedAroundText('  mark: {\n    width: tokens.sizeMark,\n    height: tokens.sizeMark,'),
    ).toEqual([2, 3]);
    expect(fixedAroundText('  pill: { height: tokens.sizePill, borderRadius: 11 },')).toEqual([1]);
    expect(fixedAroundText('  pill: { minHeight: tokens.sizePill },')).toEqual([]);
    expect(fixedAroundText('<Svg width={tokens.sizeMark} height={tokens.sizeMark} />')).toEqual([]);
  });
});

describe('an action on the Confetti card reads white and underlined (sc-30412)', () => {
  it('in the kit’s TextAction, and on the card held back by a sign-in rule', () => {
    const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
    const kit = read('SummaryRows.tsx');
    const [action] = selfClosing('TextAction', read('OrganisationDetails.tsx'));

    expect(kit).toMatch(/: onFill\n\s*\? tokens\.colorInkOnDark/u);
    expect(kit).toContain("onFill: { textDecorationLine: 'underline' },");
    expect(action?.markup).toMatch(/\sonFill\s/u);
  });
});

describe('a way back that names an outcome is off while its request runs (sc-12511)', () => {
  it('in Organisation, on Cancel while a send is out and on each Ask’s way back', () => {
    const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
    const ownership = read('OrganisationOwnership.tsx');
    const joining = read('OrganisationJoining.tsx');
    const waiting = (text: string) =>
      [...text.matchAll(/waits=\{(\w+)\}\n\s*cancelTestID="([\w.]+)"/gu)].map((found) =>
        found.slice(1),
      );

    expect(waiting(ownership)).toEqual([
      ['busy', 'organisation.transfer.cancel'],
      ['busy', 'organisation.delete.cancel'],
    ]);
    expect(waiting(joining)).toEqual([['busy', 'organisation.domain.cancel']]);
    expect(waiting(read('OrganisationDetails.tsx'))).toEqual([
      ['saving', 'organisation.details.cancel'],
    ]);
    expect(ownership).toContain("testID: 'organisation.leave.stay', off: leaving }");
    expect(joining).toContain("testID: 'organisation.domain.keep', off: busy }");
    expect(joining).toContain("testID: 'organisation.link.keep', off: busy }");
  });

  it('where QuietButton taken off cannot be pressed, and is read as off', () => {
    const text = readFileSync(join('src', 'components', 'Buttons.tsx'), 'utf8');
    const body = text.slice(text.indexOf('export function QuietButton('));
    const start = body.indexOf('<Pressable');
    const pressable = body.slice(start, tagEnd(body, start));

    expect(propValue(pressable, 'disabled')).toBe('{off}');
    expect(propValue(pressable, 'accessibilityState')).toBe('{{ disabled: off }}');
  });

  it.each(['PrimaryButton', 'DestructiveButton'])(
    'where %s busy still takes the tap, so the keys stay up, and does nothing with it',
    (button) => {
      const text = readFileSync(join('src', 'components', 'Buttons.tsx'), 'utf8');
      const body = text.slice(text.indexOf(`export function ${button}(`));
      const start = body.indexOf('<PressFade');
      const pressable = body.slice(start, tagEnd(body, start));

      expect(propValue(pressable, 'disabled')).toBe('{off || undefined}');
      expect(propValue(pressable, 'onPress')).toBe('{busy ? undefined : onPress}');
      expect(propValue(pressable, 'accessibilityState')).toBe('{{ disabled: inactive, busy }}');
      expect(propValue(pressable, 'accessibilityLabel')).toBe(
        '{accessibilityLabel ?? sendingName(Platform.OS, label, sending)}',
      );
    },
  );

  it.each(['PrimaryButton', 'DestructiveButton'])(
    'where %s busy or taken off is read as off once Pressable has merged its props',
    (button) => {
      const pressableSource = readFileSync(
        require.resolve('react-native/Libraries/Components/Pressable/Pressable.js'),
        'utf8',
      );
      expect(pressableSource).toMatch(
        /disabled != null \? \{\.\.\._accessibilityState, disabled\}/u,
      );

      const text = readFileSync(join('src', 'components', 'Buttons.tsx'), 'utf8');
      const body = text.slice(text.indexOf(`export function ${button}(`));
      const start = body.indexOf('<PressFade');
      const pressable = body.slice(start, tagEnd(body, start));
      const evaluate = (prop: string) =>
        new Function(
          'busy',
          'off',
          `const inactive = busy || off; return ${propValue(pressable, prop)?.slice(1, -1)};`,
        ) as (busy: boolean, off: boolean) => unknown;
      const disabled = evaluate('disabled');
      const state = evaluate('accessibilityState');
      const readAsOff = (busy: boolean, off: boolean) => {
        const merged = disabled(busy, off);
        return merged != null ? merged : (state(busy, off) as { disabled: boolean }).disabled;
      };

      expect([readAsOff(true, false), readAsOff(false, true), readAsOff(false, false)]).toEqual([
        true,
        true,
        false,
      ]);
    },
  );
});

interface Source {
  path: string;
  text: string;
}

function sources(roots: readonly string[]): Source[] {
  return roots.flatMap((root) => walk(join(__dirname, '..', root)));
}

function walk(directory: string): Source[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);

    if (entry.isDirectory())
      return entry.name.startsWith('.') || entry.name === 'node_modules' ? [] : walk(path);
    if (!/\.tsx?$/u.test(entry.name) || entry.name.includes('.test.')) return [];

    return [{ path, text: readFileSync(path, 'utf8') }];
  });
}

/** A TextInput or CodeField is always self-closing here, so its markup runs to the next `/>`. */
function selfClosing(name: string, text: string): { line: number; markup: string }[] {
  // Not after an identifier, so a type argument such as useRef<TextInputInstance> is not markup.
  return [...text.matchAll(new RegExp(`(?<![\\w.])<${name}\\b`, 'gu'))].map((match) => {
    const start = match.index;
    const end = text.indexOf('/>', start);

    return { line: text.slice(0, start).split('\n').length, markup: text.slice(start, end) };
  });
}

function modalTags(text: string): RegExpExecArray[] {
  return [...text.matchAll(/(?<![\w.])<Modal\b/gu)];
}

function modalsOpened(text: string): number {
  return modalTags(text).length;
}

function escapesAsBack(text: string): number {
  return [...text.matchAll(/(?<![\w.])<EscapeAsBack\b/gu)].length;
}

/** How many Modals take their visible from somewhere other than useModalOpen, or have none. */
function modalsLeftOpen(text: string): number {
  const held = [...text.matchAll(/\bconst (\w+) = useModalOpen\([^()]*\);/gu)].map(
    (match) => `{${match[1]}}`,
  );
  // A window's turn comes after the gate (sc-23267), so what it shows is held too.
  for (const turn of text.matchAll(
    /\bconst \{ shown(?:, \w+)* \} = useWindowTurn\((\w+|useModalOpen\([^()]*\))\);/gu,
  )) {
    const gated = turn[1] ?? '';
    if (gated.startsWith('useModalOpen(') || held.includes(`{${gated}}`)) held.push('{shown}');
  }

  return modalTags(text)
    .map((match) => propValue(text.slice(match.index, tagEnd(text, match.index)), 'visible') ?? '')
    .filter((visible) => !(/^\{useModalOpen\([^()]*\)\}$/u.test(visible) || held.includes(visible)))
    .length;
}

/** How many tags answer the escape on a view that iOS keeps mounted. */
function escapesAnswered(text: string): number {
  return [...text.matchAll(/(?<![\w.])<[A-Z][\w.]*/gu)]
    .map((match) => text.slice(match.index, tagEnd(text, match.index)))
    .filter(
      (markup) =>
        /\bonAccessibilityEscape=\{/u.test(markup) &&
        (propValue(markup, 'collapsable') === '{false}' ||
          /\baccessibilityViewIsModal(?!=\{false\})\b/u.test(markup)),
    ).length;
}

function drawsStepCircle(text: string): boolean {
  return /useMarkSide\(tokens\.space3xl\)/u.test(text);
}

/** A width or height fixed at the side of a mark or a pill, which the glyph or word inside outgrows. */
function fixedAroundText(text: string): number[] {
  return [...text.matchAll(/(?<![\w])(?:width|height): tokens\.size(?:Mark|Pill)\b/gu)].map(
    (match) => text.slice(0, match.index).split('\n').length,
  );
}

function startsFromKitDefaults(markup: string): boolean {
  return /\{\.\.\.(fieldDefaults\(|codeProps\(|passwordProps\()/u.test(markup);
}

function takesRecoveryCode(markup: string): boolean {
  return /\btakesRecoveryCode(?!=\{false\})\b/u.test(markup);
}

function named(markup: string): boolean {
  return /\baccessibilityLabel=/u.test(markup);
}

function movesFocus(text: string): boolean {
  return /\b(setAccessibilityFocus|sendAccessibilityEvent)\(/u.test(text);
}

function readsOut(text: string): boolean {
  return /\baccessibilityLiveRegion\b|\baria-live\b|\bannounceForAccessibility(WithOptions)?\(/u.test(
    text,
  );
}

/** importantForAccessibility="no" leaves an Android tile's letters to be read; only its descendants hidden skips them. */
function hiddenTile(markup: string): boolean {
  return (
    /\baccessibilityElementsHidden\b/u.test(markup) &&
    /\bimportantForAccessibility="no-hide-descendants"/u.test(markup)
  );
}

/** The line of every Pressable that opens inside another one, read tag by tag. */
function nestedPressables(text: string): number[] {
  const nested: number[] = [];
  let depth = 0;

  for (const match of text.matchAll(/(?<![\w.])<(\/?)Pressable\b/gu)) {
    if (match[1] === '/') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth > 0) nested.push(text.slice(0, match.index).split('\n').length);
    if (!selfCloses(text, match.index)) depth += 1;
  }

  return nested;
}

/** The line of every View or ScrollView that carries a label without being accessible. */
function labelsNobodyLandsOn(text: string): number[] {
  return [...text.matchAll(/(?<![\w.])<(?:Animated\.)?(?:View|ScrollView)\b/gu)].flatMap(
    (match) => {
      const markup = text.slice(match.index, tagEnd(text, match.index));
      const labelled = /\b(accessibilityLabel|aria-label)=/u.test(markup);
      const accessible = /\baccessible(?!=\{false\})\b|\{\.\.\.heardOnly\(\)\}/u.test(markup);

      return labelled && !accessible ? [text.slice(0, match.index).split('\n').length] : [];
    },
  );
}

/** The line of every Pressable inside a View or HeardAsOne that a screen reader reads as one item. */
function pressablesInAccessibleViews(text: string): number[] {
  const inside: number[] = [];
  const views: boolean[] = [];

  for (const match of text.matchAll(/(?<![\w.])<(\/?)(View|HeardAsOne|Pressable)\b/gu)) {
    if (match[2] === 'Pressable') {
      if (match[1] === '' && views.includes(true)) {
        inside.push(text.slice(0, match.index).split('\n').length);
      }
      continue;
    }
    if (match[1] === '/') {
      views.pop();
      continue;
    }
    if (selfCloses(text, match.index)) continue;

    const markup = text.slice(match.index, tagEnd(text, match.index));
    views.push(
      match[2] === 'HeardAsOne' ||
        /\baccessible(?=[\s>])|\{\.\.\.heardOnly\(\)\}/u.test(markup) ||
        ![null, '{false}'].includes(propValue(markup, 'accessible')),
    );
  }

  return inside;
}

/** The line of every Field whose control carries an accessibilityLabel other than the Field's label. */
function fieldsReadByAnotherName(text: string): number[] {
  return [...text.matchAll(/(?<![\w.])<Field\b/gu)].flatMap((match) => {
    const body = text.slice(match.index, text.indexOf('</Field>', match.index));
    const label = propValue(body.slice(0, tagEnd(body, 0)), 'label');
    const read = propValue(body.slice(tagEnd(body, 0)), 'accessibilityLabel');

    return read == null || read.replace(/\s+/gu, '') === label?.replace(/\s+/gu, '')
      ? []
      : [text.slice(0, match.index).split('\n').length];
  });
}

/** The lines of each TextInput that does not take its name from fieldName, or overrides it after. */
function inputsNamedAnotherWay(text: string): number[] {
  return [...text.matchAll(/(?<![\w.])<TextInput\b/gu)].flatMap((match) => {
    const tag = text.slice(match.index, tagEnd(text, match.index));
    const named = tag.search(/\{\.\.\.(fieldName|refusedName|refusedField)\(/u);
    const after = named < 0 ? '' : tag.slice(named);
    const quiet =
      named >= 0 &&
      !/\baccessibility(Label|LabelledBy|Value)=/u.test(after.slice(after.indexOf(')}')));

    return quiet ? [] : [text.slice(0, match.index).split('\n').length];
  });
}

/** The lines of each InsideField given state= or picker given wrong= with no line to say why. */
function refusedInSilence(text: string): number[] {
  return [...text.matchAll(/(?<![\w.])<(InsideField|CountryPicker|ListPicker)\b/gu)].flatMap(
    (match) => {
      const tag = text.slice(match.index, tagEnd(text, match.index));
      const edged = match[1] === 'InsideField' ? /\bstate=/u : /\bwrong=/u;
      const said =
        /\bline=/u.test(tag) || (match[1] !== 'InsideField' && insideFieldError(text, match.index));

      return edged.test(tag) && !said ? [text.slice(0, match.index).split('\n').length] : [];
    },
  );
}

/** Whether the markup at `at` sits inside a Field that carries the error line. */
function insideFieldError(text: string, at: number): boolean {
  const open = [...text.slice(0, at).matchAll(/(?<![\w.])<Field\b/gu)].at(-1);
  if (open == null || text.slice(open.index, at).includes('</Field>')) return false;

  return /\berror=/u.test(text.slice(open.index, tagEnd(text, open.index)));
}

/** A prop's value as written, its braces balanced, or null when the markup does not set it. */
/** Whether the Text showing a Field's label and the FieldLabel around its children name different ids. */
function labelLinkBroken(text: string): boolean {
  const label = [...text.matchAll(/(?<![\w.])<Text\b/gu)]
    .map((match) => text.slice(match.index, tagEnd(text, match.index)))
    .find((markup) =>
      text
        .slice(text.indexOf(markup) + markup.length)
        .trimStart()
        .startsWith('{label}'),
    );
  const shown = label == null ? null : propValue(label, 'nativeID')?.replace(/[{}]/gu, '');
  const handed = /<FieldLabel\s+value=\{\{?\s*(?:labelID:\s*)?(\w+)/u.exec(text)?.[1] ?? null;

  return shown == null || handed == null || shown !== handed;
}

function focusOutsideTv(text: string): number[] {
  const flipped = { tv: 'notTv', notTv: 'tv', other: 'other' } as const;
  const open: (keyof typeof flipped)[] = [];

  return text.split('\n').flatMap((line, index) => {
    const directive = /^\s*#\s*(if|ifdef|ifndef|else|elif|endif)\b(.*)$/u.exec(line);
    if (directive?.[1] === 'endif') open.pop();
    else if (directive?.[1] === 'else') open.push(flipped[open.pop() ?? 'other']);
    else if (directive?.[1] === 'elif') open.splice(-1, 1, 'other');
    else if (directive) {
      const condition = directive[1] === 'if' ? (directive[2] ?? '').trim() : '';
      open.push(
        condition === 'TARGET_OS_TV' ? 'tv' : condition === '!TARGET_OS_TV' ? 'notTv' : 'other',
      );
    }

    return !directive && /\b(did|should)UpdateFocusInContext\b/u.test(line) && !open.includes('tv')
      ? [index + 1]
      : [];
  });
}

function propValue(markup: string, name: string): string | null {
  const start = markup.search(new RegExp(`\\b${name}=`, 'u'));
  if (start === -1) return null;

  const from = start + name.length + 1;
  if (markup[from] !== '{') return markup.slice(from).split(/[\s>]/u)[0] ?? '';

  let braces = 0;
  for (let at = from; at < markup.length; at += 1) {
    if (markup[at] === '{') braces += 1;
    else if (markup[at] === '}' && --braces === 0) return markup.slice(from, at + 1);
  }

  return markup.slice(from);
}

/** Where the tag opening at `start` ends, skipping any `>` inside a prop's braces. */
function tagEnd(text: string, start: number): number {
  let braces = 0;

  for (let at = start + 1; at < text.length; at += 1) {
    if (text[at] === '{') braces += 1;
    else if (text[at] === '}') braces -= 1;
    else if (text[at] === '>' && braces === 0) return at + 1;
  }

  return text.length;
}

/** Whether the tag opening at `start` ends in `/>`, skipping any `>` inside a prop's braces. */
function selfCloses(text: string, start: number): boolean {
  return text.slice(start, tagEnd(text, start)).endsWith('/>');
}

function textTags(text: string): { line: number; markup: string }[] {
  return [...text.matchAll(/(?<![\w.])<Text\b/gu)].map((match) => ({
    line: text.slice(0, match.index).split('\n').length,
    markup: text.slice(match.index, tagEnd(text, match.index)),
  }));
}

/** Every Text marked hidden itself, or opening inside a View marked hidden, read tag by tag. */
function hiddenTexts(text: string): { line: number; markup: string; when: string }[] {
  const hidden: { line: number; markup: string; when: string }[] = [];
  const openViews: (string | null)[] = [];

  for (const match of text.matchAll(/(?<![\w.])<(\/?)(View|Text)\b/gu)) {
    const markup = text.slice(match.index, tagEnd(text, match.index));
    const hiddenHere = hidingCondition(markup);

    if (match[2] === 'View') {
      if (match[1] === '/') openViews.pop();
      else if (!selfCloses(text, match.index)) openViews.push(hiddenHere);
    } else if (match[1] === '') {
      const when = hiddenHere ?? openViews.findLast((view) => view !== null);

      if (when != null) {
        hidden.push({ line: text.slice(0, match.index).split('\n').length, markup, when });
      }
    }
  }

  return hidden;
}

/** The condition in `accessibilityElementsHidden={x}`, empty when it always hides, null when it is absent; a spread `StepHidden` such as `{...savedHidden}` hides while its step's `savedClosing` is set, `{...fieldHidden}` only within a close, so while `closing` is, and `{...stepHidden(x)}` while `x` is. */
function hidingCondition(markup: string): string | null {
  const at = /\baccessibilityElementsHidden\b(?:=\{(\w+)\})?/u.exec(markup);
  if (at !== null) return at[1] ?? '';

  const called = /\{\.\.\.stepHidden\((\w+)\)\}/u.exec(markup);
  if (called !== null) return called[1] ?? '';

  const spread = /\{\.\.\.(\w*?)([hH])idden\}/u.exec(markup);
  if (spread === null) return null;

  return spread[2] === 'h' || spread[1] === 'field' ? 'closing' : `${spread[1]}Closing`;
}

/** Both hiding props, after any spread, so the Text stays hidden wherever its View's hiding misses it. */
function hidesItself(markup: string): boolean {
  const after = markup.slice(markup.lastIndexOf('{...') + 1);

  return (
    /\baccessibilityElementsHidden\b/u.test(after) && /importantForAccessibility="no"/u.test(after)
  );
}

/** A spread after `accessible={false}` can carry `accessible: true` and turn it back off; `accessible={x ? false : undefined}` hides it only while x is what hides it, and leaves Android's default, which is not focusable, the rest of the time. */
function unreportable(markup: string, when = ''): boolean {
  const last = [...markup.matchAll(/\baccessible=\{(?:false|(\w+) \? false : undefined)\}/gu)].at(
    -1,
  );

  return (
    last !== undefined &&
    (last[1] === undefined || last[1] === when) &&
    !markup.slice(last.index).includes('{...')
  );
}

describe('the code step fails in the words of the flow it is in (sc-22740)', () => {
  it.each([
    ['src/steps/SignInSecondFactor.tsx', 'signIn'],
    ['app/reset-password.tsx', 'recovery'],
  ])('%s passes %s failure words', (file, flow) => {
    const text = readFileSync(join(...file.split('/')), 'utf8');

    expect(text).toContain(`failedTitle={t('${flow}.failedTitle')}`);
    expect(text).toContain(`failedBody={t('${flow}.failedBody')}`);
  });

  it('SecondFactorStep names no flow’s failure words itself', () => {
    expect(readFileSync(join('src', 'components', 'SecondFactorStep.tsx'), 'utf8')).not.toMatch(
      /\.failed(?:Title|Body)'/u,
    );
  });
});

describe('a notice answering a send comes into view (sc-24496)', () => {
  it.each([
    ['src/components/FailureLine.tsx', ['words={words}']],
    ['app/join/[token].tsx', ['words={`${failedTitle}']],
  ])('%s brings each in through AnswerInView', (file, words) => {
    const text = readFileSync(join(...file.split('/')), 'utf8');

    for (const said of words) expect(answersInView(text, said), said).toBe(true);
  });

  // Each note with the `answer` that brings it in again at the next tap: null where it unmounts between taps.
  it.each<[string, Record<string, string | null>]>([
    ['src/components/Field.tsx', { 'message={errorUnder}': 'refusal' }],
    [
      'src/components/AccountVerify.tsx',
      { '<FieldError message={note.words}': 'note.answer', '<Line text={line} />': null },
    ],
    [
      'src/components/AccountConfirm.tsx',
      {
        'body={asks.expired.text}': 'asks.expired.answer',
        'title={asks.limited.title}': 'asks.limited',
        'message={says.other}': 'refusal',
      },
    ],
    [
      'src/components/OrganisationOwnership.tsx',
      { 'message={providerError}': null, 'message={errors.owner}': 'ownerAnswer' },
    ],
    [
      'src/components/SecurityPassword.tsx',
      { '\n          <FieldError message={other.message}': 'other' },
    ],
    [
      'src/components/CodeForm.tsx',
      {
        'expiredTitle`': 'answer ?? null',
        'exhaustedTitle`': 'answer ?? null',
        'failedTitle`': 'answer ?? null',
      },
    ],
    [
      'src/components/SecondFactorStep.tsx',
      { "'twoFactor.pausedTitle'": 'status', 'title={failedTitle}': 'status' },
    ],
    ['src/components/PasteCode.tsx', { 'testID="pasteCode.nothing"': 'nothing' }],
    ['src/components/Redeem.tsx', { '<Refused words={said}': null, '<Says words={said}': null }],
    [
      'src/steps/CodeStep.tsx',
      {
        'words={wrong}': 'status',
        'words={t(`${copy}.failedBody`)}': 'status',
        'words={note}': null,
      },
    ],
    [
      'src/steps/TwoFactorStep.tsx',
      {
        "'twoFactor.pausedTitle'": 'status',
        'title={failedTitle}': 'status',
        'words={said}': 'status',
      },
    ],
    [
      'app/verify-phone.tsx',
      {
        "<Says words={t('verifyPhone.textInsteadFailed')}": 'textingFailed',
        "body={t('verifyPhone.textInsteadFailed')}": 'textingFailed',
      },
    ],
    [
      'app/lost-two-factor.tsx',
      {
        'answer={failed}\n            />': 'failed',
        "'lostTwoFactor.exhaustedTitle'": 'foundSpent',
        "'lostTwoFactor.textInsteadFailed'": 'textingFailed',
        '<Says words={errors[field]}': 'refused?.field === field ? refused : null',
      },
    ],
  ])('%s brings each answer on a code screen into view (sc-149434)', (file, notes) => {
    const text = readFileSync(join(...file.split('/')), 'utf8');

    for (const [said, answer] of Object.entries(notes)) {
      const found = answersAround(text, said);
      expect(found, said).not.toHaveLength(0);
      expect(new Set(found), said).toEqual(new Set([answer]));
    }
  });

  it.each([
    ['src/components/AccountVerify.tsx', 'error={error && errors[error]}', 'refusal'],
    ['src/components/AccountConfirm.tsx', 'error={says.password}', 'refusal'],
    ['src/components/AccountConfirm.tsx', 'error={says.code}', 'refusal'],
    ['src/components/SecurityPassword.tsx', 'error={codeSays}', 'codeRefusal'],
    ['src/components/SecurityTwoFactor.tsx', 'error={error}', 'refusal'],
    ['src/components/OrganisationOwnership.tsx', 'error={errors.password}', 'refusal'],
    ['src/components/OrganisationOwnership.tsx', 'error={errors.code}', 'refusal'],
    ['src/components/CodeForm.tsx', 'error={error}', "status.kind === 'wrong' ? status : null"],
    [
      'src/components/SecondFactorStep.tsx',
      'error={error}',
      "status.kind === 'wrong' ? status : null",
    ],
  ])(
    '%s gives its Field’s %s the refusal that brings it in (sc-149434)',
    (file, error, refusal) => {
      const text = readFileSync(join(...file.split('/')), 'utf8');
      const fields = [...text.matchAll(/<Field\b[^>]*>/gu)].filter(([tag]) => tag.includes(error));

      expect(fields).toHaveLength(1);
      expect(fields[0]?.[0]).toContain(`refusal={${refusal}}`);
    },
  );

  it.each([
    ['app/lost-two-factor.tsx', 'async function submit(', 'setRefused(null);'],
    ['src/components/OrganisationOwnership.tsx', 'function checked(', 'setRefusal(null);'],
    ['src/components/SecurityPassword.tsx', 'async function proceed(', 'setCodeRefusal(null);'],
    ['src/components/SecurityTwoFactor.tsx', 'async function turnOn(', 'setRefusal(null);'],
  ])('%s drops the last refusal before a check names its field (sc-149434)', (file, send, drop) => {
    const text = readFileSync(join(...file.split('/')), 'utf8');
    const body = text.slice(text.indexOf(send));
    const check = body.slice(0, body.indexOf('focusChecked('));

    expect(text).toContain(send);
    expect(check).not.toContain('\n  }\n');
    expect(check).toContain(drop);
  });

  it.each([
    ['src/steps/useCodeCheck.ts', 'const resend = useCallback('],
    ['app/lost-two-factor.tsx', 'async function resend('],
  ])('%s drops a refused text before it asks for a new code (sc-149434)', (file, send) => {
    const text = readFileSync(join(...file.split('/')), 'utf8');
    const body = text.slice(text.indexOf(send));

    expect(text).toContain(send);
    expect(body.slice(0, body.indexOf('await '))).toContain('setTextingFailed(null);');
  });

  it('tells a note outside AnswerInView, and one whose answer is gone, from one brought in', () => {
    const said = 'words={said}';

    expect(answersAround(`<AnswerInView answer={a}><Says ${said} /></AnswerInView>`, said)).toEqual(
      ['a'],
    );
    expect(
      answersAround(
        `<AnswerInView><Says ${said} /></AnswerInView><AnswerInView answer={a}></AnswerInView><Says ${said} />`,
        said,
      ),
    ).toEqual([null, undefined]);
  });

  it('finds the focused screen’s own scroll from inside it (sc-149434)', () => {
    const text = readFileSync(join('src', 'components', 'SummaryOverlays.tsx'), 'utf8');

    expect(text.match(/<ScreenScroll\.Provider value=\{screenScroll\}>/gu)).toHaveLength(2);
  });

  it('says a delete in the toast at the foot, as the demo does (sc-39471)', () => {
    const text = readFileSync(join('src', 'components', 'EventsScreen.tsx'), 'utf8');

    expect(text).toMatch(/<PageToast\s+words=\{t\('eventDelete\.deleted'/u);
    expect(text).not.toContain('AnswerInView');
  });

  it('lifts the saved toast on an event clear of the phone tab bar, as the demo does (sc-3780)', () => {
    const text = readFileSync(join('src', 'components', 'EventScreen.tsx'), 'utf8');

    expect(text).toMatch(
      /<PageToast[\s\S]{0,200}?bottom=\{\s*phone\s*\?\s*phoneTabBarClearance\(insets\.bottom\)/u,
    );
    expect(text).toMatch(/:\s*Math\.max\(insets\.bottom, tokens\.spaceLg\)/u);
  });

  it('floats the seating bar over the phone tab bar and its fade, at the demo’s height (sc-4027, sc-145506)', () => {
    const frame = readFileSync(join('src', 'components', 'AppFrame.tsx'), 'utf8');
    const seating = readFileSync(join('src', 'components', 'seating', 'EventSeating.tsx'), 'utf8');

    expect(frame).toMatch(
      /<TabBar inEvent=\{inEvent\} \/>\}\s*<FrameOverlayHost store=\{float\} \/>/u,
    );
    expect(seating).toMatch(
      /<OverTabs>\s*(?:\{bar != null && \(\s*)?<SeatingMessageBar\s*place=\{\[\s*styles\.barPlace,[\s\S]{0,80}?bottom:\s*phoneTabBarClearance\(insets\.bottom\)\s*\+\s*tokens\.spaceSm/u,
    );
  });

  it('lifts the budget Send bar clear of the phone tab bar, as it sits outside the event body (sc-1300)', () => {
    const budget = readFileSync(join('src', 'components', 'budget', 'EventBudget.tsx'), 'utf8');

    expect(budget).toMatch(
      /styles\.sendBar,\s*\{\s*bottom:\s*phoneTabBarClearance\(insets\.bottom\)\s*\+\s*tokens\.spaceMd\s*\}/u,
    );
    expect(budget).toMatch(/<\/Screen>\s*\{bar\}/u);
    expect(budget).not.toContain('useUnderTabs');
  });

  it('floats the budget Send bar over the tab bar’s fade, as the demo’s overlay (sc-1300)', () => {
    const budget = readFileSync(join('src', 'components', 'budget', 'EventBudget.tsx'), 'utf8');

    expect(budget).toMatch(/<OverTabs>\s*<View\s*style=\{\[styles\.sendBar/u);
  });

  it('notices a notice left where it shows', () => {
    expect(answersInView('<ReadOut words={failed} interrupts>', 'words={failed}')).toBe(false);
    expect(
      answersInView('<AnswerInView>\n  <ReadOut words={failed} interrupts>', 'words={failed}'),
    ).toBe(true);
  });
});

/** For every `said`, the `answer` of the AnswerInView it sits in: null where that has none, undefined where it sits in none. */
function answersAround(text: string, said: string): (string | null | undefined)[] {
  return text
    .split(said)
    .slice(0, -1)
    .map((_part, index, parts) => {
      const before = parts.slice(0, index + 1).join(said);
      const opened = before.lastIndexOf('<AnswerInView');
      if (opened <= before.lastIndexOf('</AnswerInView>')) return undefined;
      const tag = /^<AnswerInView\b[^>]*>/u.exec(before.slice(opened))?.[0] ?? '';

      return /\banswer=\{([^}]*)\}/u.exec(tag)?.[1] ?? null;
    });
}

/** Whether the ReadOut saying `said` opens straight inside an AnswerInView. */
function answersInView(text: string, said: string): boolean {
  const at = text.indexOf(said);
  if (at < 0) return false;
  const opened = text.lastIndexOf('<ReadOut', at);

  return /<AnswerInView\b[^>]*>\s*$/u.test(text.slice(0, opened));
}

describe('the faces’ chip writes its count through moreChip (sc-48825)', () => {
  it('in Faces, so 1,321 left out reads 99+ inside its circle', () => {
    const summary = readFileSync(join(__dirname, 'components', 'Summary.tsx'), 'utf8');
    const faces = summary.slice(summary.indexOf('export function Faces('));

    expect(faces.slice(0, faces.indexOf('\n}\n'))).toContain('{moreChip(more)}');
  });
});

describe('a card’s sentence steps down rather than break a word (sc-37693)', () => {
  it('in CardSays, so 7 people never reads peopl / e at the largest text', () => {
    const summary = readFileSync(join(__dirname, 'components', 'Summary.tsx'), 'utf8');
    const says = summary.slice(summary.indexOf('export function CardSays('));

    expect(says.slice(0, says.indexOf('\n}\n'))).toContain('<WholeWords');
  });

  it.each(['SecurityCard.tsx', 'NotificationsCard.tsx'])(
    'in %s, whose heading beside the glyph is a CardSays, so Double authentification désactivée never reads authentifica / tion (sc-13281)',
    (file) => {
      const card = readFileSync(join(__dirname, 'components', file), 'utf8');

      expect(card).toContain('<CardSays');
      expect(card).not.toMatch(/<Text[\s>]/u);
    },
  );
});

describe('a screen still reading says so in words (sc-23279)', () => {
  it.each([
    ['app/lost-two-factor.tsx', "view.kind === 'loading'"],
    ['app/reset-password.tsx', "status.kind === 'checking'"],
    ['app/index.tsx', "launching === 'deciding'"],
  ])('%s shows Pending while %s', (file, reading) => {
    expect(showsPending(readFileSync(join(...file.split('/')), 'utf8'), reading)).toBe(true);
  });

  it('notices a read that shows an empty card or nothing', () => {
    expect(showsPending('if (a) return <AuthFrame>{null}</AuthFrame>;', 'a')).toBe(false);
    expect(showsPending('if (a) return null;\n  if (b) return <Pending />;', 'a')).toBe(false);
    expect(showsPending('if (a)\n    return (\n      <AuthFrame>\n        <Pending />', 'a')).toBe(
      true,
    );
  });
});

describe('every sign-in lands through nextAfterSignIn (sc-39703)', () => {
  it.each([
    'app/(sign-in)/sign-in.tsx',
    'app/reset-password.tsx',
    'src/components/ProviderSignIn.tsx',
    'src/steps/SignInSecondFactor.tsx',
  ])('%s', (file) => {
    const text = readFileSync(join(...file.split('/')), 'utf8');

    expect(
      /\bnextAfterSignIn\b/u.test(text) && !/\blandingFor\(/u.test(text),
      'Route signed-in tokens through nextAfterSignIn in src/challenge.ts, which owes Two-factor again and a held link.',
    ).toBe(true);
  });
});

/** Whether the branch that `reading` opens renders Pending before the next branch starts. */
function showsPending(text: string, reading: string): boolean {
  const at = text.indexOf(`if (${reading})`);
  if (at < 0) return false;

  const rest = text.slice(at + 1);
  const next = /\n\s*if \(/u.exec(rest);

  return /<Pending\b[^>]*\/>/u.test(rest.slice(0, next?.index));
}

function drawsFocusEdge(text: string): boolean {
  return (
    /\boutline(Width|Color)\b/u.test(text) ||
    (text.match(/\{[^{}]*\}/gu) ?? []).some(
      (style) =>
        /position: 'absolute'/u.test(style) &&
        /borderWidth: 2\b/u.test(style) &&
        /borderColor: tokens\.colorAccent\b/u.test(style),
    )
  );
}

describe('a failing check keeps the keys up on a field Android holds focused, over a Modal too (sc-40584)', () => {
  const text = readFileSync(join('src', 'components', 'Field.tsx'), 'utf8');
  const body =
    /export function focusChecked\([^)]*\): void \{([\s\S]*?)\n\}/u.exec(text)?.[1] ?? '';
  const from = body.indexOf("Platform.OS === 'android'");
  const android = from < 0 ? '' : body.slice(from, body.indexOf('return;', from));

  it('raises the keys there through the native focus command, with no blur first', () => {
    expect(android).toContain('raiseKeysOn(input);');
    expect(android).not.toMatch(/\.blur\(|Keyboard\.isVisible\(/u);
  });
});

describe('a Field given its error with the keys up says so to the screen keeping it above them (sc-111447)', () => {
  const text = readFileSync(join('src', 'components', 'Field.tsx'), 'utf8');
  const field = /export function Field\([\s\S]*?\n\}\n/u.exec(text)?.[0] ?? '';
  const outer = /<View\s+ref=\{field\}[\s\S]*?style=\{styles\.field\}/u.exec(field)?.[0] ?? '';
  const watch = readFileSync(join('src', 'components', 'focusedField.ts'), 'utf8');
  const hook = /export function useFocusedFieldWatch\([\s\S]*?\n\}\n/u.exec(watch)?.[0] ?? '';

  it('reports each fresh layout of the whole Field, its error and help included', () => {
    expect(field).toContain('const watch = useFocusedFieldWatch(field);');
    expect(outer).toContain('{...watch}');
    expect(hook).toContain('onLayout: () => fieldReshaped(field.current)');
  });
});

describe("a hidden measure reads a word at its own width, whatever the caller's style stretches (sc-37693)", () => {
  const text = readFileSync(join('src', 'components', 'Title.tsx'), 'utf8');
  const measured = /export function MeasuredWords\([\s\S]*?\n\}\n/u.exec(text)?.[0] ?? '';
  const word = /\n {2}word: \{([^}]*)\}/u.exec(text)?.[1] ?? '';

  it("ends every measured word's style with styles.word", () => {
    expect(measured).toMatch(/<Text\b[^>]*\bstyle=\{\[[^\]]*,\s*styles\.word\s*\]\}/u);
  });

  it('keeps styles.word at its natural width', () => {
    expect(
      word,
      'SectionHead stretches its title; measured stretched, a heading steps down to 18 at AX5.',
    ).toMatch(/alignSelf: 'flex-start'/u);
  });
});

describe("a section's hint is drawn in lines of whole points (sc-13281)", () => {
  const text = readFileSync(join('src', 'components', 'SummaryRows.tsx'), 'utf8');
  const foot = /export function SectionFoot\([\s\S]*?\n\}\n/u.exec(text)?.[0] ?? '';
  const footStyle = /\n {2}foot: \{([^}]*)\}/u.exec(text)?.[1] ?? '';

  it("gives SectionFoot's Text wholeLines", () => {
    expect(
      textTags(foot).map(({ markup }) => markup),
      'Without it the last line of a hint is clipped at the larger text sizes (QA #75205).',
    ).toEqual([expect.stringMatching(/\bwholeLines\b/u)]);
  });

  it('sets no line height of its own over it', () => {
    expect(footStyle).not.toMatch(/lineHeight/u);
  });
});

describe("a row's line under its title is drawn in lines of whole points (sc-94081)", () => {
  const text = readFileSync(join('src', 'components', 'SummaryRows.tsx'), 'utf8');
  const line = /\{line != null && \(([\s\S]*?)\n\s*\)\}/u.exec(text)?.[1] ?? '';

  it('gives the line its ratio through wholeLines', () => {
    expect(
      line,
      'At 14 × 1.4 the line is 19.6 pt, and iOS draws its last line cut with an empty line under it (qa3, #94027).',
    ).toMatch(/\bwholeLines=\{ROW_LINE\}/u);
  });

  it('sets no fractional line height under a title', () => {
    expect(text).not.toMatch(/\n {2}line: \{/u);
  });
});

describe('a pill with words grows with them rather than cutting them (sc-13281)', () => {
  const styleOf = (file: string, name: string) =>
    new RegExp(`\\n {2}${name}: \\{([^}]*)\\}`, 'u').exec(
      readFileSync(join('src', 'components', file), 'utf8'),
    )?.[1] ?? '';

  it.each([
    ['TodayParts.tsx', 'create', 'Créer votre premier événement (QA #76223)'],
    ['CreateWalkParts.tsx', 'tag', 'De cet appareil (QA #76223)'],
    ['TodayParts.tsx', 'needRow', 'a Needs you row at the ninth step'],
    ['TodayParts.tsx', 'chip', "an event card's count and stage at the ninth step"],
    ['TodayParts.tsx', 'chipSmall', "a tile's count and stage at the ninth step"],
    ['TodayParts.tsx', 'count', "Home's Needs you count of 10 or more at the ninth step"],
  ])('%s %s sets a least height, never a height', (file, name, seen) => {
    const style = styleOf(file, name);

    expect(style, seen).toMatch(/\bminHeight:/u);
    expect(style, seen).not.toMatch(/(?<![A-Za-z])height:/u);
  });

  it("lets an event card's chips take a second line rather than end in an ellipsis", () => {
    const text = readFileSync(join('src', 'components', 'TodayParts.tsx'), 'utf8');
    const chips =
      /function CountChip\([\s\S]*?\nfunction StageChip\([\s\S]*?\n\}\n/u.exec(text)?.[0] ?? '';

    expect(chips, 'En cours · 12 invités beside Publié on a 232-wide tile').toMatch(/StageChip/u);
    expect(chips).not.toMatch(/numberOfLines/u);
    expect(styleOf('TodayParts.tsx', 'tileChips')).toMatch(/flexWrap: 'wrap'/u);
    expect(styleOf('TodayParts.tsx', 'rowChips')).toMatch(/flexWrap: 'wrap'/u);
  });
});

describe("a field's label inside the box wraps and the box grows (sc-13281)", () => {
  const text = readFileSync(join('src', 'steps', 'InsideField.tsx'), 'utf8');
  const label = /<Text\s+size=\{LABEL_LARGE\}[\s\S]*?<\/Text>/u.exec(text)?.[0] ?? '';

  it("never ends Nom de l'organisation in an ellipsis at the ninth step (QA #77151)", () => {
    expect(label).toMatch(/onLayout=/u);
    expect(label).not.toMatch(/numberOfLines/u);
  });

  it('sizes the box and the space above the value from the label as drawn', () => {
    expect(text).toMatch(/minHeight: restingHeight/u);
    expect(text).toMatch(/\(restingHeight - labelHeight\) \/ 2/u);
    expect(text).toMatch(/\(labelHeight \* LABEL_SMALL\) \/ LABEL_LARGE/u);
  });
});

describe("TalkBack never lands on a field's label inside the box (sc-35415)", () => {
  const text = readFileSync(join('src', 'steps', 'InsideField.tsx'), 'utf8');

  it('names the field by its unseen copy and hides the label it draws', () => {
    expect(text).toMatch(/fieldName\(Platform\.OS, label, \{ labelID: nameID \}\)/u);
    expect(text).toMatch(
      /importantForAccessibility="no-hide-descendants"\s+style=\{\[styles\.label,/u,
    );
  });

  it('keeps the step scroll view a stop only while the form overflows, so TalkBack can still scroll to a field below the fold', () => {
    const step = readFileSync(join('src', 'steps', 'StepScreen.tsx'), 'utf8');

    expect(step).toMatch(/onContentSizeChange=\{\(_, height\) => setContentHeight\(height\)\}/u);
    expect(step).toMatch(
      /Platform\.OS === 'android' && contentHeight <= sizes\.shown \? 'no' : 'auto'/u,
    );
  });
});

describe('a replacement that lands on a plate reads as the demo’s chip (sc-59384)', () => {
  const tray = readFileSync(join(__dirname, 'components', 'NextTrayInHand.tsx'), 'utf8');
  const parts = readFileSync(join(__dirname, 'components', 'station', 'StationParts.tsx'), 'utf8');

  it('a tinted chip with an arrow, never plain text', () => {
    expect(tray).toContain(
      '<Chip status="instead" words={t(\'service.runOut.instead\', { item: item.instead })} />',
    );
    expect(parts).toContain("arrow: ['M5 12h14', 'm12 5 7 7-7 7'],");
    expect(parts).toMatch(/case 'instead':\n\s+return <Glyph paths=\{GLYPH\.arrow\}/u);
  });
});

describe('the Next tab draws each name through useNameColumn (sc-125245)', () => {
  const tray = readFileSync(join(__dirname, 'components', 'NextTrayInHand.tsx'), 'utf8');
  const body = (opening: string) => {
    const from = tray.slice(tray.indexOf(opening));

    return from.slice(0, from.indexOf('\n}\n'));
  };
  const item = body('function ItemRow(');
  const toFollow = item.slice(item.indexOf('if (item.toFollow) {'), item.indexOf('const notOn'));
  const marked = item.slice(item.indexOf('const notOn'));

  it('in ItemRow, so Plantain never reads Plantai / n beside On / Not on', () => {
    expect(item).toMatch(/const column = useNameColumn\(/u);
    expect(item).toContain('const nameColumn = [styles.name, { minWidth: column.minWidth }];');
    expect(marked).toContain('onLayout={column.onRow}');
    expect(marked).toContain('<View style={nameColumn}>');
  });

  it('in its To follow branch, so the name never breaks beside To follow', () => {
    expect(toFollow).toContain('onLayout={column.onRow}');
    expect(toFollow).toContain('style={nameColumn}');
  });

  it('in the at-table row, so Adeyemi-Okonkwo never reads Adeye / mi-Okonkwo beside the stage', () => {
    const guest = body('function GuestBeside(');

    expect(body('function AtTable(')).toContain('<GuestBeside name={who}>');
    expect(guest).toMatch(/const column = useNameColumn\(/u);
    expect(guest).toContain('onLayout={column.onRow}');
    expect(guest).toContain('style={[styles.name, { minWidth: column.minWidth }]}');
  });
});

describe('useNameColumn measures each name through namePieces (sc-125245)', () => {
  const hook = readFileSync(join(__dirname, 'components', 'NameColumn.tsx'), 'utf8');

  it('so Adeyemi-Okonkwo never reads Adeye / mi-Okonkwo on Android (QA #126467)', () => {
    expect(hook.match(/namePieces\(line\.text, Platform\.OS\)/gu)).toHaveLength(2);
    expect(hook).not.toMatch(/piecesIn\(/u);
  });
});

describe('the phone seating List reads whole at the largest text (sc-4027)', () => {
  const seating = readFileSync(
    join(__dirname, 'components', 'seating', 'EventSeating.tsx'),
    'utf8',
  );

  it("puts 'n of m' and Seats under a row's line from AX1 on, leaving nothing trailing it", () => {
    expect(seating).toContain('const grown = useAccessibilitySizes();');
    expect(seating).toMatch(/trail=\{\s*grown \? undefined :/u);
    expect(seating).toMatch(
      /: grown \? \(\s*<View style=\{styles\.rowButtons\}>\{seats\}<\/View>/u,
    );
  });

  it('stacks the three List tabs from AX1 on', () => {
    expect(seating).toMatch(/onPick=\{setTab\}\s*stacked=\{grown\}/u);
  });
});
