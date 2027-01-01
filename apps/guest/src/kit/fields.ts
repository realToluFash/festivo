import { LOOK } from '../look/look.ts';

export function fieldDefaults(os: string) {
  return {
    disableFullscreenUI: true,
    cursorColor: LOOK.ink,
    // Android paints this solid over the selected words.
    selectionColor: os === 'android' ? `${LOOK.ink}40` : LOOK.ink,
    selectionHandleColor: LOOK.ink,
    placeholderTextColor: LOOK.second,
    autoCorrect: false,
    spellCheck: false,
  } as const;
}

/** TalkBack reads a label in place of what a field holds, so there an empty field is named by its placeholder. */
export function fieldName(os: string, name: string, shown: { placeholder?: string }) {
  return {
    accessibilityLabel: os === 'android' && shown.placeholder != null ? undefined : name,
  };
}

/** An iPad's number pad floats, and a tap beside it only closes it, so a code there takes the full keyboard's figures. */
export function codeProps(os: string, pad: boolean) {
  return {
    ...fieldDefaults(os),
    keyboardType: pad ? 'numbers-and-punctuation' : 'number-pad',
    textContentType: 'oneTimeCode',
    autoCapitalize: 'none',
  } as const;
}
