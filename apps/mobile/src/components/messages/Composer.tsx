import type { GuestMessageChannel, GuestMessageCheck } from '@soirely/api-client';
import { INSERTABLE_TOKENS, MESSAGE_MAXIMUM, SUBJECT_MAXIMUM, numberFormat } from '@soirely/domain';
import { type Ref, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { currentLocale } from '../../i18n/index.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { TO_CHOICES, TO_WORD, type ToChoice, type Written } from '../../kit/guestMessages.ts';
import {
  type TokenNames,
  fieldOfWire,
  fieldHint,
  fieldWire,
  holdsBraces,
  keepWhole,
  outsideToken,
  tokenSpans,
} from '../../kit/messageField.ts';
import { tokens } from '../../theme/tokens.ts';
import { FieldError, TextField, type TextFieldProps } from '../Field.tsx';
import { putKeysAway } from '../keyboardWatch.ts';
import { Glyph } from '../Glyph.tsx';
import { MessageGlyph } from '../MessageMarks.tsx';
import { RadioMark } from '../RadioMark.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Pill, RoundButton } from '../SettingsParts.tsx';
import { Sheet } from '../Sheet.tsx';
import { type Anchor, AnchoredMenu, Row, TextAction, anchorUnder } from '../Summary.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { MeasuredWords } from '../Title.tsx';
import { LetThemKnowBy, ReachLines } from './LetThemKnowBy.tsx';

const INK2 = tokens.colorInkSecondary;

export type Counts = Record<ToChoice, number | null>;

export function useChip(): (to: ToChoice, counts: Counts) => string {
  const { t } = useTranslation();

  return (to, counts) => {
    const count = counts[to];

    return count == null
      ? t(TO_WORD[to])
      : `${t(TO_WORD[to])} · ${numberFormat(currentLocale()).format(count)}`;
  };
}

export function SendButton({
  on,
  onPress,
  why = null,
  ref,
  testID,
}: {
  on: boolean;
  onPress?: (() => void) | undefined;
  why?: string | null;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  const { t } = useTranslation();

  return (
    <Pressable
      ref={ref}
      onPress={on ? onPress : undefined}
      disabled={!on}
      style={({ pressed }) => [styles.send, !on && styles.sendOff, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={
        why == null ? t('eventMessages.send') : `${t('eventMessages.send')}, ${why}`
      }
      accessibilityState={{ disabled: !on }}
      testID={testID}
    >
      <MessageGlyph
        name="send"
        size={20}
        ink={on ? tokens.colorInkOnDark : tokens.colorInkTertiary}
        weight={2.4}
      />
    </Pressable>
  );
}

function ToChip({
  text,
  onPress,
  ref,
  open = false,
  off = false,
  locked = false,
}: {
  text: string;
  onPress: () => void;
  ref?: Ref<ViewInstance> | undefined;
  open?: boolean;
  off?: boolean;
  /** A follow-up's To, the first message's audience: a chip that does not open. */
  locked?: boolean;
}) {
  const { t } = useTranslation();

  if (locked)
    return (
      <View
        ref={ref}
        style={styles.toChip}
        accessible
        accessibilityLabel={`${t('eventMessages.to')}, ${text}`}
        testID="messages.to"
      >
        <Text size={14} weight="semibold" accessible={false} style={styles.accent}>
          {text}
        </Text>
      </View>
    );

  return (
    <Pressable
      ref={ref}
      onPress={off ? undefined : onPress}
      disabled={off}
      style={({ pressed }) => [styles.toChip, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${t('eventMessages.to')}, ${text}`}
      accessibilityState={{ expanded: open, disabled: off }}
      testID="messages.to"
    >
      <Text size={14} weight="semibold" accessible={false} style={styles.accent}>
        {text}
      </Text>
      <Glyph name="down" size={14} ink={tokens.colorAccentText} weight={2.6} />
    </Pressable>
  );
}

/** The To line, then Let them know by and what the ticks reach (sc-126757). Its picker is drawn by the page: on a phone the keys moving To in or out of the conversation remount this, and a sheet remounted as it opens leaves an invisible window over the screen (sc-32077). */
export function ToHead({
  to,
  counts,
  picking,
  chipRef,
  onPicking,
  channels,
  onChannels,
  reach,
  locked = null,
}: {
  to: ToChoice;
  picking: boolean;
  counts: Counts;
  chipRef: RefObject<ViewInstance | null>;
  onPicking: (picking: boolean) => void;
  channels: readonly GuestMessageChannel[];
  onChannels: (next: GuestMessageChannel[]) => void;
  reach: GuestMessageCheck | null;
  /** A follow-up's chip, which does not open: it goes to whom the first message went. */
  locked?: string | null;
}) {
  const { t } = useTranslation();
  const chip = useChip();
  const phone = useLayout().kind === 'phone';

  if (locked != null)
    return (
      <View style={styles.headRow}>
        <View style={styles.toWord}>
          <Text size={14} weight="semibold" style={styles.secondary}>
            {t('eventMessages.to')}
          </Text>
        </View>
        <ToChip ref={chipRef} text={locked} locked onPress={() => undefined} />
      </View>
    );

  return (
    <View style={styles.head}>
      <View style={styles.headRow}>
        <View style={styles.toWord}>
          <Text size={14} weight="semibold" style={styles.secondary}>
            {t('eventMessages.to')}
          </Text>
        </View>
        <ToChip
          ref={chipRef}
          text={chip(to, counts)}
          open={picking}
          onPress={() => {
            if (phone) putKeysAway();
            onPicking(true);
          }}
        />
        {counts[to] === 0 && (
          <View style={styles.nobody} testID="messages.nobody">
            <Glyph name="info" size={15} ink={INK2} weight={2.2} />
            <Text size={14} weight="semibold" style={[styles.secondary, styles.shrink]}>
              {t('eventMessages.nobodyMatches')}
            </Text>
          </View>
        )}
      </View>
      <LetThemKnowBy channels={channels} onChange={onChannels} />
      {reach != null && counts[to] !== 0 && <ReachLines check={reach} channels={channels} />}
    </View>
  );
}

/** To as a radio group with each count, focus on the picked choice: a sheet on the phone, a menu under the chip on the iPad. */
export function ToPicker({
  open,
  to,
  counts,
  opener,
  onChoose,
  onClose,
}: {
  open: boolean;
  to: ToChoice;
  counts: Counts;
  opener: RefObject<ViewInstance | null>;
  onChoose: (to: ToChoice) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const phone = kind === 'phone';
  const picked = useRef<ViewInstance>(null);
  const [at, setAt] = useState<Anchor | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    // The chip may only just have mounted, so it is measured once it has laid out.
    const measure = phone ? undefined : setTimeout(() => anchorUnder(opener, setAt), 300);
    const later = setTimeout(() => moveScreenReaderFocus(picked.current), 600);

    return () => {
      clearTimeout(measure);
      clearTimeout(later);
    };
  }, [open, phone, opener]);

  const body = (
    <View style={phone ? styles.sheetBody : styles.menuBody}>
      <View style={styles.sheetHead}>
        <Text size={17} weight="bold" accessibilityRole="header" style={styles.grow}>
          {t('eventMessages.to')}
        </Text>
        <RoundButton
          glyph="x"
          label={t('eventMessages.closeTo')}
          onPress={onClose}
          testID="messages.to.close"
        />
      </View>
      <View accessibilityRole="radiogroup">
        {TO_CHOICES.map((choice) => {
          const count = counts[choice];
          const value = count == null ? '' : numberFormat(currentLocale()).format(count);

          return (
            <Row
              key={choice}
              ref={choice === to ? picked : undefined}
              title={t(TO_WORD[choice])}
              lead={<RadioMark on={choice === to} />}
              value={value === '' ? undefined : value}
              accent={choice === to}
              pad={tokens.spaceSm}
              onPress={() => onChoose(choice)}
              accessibilityRole="radio"
              accessibilityState={{ checked: choice === to }}
              accessibilityLabel={[t(TO_WORD[choice]), value].filter(Boolean).join(', ')}
              testID={`messages.to.${choice}`}
            />
          );
        })}
      </View>
    </View>
  );

  if (phone)
    return (
      <Sheet
        open={open}
        onClose={onClose}
        scrimLabel={t('eventMessages.closeTo')}
        opener={opener}
        testID="messages.toSheet"
      >
        {body}
      </Sheet>
    );

  return (
    <AnchoredMenu
      at={open ? at : null}
      onClose={onClose}
      opener={opener}
      width={360}
      align="start"
      testID="messages.toPopover"
    >
      {body}
    </AnchoredMenu>
  );
}

export type FieldWords = Partial<Record<'subject' | 'message', string>>;

/** The composer: the Subject over a hairline, the words, then Send. Neither field stops the typing or cuts a paste. */
export function NewComposer({
  written,
  refused,
  tight,
  busy,
  tools,
  autoFocus,
  subjectRef,
  bodyRef,
  sendRef,
  insertRef,
  previewOff,
  onWrite,
  onCaret,
  onInsert,
  onPreview,
  onSend,
  editing,
  held = false,
}: {
  written: Written;
  refused: FieldWords;
  tight: boolean;
  busy: boolean;
  /** Read in full ink, nothing typed taken, while Soirely answers the check's Send (sc-134695). */
  held?: boolean;
  /** Without Send while the check is up, which has its own. */
  tools: boolean;
  autoFocus: boolean;
  subjectRef: RefObject<TextInputInstance | null>;
  bodyRef: RefObject<TextInputInstance | null>;
  sendRef: RefObject<ViewInstance | null>;
  insertRef: RefObject<ViewInstance | null>;
  /** Preview is off: `quiet` while To matches nobody, whose row already says so; otherwise the line said beside it. */
  previewOff: { quiet: true } | { line: string } | null;
  onWrite: (next: Partial<Written>) => void;
  onCaret: (at: number) => void;
  onInsert: () => void;
  onPreview: () => void;
  onSend: () => void;
  /** A Scheduled message open in the box: Change when and Save in place of Send (sc-3963). */
  editing?: { onChangeWhen: () => void; onSave: () => void } | undefined;
}) {
  const { t } = useTranslation();
  const names = useTokenNames();
  const braces = holdsBraces(fieldOfWire(written.message, names), names);
  const [focused, setFocused] = useState(0);
  const [room, setRoom] = useState<number | null>(null);
  const [needs, setNeeds] = useState<number | null>(null);
  // Beside Send only on one line; otherwise under the row whole, so no word breaks (sc-32077).
  const pageLineBeside = room == null || needs == null || needs <= room;
  const on = written.message.trim() !== '';
  const focus = {
    onFocus: () => setFocused((count) => count + 1),
    onBlur: () => setFocused((count) => Math.max(count - 1, 0)),
  };

  return (
    <View style={[styles.composer, focused > 0 && styles.composerOn]}>
      <View style={styles.subjectRow}>
        <TextField
          {...focus}
          ref={subjectRef}
          submitting={held}
          wrong={refused.subject != null}
          value={written.subject}
          onChangeText={(subject) => onWrite({ subject })}
          placeholder={t('eventMessages.subject')}
          autoCapitalize="sentences"
          returnKeyType="next"
          onSubmitEditing={() => bodyRef.current?.focus()}
          style={[styles.bare, styles.subject]}
          accessibilityLabel={t('eventMessages.subject')}
          testID="messages.subject"
        />
        {refused.subject != null && (
          <View style={styles.under}>
            <FieldError message={refused.subject} />
          </View>
        )}
      </View>
      <TokenField
        {...focus}
        fieldRef={bodyRef}
        submitting={held}
        wrong={refused.message != null}
        wire={written.message}
        braces={braces}
        onWire={(message) => onWrite({ message })}
        onCaret={onCaret}
        placeholder={t('eventMessages.writeToGuests')}
        multiline
        autoFocus={autoFocus}
        autoCapitalize="sentences"
        style={[styles.bare, styles.body, tight && styles.bodyTight]}
        label={t('eventMessages.message')}
        testID="messages.body"
      />
      {refused.message != null && (
        <View style={styles.under}>
          <FieldError message={refused.message} />
        </View>
      )}
      {braces && (
        <View style={styles.under}>
          <Text
            size={tokens.typeSmall.size}
            style={[styles.secondary, styles.bracesWords]}
            accessible={false}
            importantForAccessibility="no"
            testID="messages.braces"
          >
            {t('eventMessages.typedBraces')}
          </Text>
        </View>
      )}
      {tools && (
        <View style={[styles.tools, editing != null && styles.toolsWrap]}>
          <TextAction
            ref={insertRef}
            label={t('eventMessages.insert')}
            renderMark={(ink) => <MessageGlyph name="braces" size={17} ink={ink} weight={2.1} />}
            onPress={onInsert}
            testID="messages.insert"
          />
          <TextAction
            label={t('eventMessages.preview')}
            glyph="eye"
            onPress={onPreview}
            off={!on || previewOff != null}
            testID="messages.preview"
          />
          {editing == null ? (
            <>
              <View
                style={styles.grow}
                onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
              >
                {pageLineBeside && (
                  <Text size={13} weight="medium" style={[styles.secondary, styles.goes]}>
                    {t('eventMessages.goesOnTheirPage')}
                  </Text>
                )}
              </View>
              <SendButton ref={sendRef} on={!busy && on} onPress={onSend} testID="messages.send" />
            </>
          ) : (
            <>
              <TextAction
                label={t('eventMessages.changeWhen')}
                glyph="clock"
                onPress={editing.onChangeWhen}
                testID="messages.changeWhen"
              />
              <View style={styles.saveAt}>
                <Pill
                  label={t('eventMessages.save')}
                  height={tokens.sizeHit}
                  full={false}
                  kind={!busy && on ? 'primary' : 'off'}
                  onPress={editing.onSave}
                  testID="messages.saveScheduled"
                />
              </View>
            </>
          )}
        </View>
      )}
      {tools && editing == null && !pageLineBeside && (
        <Text
          size={13}
          weight="medium"
          style={[styles.secondary, styles.goes]}
          testID="messages.goesUnder"
        >
          {t('eventMessages.goesOnTheirPage')}
        </Text>
      )}
      {tools && editing == null && (
        <MeasuredWords
          words={[t('eventMessages.goesOnTheirPage')]}
          size={13}
          weight="medium"
          onWidth={(_, width) => setNeeds(width)}
        />
      )}
      {tools && previewOff != null && 'line' in previewOff && (
        <View style={styles.previewOff} testID="messages.previewOff">
          <Glyph name="info" size={15} ink={INK2} weight={2.2} />
          <Text
            size={13.5}
            weight="medium"
            style={[styles.secondary, styles.grow, styles.offWords]}
          >
            {previewOff.line}
          </Text>
        </View>
      )}
    </View>
  );
}

/** Each token's word as the Message field shows it. */
export function useTokenNames(): TokenNames {
  const { t } = useTranslation();

  return Object.fromEntries(
    INSERTABLE_TOKENS.map((token) => [token, t(`eventMessages.token.${token}`)]),
  ) as Record<keyof TokenNames, string>;
}

/** The Message: typed text and the tokens only Insert makes, each one run taken whole, the caret kept at its edges. */
function TokenField({
  label,
  wire,
  braces,
  fieldRef,
  onWire,
  onCaret,
  ...rest
}: Omit<TextFieldProps, 'value' | 'onChangeText' | 'children' | 'accessibilityLabel'> & {
  label: string;
  wire: string;
  /** Typed braces stand, so the field says the braces line after its tokens' lines. */
  braces: boolean;
  fieldRef: RefObject<TextInputInstance | null>;
  onWire: (wire: string) => void;
  onCaret: (at: number) => void;
}) {
  const { t } = useTranslation();
  const names = useTokenNames();
  const text = fieldOfWire(wire, names);
  const caretTo = useRef<number | null>(null);
  const latest = useRef(text);
  const backspace = useRef(false);
  const hint = fieldHint(
    text,
    names,
    (token) => t('eventMessages.tokenHint', { token }),
    braces ? t('eventMessages.typedBraces') : null,
  );
  const pieces: { text: string; token: boolean }[] = [];
  let from = 0;

  for (const span of tokenSpans(text, names)) {
    if (span.from > from) pieces.push({ text: text.slice(from, span.from), token: false });
    pieces.push({ text: text.slice(span.from, span.to), token: true });
    from = span.to;
  }
  if (from < text.length) pieces.push({ text: text.slice(from), token: false });

  useLayoutEffect(() => {
    latest.current = text;
  }, [text]);

  useEffect(() => {
    const at = caretTo.current;
    if (at == null) return;
    caretTo.current = null;
    fieldRef.current?.setSelection(at, at);
  }, [text, fieldRef]);

  return (
    <TextField
      {...rest}
      ref={fieldRef}
      accessibilityLabel={label}
      accessibilityHint={hint === '' ? undefined : hint}
      onKeyPress={(event) => {
        backspace.current = event.nativeEvent.key === 'Backspace';
      }}
      onChangeText={(next) => {
        const kept = keepWhole(latest.current, next, names, backspace.current);
        backspace.current = false;
        latest.current = kept.text;
        if (kept.text !== next) caretTo.current = kept.caret;
        onWire(fieldWire(kept.text, names));
      }}
      onSelectionChange={(event) => {
        const { start, end } = event.nativeEvent.selection;
        const at = outsideToken(latest.current, start, names);
        const to = outsideToken(latest.current, end, names);
        if (at !== start || to !== end) fieldRef.current?.setSelection(at, to);
        onCaret(to);
      }}
    >
      {pieces.map((piece, at) =>
        piece.token ? (
          <Text key={at} size={16} weight="semibold" style={styles.tokenRun}>
            {piece.text}
          </Text>
        ) : (
          piece.text
        ),
      )}
    </TextField>
  );
}

export function useLimitWords(): Record<'subject' | 'message', string> {
  const { t } = useTranslation();

  return {
    subject: t('eventMessages.subjectTooLong', { count: SUBJECT_MAXIMUM }),
    message: t('eventMessages.messageTooLong', { count: MESSAGE_MAXIMUM }),
  };
}

export function MiniComposer({
  to,
  reason,
  off: held = false,
  placeholder: words,
  locked = false,
  onOpen,
}: {
  to: string;
  off?: boolean;
  reason: string | null;
  /** Write a follow-up under a sent message; Write to your guests otherwise. */
  placeholder?: string | undefined;
  locked?: boolean;
  onOpen: (picking: boolean) => void;
}) {
  const { t } = useTranslation();
  const off = held || reason != null;
  const placeholder = words ?? t('eventMessages.writeToGuests');

  return (
    <View style={styles.mini}>
      {reason != null && <WhyNot words={reason} />}
      <View style={styles.miniTo}>
        <Text size={13.5} weight="semibold" style={styles.secondary}>
          {t('eventMessages.to')}
        </Text>
        <ToChip text={to} off={off} locked={locked} onPress={() => onOpen(true)} />
      </View>
      <View style={styles.miniRow}>
        <Pressable
          onPress={off ? undefined : () => onOpen(false)}
          disabled={off}
          style={({ pressed }) => [styles.miniField, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={reason == null ? placeholder : `${placeholder}, ${reason}`}
          accessibilityState={{ disabled: off }}
          testID="messages.mini"
        >
          <Text size={16} weight="medium" accessible={false} style={styles.placeholder}>
            {placeholder}
          </Text>
        </Pressable>
        <SendButton on={false} why={reason} testID="messages.mini.send" />
      </View>
    </View>
  );
}

export function WhyNot({ words, ref }: { words: string; ref?: Ref<TextHandle> | undefined }) {
  return (
    <View style={styles.whyNot} testID="messages.closed">
      <View style={styles.whyMark}>
        <Glyph name="info" size={16} ink={INK2} weight={2.2} />
      </View>
      <Text ref={ref} size={14} weight="medium" style={[styles.secondary, styles.whyWords]}>
        {words}
      </Text>
    </View>
  );
}

/** Where a composer would be, for a member who only reads (sc-3957's line). */
export function OnlySendCard() {
  const { t } = useTranslation();

  return (
    <View style={styles.card} testID="messages.noManage">
      <View style={styles.whyMark}>
        <Glyph name="info" size={16} ink={INK2} weight={2.2} />
      </View>
      <Text size={14} weight="medium" style={[styles.secondary, styles.whyWords]}>
        {t('eventMessages.onlySend')}
      </Text>
    </View>
  );
}

export function RefusedLine({
  words,
  onSeen,
}: {
  words: string;
  onSeen?: (() => void) | undefined;
}) {
  const ref = useRef<TextHandle>(null);

  useEffect(() => {
    const later = setTimeout(() => {
      moveScreenReaderFocus(ref.current);
      onSeen?.();
    }, 350);

    return () => clearTimeout(later);
  }, [words, onSeen]);

  return <WhyNot ref={ref} words={words} />;
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  secondary: { color: INK2 },
  accent: { color: tokens.colorAccentText, fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  placeholder: { color: tokens.colorInkTertiary },
  send: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccent,
  },
  sendOff: { backgroundColor: tokens.colorInsetBorder },
  toChip: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexShrink: 1,
    gap: tokens.spaceXs,
    paddingLeft: 14,
    paddingRight: tokens.spaceLg,
    borderRadius: 22,
    backgroundColor: tokens.colorAccentTint,
  },
  head: { gap: tokens.spaceSm },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  toWord: { minWidth: 24, minHeight: tokens.sizeHit, justifyContent: 'center' },
  nobody: {
    flexShrink: 1,
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
  },
  sheetBody: { paddingHorizontal: tokens.spaceXxl, paddingBottom: tokens.spaceLg },
  menuBody: { paddingHorizontal: tokens.spaceXl, paddingVertical: tokens.spaceSm },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  composer: {
    paddingTop: tokens.spaceLg,
    paddingHorizontal: 14,
    paddingBottom: tokens.spaceXs,
    gap: tokens.spaceSm,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorCard,
  },
  composerOn: { borderWidth: 2, borderColor: tokens.colorAccent },
  subjectRow: { borderBottomWidth: 1, borderBottomColor: tokens.colorBorder },
  under: { paddingBottom: tokens.spaceXs },
  bare: {
    minHeight: tokens.sizeHit,
    paddingHorizontal: 0,
    paddingVertical: tokens.spaceXxs,
    borderWidth: 0,
    borderRadius: 0,
    backgroundColor: 'transparent',
  },
  subject: { fontSize: 16, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 24, maxHeight: 220, textAlignVertical: 'top' },
  bodyTight: { maxHeight: 76 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  toolsWrap: { flexWrap: 'wrap', rowGap: 0 },
  saveAt: { flexShrink: 0, marginLeft: 'auto' },
  tokenRun: { color: tokens.colorAccentText, backgroundColor: tokens.colorAccentTint },
  previewOff: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  offWords: { lineHeight: 13.5 * 1.45 },
  bracesWords: { lineHeight: tokens.typeSmall.size * tokens.typeSmall.lineHeight },
  goes: { textAlign: 'right' },
  mini: {
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceMd,
    paddingLeft: 14,
    paddingRight: tokens.spaceMd,
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    ...tokens.elevationNative.popover.ios,
    elevation: tokens.elevationNative.popover.android.elevation,
  },
  miniTo: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  miniRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  miniField: { flex: 1, minHeight: tokens.sizeHit, justifyContent: 'center' },
  whyNot: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  whyMark: { paddingTop: 2 },
  whyWords: { flex: 1, lineHeight: 14 * 1.4 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceXs,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
});
