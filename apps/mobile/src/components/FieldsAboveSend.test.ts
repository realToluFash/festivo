import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { restingOffset } from '../kit/fieldsAboveSend.ts';
import { barFits, dockInline } from '../kit/keyboard.ts';

const read = (...path: string[]) => readFileSync(join(...path), 'utf8');
const redeem = read('src', 'components', 'Redeem.tsx');
const demo = read('src', 'demo', 'doorCode', 'Redeem.tsx');
const fields = read('src', 'components', 'FieldsAboveSend.tsx');

describe('the event step keeps Your name and the number row above Send code with the keys up (sc-97734)', () => {
  it('lifts the refusal, Your name and the number row as one group, in the product and its demo alike', () => {
    for (const source of [redeem, demo]) {
      expect(source).toMatch(/<FieldsAboveSend refs=\{blocks\} style=\{styles\.fields\}>/u);
      expect(source).toMatch(/<View ref=\{refusalBlock\}>\s*<Refused/u);
      expect(source).toMatch(/<View ref=\{nameBlock\}>\s*<InsideField/u);
      expect(source).toMatch(/<View ref=\{numberBlock\}>/u);
    }
    expect(demo).not.toMatch(/KeysUp/u);
  });

  it('keeps the landing toast covering the step, as the focused-field lift it replaces did (sc-37983)', () => {
    expect(fields).toMatch(/watchLandingToastTop\(lift\)/u);
    expect(fields).toMatch(
      /const shown = Math\.min\(\s*shownEnd\(keys, \{ y: frame\.top, height: frame\.height \}\),\s*landingToastTop\(\) \?\? Infinity,\s*\);/u,
    );
  });

  it("gives the step's dock rule the focused field's block, label and line included, never the kept tier (sc-7099)", () => {
    expect(fields).toMatch(/scroll\.focusedGroup\.forEach\(\(needs\) => needs\(dockHeight\)\)/u);
    expect(fields).not.toMatch(/needs\(kept/u);
  });

  it('undocks Send code on the SE at the largest text once the dock hears the 204pt field block (QA: field 77-281pt, foot 152pt, keys at 418pt)', () => {
    const margin = 24;
    const scrollTop = 77;
    const room = 418 - scrollTop;
    expect(barFits({ room, field: 204, bar: 152, margin })).toBe(false);
    expect(barFits({ room, field: 0, bar: 152, margin })).toBe(true);
  });

  it('applies the rule from the top once a typed character has settled', () => {
    expect(read('src', 'steps', 'InsideField.tsx')).toMatch(
      /onChangeText\?\.\(text\);\s+fieldTyped\(\);/u,
    );
    expect(fields).toMatch(/setTimeout\(\(\) => void restFromTop\(\), SETTLED_MS\)/u);
    expect(fields).toMatch(/watchFocusedFieldTyped\(restSettled\)/u);
    expect(restingOffset('stays')).toBe(0);
  });

  it('applies the rule from the top once a focus change has settled, as Return from an empty Your name lands on Mobile number (qa8 #159733)', () => {
    expect(fields).toMatch(/watchFocusedField\(\(\) => \{\s*lift\(\);\s*restSettled\(\);\s*\}\)/u);
  });

  it('still lands with Your name focused, and signed in shows no field', () => {
    expect(redeem).toMatch(/autoFocus=\{step\.typed == null\}/u);
    expect(redeem).toMatch(/\{!signedIn && \(\s*<View ref=\{nameBlock\}>/u);
    expect(redeem).toMatch(/\{!signedIn && \(\s*<View ref=\{numberBlock\}>/u);
  });
});

describe('the dock gate reads the field group when the focused input measures 0 (sc-97734)', () => {
  const step = read('src', 'steps', 'StepScreen.tsx');

  it('reads the group, not the input alone', () => {
    expect(step).toContain('dockInline({');
    expect(step).not.toContain('sizes.field > 0');
  });

  it('undocks with the input measuring 0 and the group at the SE largest-text numbers QA logged', () => {
    const sizes = { shown: 190.5, foot: 179.5, field: 0, group: 206 };
    const gate = { keysUp: true, hasFoot: true, inline: false, margin: 12 };
    expect(dockInline({ ...gate, sizes })).toBe(true);
    expect(dockInline({ ...gate, sizes: { ...sizes, group: 0 } })).toBe(false);
    expect(dockInline({ ...gate, keysUp: false, sizes })).toBe(false);
  });
});

describe('after a sign-out, the event step keeps what the keys leave of the focused field with the status (sc-116575)', () => {
  it('hands the status rule the focused field as the keys leave it, not its whole block', () => {
    expect(fields).toMatch(
      /offsetKeepingStatus\(\{[\s\S]*?field: focusedInView\(fields, room, tokens\.spaceLg\)/u,
    );
    expect(fields).not.toMatch(/field: focusedBlock\(/u);
  });
});

describe('a check on the event step leaves the scroll to its own rule (sc-97734, pm 1 Dec)', () => {
  const screen = read('src', 'components', 'Screen.tsx');

  it('lifts the group on a check, and the check makes no scroll to the whole box after it', () => {
    expect(fields).toMatch(/scroll\.checkedLifts\.add\(lift\)/u);
    expect(fields).toMatch(/scroll\.checkedLifts\.delete\(lift\)/u);
    expect(screen).toMatch(/cancel = checkedIntoView\(scroll, field, inView, jump\)/u);
  });

  it('hands the rule where the typed text starts under the label inside the box', () => {
    expect(fields).toMatch(/textTop: focusedFieldTextTop\(\)/u);
    expect(read('src', 'steps', 'InsideField.tsx')).toMatch(
      /fieldFocused\(box\.current, textTop\)[\s\S]*?paddingTop: textTop,/u,
    );
  });

  it('reports where the typed text starts again as the label rewraps while the field keeps the focus', () => {
    expect(read('src', 'steps', 'InsideField.tsx')).toMatch(
      /useEffect\(\(\) => focusedTextMoved\(box\.current, textTop\), \[textTop\]\)/u,
    );
  });
});

describe('a turn rests the event step again, whatever the person had scrolled to (sc-154140)', () => {
  it('applies the rule from the top once the turn has settled, each lift putting that off', () => {
    expect(fields).toMatch(/restingOffset\(await measure\(scroll, refs, last, 0\)\)/u);
    expect(fields).toMatch(/const turn = restAfterTurn\(restFromTop\);/u);
    expect(fields).toMatch(/watchTurn\(turn\.turned\)/u);
    expect(fields).toMatch(/liftNow\(\);\s+turn\.moved\(\);/u);
  });

  it('keeps the step from scrolling back to where it sat before the turn', () => {
    expect(read('src', 'steps', 'StepScreen.tsx')).toMatch(/watchTurn\(dip\.turned\)/u);
  });
});

describe('with no on-screen keys, the event step leaves Send code docked (sc-121298)', () => {
  const step = read('src', 'steps', 'StepScreen.tsx');

  it('feeds the dock from the on-screen keys, not from any keyboard', () => {
    expect(step).toMatch(/const keysOnScreen = useOnScreenKeysUp\(\);/u);
    expect(step).toMatch(/dockInline\(\{\s*keysUp: keysOnScreen,/u);
  });
});

describe('a sheet step keeps Back clear of its heading on iPadOS 27 (sc-155979)', () => {
  it("opens the step page with the childless view that ends react-native-screens' first-subview scroll search", () => {
    expect(read('src', 'steps', 'StepScreen.tsx')).toMatch(
      /<View\s+ref=\{page\}[^>]*>\s*\{inSheet && \(\s*(?:\/\/[^\n]*\n\s*)?<View\s+collapsable=\{false\}[^>]*\/>\s*\)\}/u,
    );
  });
});
