import { type ComponentProps, useMemo, useRef, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';

import { PrimaryButton } from '../../components/Buttons.tsx';
import { CONTROL_TEXT_SIZE } from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { FocusedScreen } from '../../components/SummaryOverlays.tsx';
import { Text } from '../../components/Text.tsx';
import { ScaledWords } from '../../components/Title.tsx';
import { useMarkSide } from '../../components/markSide.ts';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { Choices } from '../focusedHeader/FocusedHeaderScreen.tsx';
import {
  type DrawnAs,
  LANGUAGES,
  SIZE_WORDS,
  type SizeLanguage,
  type SizeState,
  buttonRoom,
  noticeRoom,
} from './noticeButtonSizeRules.ts';

const MARK_MAX_SCALE = 2;

export interface NoticeButtonSizeStart {
  state: SizeState;
  language: SizeLanguage;
  as: DrawnAs;
}

/** The notice and the primary button at the device's own text size, in the sheet Correct times opens, so as wide as they are there (sc-204108). */
export function NoticeButtonSizeScreen({ start }: { start: NoticeButtonSizeStart }) {
  const { i18n } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const opener = useRef<ViewInstance | null>(null);
  const [state, setState] = useState(start.state);
  const [language, setLanguage] = useState(start.language);
  const [as, setAs] = useState(start.as);
  const [width, setWidth] = useState(0);
  const [drawn, setDrawn] = useState<Record<string, number>>({});
  const [fired, setFired] = useState(0);
  const app = useMemo(
    () => i18n.cloneInstance({ lng: language, initAsync: false }),
    [i18n, language],
  );
  const words = SIZE_WORDS[language];
  const saved = state === 'saved';
  const look = saved
    ? ({ tone: 'done', mark: tokens.marks.done.glyph } as const)
    : ({ tone: 'attention', mark: '!' } as const);
  const firedWords =
    fired === 0 ? null : `Demo: the check was pressed ${fired === 1 ? 'once' : `${fired} times`}.`;
  useReadOut(firedWords, { answer: fired });
  const check = () => setFired((n) => n + 1);
  const choosing =
    <Choice,>(set: (choice: Choice) => void) =>
    (choice: Choice) => {
      set(choice);
      setFired(0);
    };
  const onDrawn = (part: string) => (size: number) =>
    setDrawn((now) => (now[part] === size ? now : { ...now, [part]: size }));

  return (
    <I18nextProvider i18n={app}>
      <FocusedScreen
        open
        title={app.t('staffHours.correct')}
        docked
        cancelLabel={app.t('staffHours.cancel')}
        onCancel={goBack}
        cancelTestID="demo.noticeButton.cancel"
        verb={null}
        opener={opener}
        testID="demo.noticeButton.sheet"
      >
        <View
          key={`${language}|${state}|${as}`}
          style={styles.parts}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        >
          {as === 'app' ? (
            <Notice {...look} body={words[state]} />
          ) : (
            <ProposedNotice
              {...look}
              body={words[state]}
              room={noticeRoom(width)}
              onDrawn={onDrawn('notice')}
            />
          )}
          {!saved &&
            (as === 'app' ? (
              <PrimaryButton label={words.check} onPress={check} testID="demo.noticeButton.check" />
            ) : (
              <ProposedPrimaryButton
                label={words.check}
                room={buttonRoom(width)}
                onDrawn={onDrawn('button')}
                onPress={check}
              />
            ))}
          {firedWords != null && (
            <Text
              size={tokens.typeBodyPhone.size}
              weight="medium"
              wholeLines
              testID="demo.noticeButton.fired"
            >
              {firedWords}
            </Text>
          )}
        </View>
        <DemoOnly title="Demo only. The text size is this device’s own; nothing is sent.">
          <Choices
            heading="Drawn as"
            options={[
              { key: 'proposed', label: 'Proposed' },
              { key: 'app', label: 'The app’s shared parts' },
            ]}
            chosen={as}
            onChoose={choosing(setAs)}
            id="as"
            prefix="demo.noticeButton"
          />
          <Choices
            heading="State"
            options={[
              { key: 'saved', label: 'Saved' },
              { key: 'unconfirmed', label: 'Unconfirmed' },
            ]}
            chosen={state}
            onChoose={choosing(setState)}
            id="state"
            prefix="demo.noticeButton"
          />
          <Choices
            heading="Language"
            options={LANGUAGES}
            chosen={language}
            onChoose={choosing(setLanguage)}
            id="language"
            prefix="demo.noticeButton"
          />
          <Text size={tokens.typeSmall.size} muted testID="demo.noticeButton.drawn">
            {`Width ${Math.round(width)}, text size × ${fontScale.toFixed(2)}. ${sizesDrawn(as, saved, drawn, fontScale)}`}
          </Text>
        </DemoOnly>
      </FocusedScreen>
    </I18nextProvider>
  );
}

function sizesDrawn(
  as: DrawnAs,
  saved: boolean,
  drawn: Record<string, number>,
  fontScale: number,
): string {
  if (as === 'app') return '';
  const line = (part: string, size: number) =>
    `${part} ${(drawn[part] ?? size * fontScale).toFixed(1)} of ${(size * fontScale).toFixed(1)}`;

  return [
    line('notice', tokens.typeBodyPhone.size),
    ...(saved ? [] : [line('button', CONTROL_TEXT_SIZE)]),
  ].join(', ');
}

/** As the kit's GrownWords, and it says the size it drew at. */
function WholeAtSize({
  onDrawn,
  room,
  ...rest
}: Omit<ComponentProps<typeof ScaledWords>, 'scale' | 'room'> & { room: number }) {
  const { fontScale } = useWindowDimensions();
  const grown = useAccessibilitySizes();

  return grown ? (
    <ScaledWords {...rest} scale={fontScale} room={room} onDrawn={onDrawn} />
  ) : (
    <Text {...rest} />
  );
}

function ProposedNotice({
  tone,
  mark,
  body,
  room,
  onDrawn,
}: {
  tone: 'done' | 'attention';
  mark: string;
  body: string;
  room: number;
  onDrawn: (size: number) => void;
}) {
  const markSide = useMarkSide(tokens.sizePill, MARK_MAX_SCALE);
  const markAbove = useAccessibilitySizes();
  const done = tone === 'done';

  return (
    <View style={[styles.notice, done ? styles.done : styles.attention, markAbove && styles.above]}>
      <View
        style={[styles.mark, markSide, done ? styles.ringDone : styles.ringAttention]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text
          size={tokens.typePill.size}
          weight="bold"
          style={done ? styles.inkDone : styles.inkAttention}
          maxFontSizeMultiplier={MARK_MAX_SCALE}
          accessible={false}
        >
          {mark}
        </Text>
      </View>
      <View style={markAbove ? styles.wordsBelow : styles.words}>
        <WholeAtSize
          size={tokens.typeBodyPhone.size}
          style={done ? styles.accent : null}
          room={room}
          onDrawn={onDrawn}
          testID="demo.noticeButton.words"
        >
          {body}
        </WholeAtSize>
      </View>
    </View>
  );
}

function ProposedPrimaryButton({
  label,
  room,
  onDrawn,
  onPress,
}: {
  label: string;
  room: number;
  onDrawn: (size: number) => void;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="demo.noticeButton.check"
    >
      <WholeAtSize
        size={CONTROL_TEXT_SIZE}
        weight="semibold"
        style={styles.label}
        room={room}
        onDrawn={onDrawn}
        accessible={false}
      >
        {label}
      </WholeAtSize>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  parts: { gap: tokens.spaceLg },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
  },
  above: { flexDirection: 'column' },
  done: { backgroundColor: tokens.colorAccentTint, borderColor: tokens.colorAccentTintBorder },
  attention: {
    backgroundColor: tokens.colorAttentionTint,
    borderColor: tokens.colorAttentionBorder,
  },
  mark: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.radiusPill,
    borderWidth: 1.5,
  },
  ringDone: { borderColor: tokens.marks.done.ring, backgroundColor: tokens.marks.done.fill },
  ringAttention: { borderColor: tokens.colorAttentionText },
  inkDone: { color: tokens.marks.done.ink },
  inkAttention: { color: tokens.colorAttentionText },
  words: { flex: 1 },
  wordsBelow: { alignSelf: 'stretch' },
  accent: { color: tokens.colorAccentText },
  primary: {
    minHeight: tokens.sizeHitPhonePrimary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceXxl,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.sizeHitPhonePrimary / 2,
    backgroundColor: tokens.colorAccentHover,
  },
  pressed: { opacity: tokens.opacityPressed },
  label: { textAlign: 'center', color: tokens.colorInkOnDark },
});
