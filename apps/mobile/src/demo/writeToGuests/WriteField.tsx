import {
  type ReactNode,
  type RefObject,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { StyleSheet, type TextInputInstance } from 'react-native';

import { TextField } from '../../components/Field.tsx';
import { fieldTyped } from '../../components/focusedField.ts';
import { Text } from '../../components/Text.tsx';
import {
  type TokenNames,
  fieldHint,
  fieldOfWire,
  fieldWire,
  holdsBraces,
  keepWhole,
  outsideToken,
  tokenSpans,
} from '../../kit/messageField.ts';
import { tokens } from '../../theme/tokens.ts';
import type { Say } from './writeWords.ts';

export const FIELD_BLANK = 4;
export const lineOf = (size: number) => size * 1.5;

export function tokenNames(t: Say): TokenNames {
  return {
    greeting: t('eventMessages.token.greeting'),
    event: t('eventMessages.token.event'),
    date: t('eventMessages.token.date'),
    hosts: t('eventMessages.token.hosts'),
  };
}

/** The text in runs, a token's own apart from the words around it. */
export function piecesOf(text: string, names: TokenNames): { text: string; token: boolean }[] {
  const pieces: { text: string; token: boolean }[] = [];
  let from = 0;
  for (const span of tokenSpans(text, names)) {
    if (span.from > from) pieces.push({ text: text.slice(from, span.from), token: false });
    pieces.push({ text: text.slice(span.from, span.to), token: true });
    from = span.to;
  }
  if (from < text.length) pieces.push({ text: text.slice(from), token: false });

  return pieces;
}

/** A field's text with its tokens marked. */
export function tokenRuns(text: string, names: TokenNames, size: number): ReactNode[] {
  return piecesOf(text, names).map((piece, index) =>
    piece.token ? (
      <Text
        key={index}
        size={size}
        weight="semibold"
        maxFontSizeMultiplier={1}
        style={styles.token}
      >
        {piece.text}
      </Text>
    ) : (
      piece.text
    ),
  );
}

/** The app's Message field on these boards: typed text and the tokens only Insert makes, each one run taken whole. */
export function MessageField({
  t,
  wire,
  wrong,
  size,
  fieldRef,
  caretRef,
  onCaret,
  onWire,
}: {
  t: Say;
  wire: string;
  wrong: boolean;
  size: number;
  fieldRef: RefObject<TextInputInstance | null>;
  /** Where Insert puts a token, and where the caret goes once one is in. */
  caretRef: RefObject<{ at: number; next: number | null }>;
  onCaret: (at: number) => void;
  onWire: (wire: string) => void;
}) {
  const names = tokenNames(t);
  const text = fieldOfWire(wire, names);
  const latest = useRef(text);
  const backspace = useRef(false);
  // Counted, not compared by the words: words that go and come back at once are measured again too.
  const [change, setChange] = useState({ text, count: 0 });
  if (change.text !== text) setChange({ text, count: change.count + 1 });
  const measured = useDeferredValue(change.count);
  const hint = fieldHint(
    text,
    names,
    (token) => t('eventMessages.tokenHint', { token }),
    holdsBraces(text, names) ? t('eventMessages.typedBraces') : null,
  );

  useLayoutEffect(() => {
    latest.current = text;
  }, [text]);
  useEffect(() => {
    const { next } = caretRef.current;
    if (next == null) return;
    caretRef.current = { at: next, next: null };
    fieldRef.current?.setSelection(next, next);
  }, [text, caretRef, fieldRef]);

  return (
    <TextField
      ref={fieldRef}
      wrong={wrong}
      multiline
      scrollEnabled={false}
      allowFontScaling={false}
      placeholder={t('eventMessages.writeToGuests')}
      placeholderTextColor={tokens.colorInkTertiary}
      autoCapitalize="sentences"
      accessibilityLabel={t('eventMessages.message')}
      accessibilityHint={hint === '' ? undefined : hint}
      onKeyPress={(event) => {
        backspace.current = event.nativeEvent.key === 'Backspace';
      }}
      onChangeText={(typed) => {
        const kept = keepWhole(latest.current, typed, names, backspace.current);
        backspace.current = false;
        latest.current = kept.text;
        if (kept.text !== typed) caretRef.current = { at: kept.caret, next: kept.caret };
        fieldTyped();
        onWire(fieldWire(kept.text, names));
      }}
      onSelectionChange={(event) => {
        const { start, end } = event.nativeEvent.selection;
        const at = outsideToken(latest.current, start, names);
        const to = outsideToken(latest.current, end, names);
        if (at !== start || to !== end) fieldRef.current?.setSelection(at, to);
        caretRef.current = { ...caretRef.current, at: to };
        onCaret(to);
      }}
      style={[
        styles.field,
        { fontSize: size, lineHeight: lineOf(size) },
        measured !== change.count && styles.toMeasure,
      ]}
      testID="demo.write.body"
    >
      {tokenRuns(text, names, size)}
    </TextField>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 44,
    paddingVertical: FIELD_BLANK,
    paddingHorizontal: 0,
    borderWidth: 0,
    borderRadius: 0,
    backgroundColor: 'transparent',
    textAlignVertical: 'top',
  },
  // iOS measures a field by the words it had before the ones it is given, so of two letters at once the second can start a line there is no room for. A height no words reach, put on and taken off, has it measured again.
  toMeasure: { maxHeight: 100_000 },
  token: { color: tokens.colorAccentText, backgroundColor: tokens.colorAccentTint },
});
