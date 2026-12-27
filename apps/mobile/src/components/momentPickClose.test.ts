import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./MomentPick.tsx', import.meta.url), 'utf8');
const layer = source.slice(
  source.indexOf('export function PickerLayer'),
  source.indexOf('export function MomentBox'),
);

describe('every close of the picker card keeps the value it shows (sc-22146)', () => {
  it('a tap on the dimmed area and the escape gesture take the held value, as Done does', () => {
    expect(layer).toContain('onPress={done}');
    expect(layer).toContain('onAccessibilityEscape={done}');
    expect(layer).toContain('onAccessibilityTap={done}');
    expect(layer).not.toMatch(
      /onPress=\{onClose\}|onAccessibilityEscape=\{onClose\}|onAccessibilityTap=\{onClose\}/,
    );
  });

  it('the dimmed area is read as the Done words, never Cancel', () => {
    expect(layer).not.toContain('frame.cancel');
    expect(layer.match(/accessibilityLabel=\{t\('eventForm\.pickerDone'\)\}/)).not.toBeNull();
  });

  it('the modal holds the dimmed area as well as the card, so VoiceOver can read and activate it', () => {
    const modal = layer.indexOf('accessibilityViewIsModal');
    expect(modal).toBeGreaterThan(-1);
    expect(modal).toBeLessThan(layer.indexOf('<Pressable'));
    expect(layer.match(/accessibilityViewIsModal/g)).toHaveLength(1);
  });

  it('focus goes back to the button that opened the card', () => {
    expect(layer).toContain('moveScreenReaderFocus(back?.current ?? null)');
  });

  it('the opener is kept as its ref, read when focus moves, because the empty box is replaced by the filled one', () => {
    const edits = readFileSync(new URL('./EventEdits.tsx', import.meta.url), 'utf8');
    expect(edits).toContain('rememberOpener(own)');
    expect(edits).not.toContain('rememberOpener(own.current)');
  });
});
