import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View, type ViewInstance } from 'react-native';
import { getNetworkStateAsync } from 'expo-network';

import { SecondaryButton } from '../../components/Buttons.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { ReadOut } from '../../components/ReadOut.tsx';
import { TextAction } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { AutoKey } from './AutomaticModel.ts';
import {
  type AskState,
  CW,
  type CreditsState,
  type Warning,
  answerAsk,
  bannerAsk,
  creditsStart,
  nextShort,
  pressAsk,
  rowMarks,
} from './CreditsWarning.ts';
import { ASK_MS } from './CheckWaits.ts';
import { SAMPLE_RETRY_AFTER, askLiftsAt, stillLimited } from '../askLimited.ts';
import { W } from './MessagesWords.ts';
import type { Warned } from './BellPlace.tsx';

export interface CreditsBannersState {
  banners: ReactNode;
  marks: Partial<Record<AutoKey, string>>;
  warned: readonly Warned[];
}

/** The page's warnings while it stays open: reopening Messages offers Ask an owner again (pm, #164632). */
export function useCreditsBanners(state: CreditsState | undefined): CreditsBannersState | null {
  const [start] = useState(() => (state == null ? null : creditsStart(state)));
  const [warnings, setWarnings] = useState<readonly Warning[]>(start?.warnings ?? []);
  const [arrived, setArrived] = useState<readonly AutoKey[]>([]);
  const [ask, setAsk] = useState<AskState>({
    ask: start?.ask ?? 'ready',
    pressed: start?.pressed ?? null,
  });
  const [opened] = useState(Date.now);
  const limit = start?.limited === true ? opened + Number(SAMPLE_RETRY_AFTER) * 1000 : null;
  const [liftsAt, setLiftsAt] = useState(() =>
    start?.limited === true ? askLiftsAt(SAMPLE_RETRY_AFTER, opened) : null,
  );
  const sentRef = useRef<ViewInstance>(null);
  const answer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const reduced = useReducedMotion();
  const [stackShown] = useState(() => new Animated.Value(1));

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (answer.current != null) clearTimeout(answer.current);
    };
  }, []);

  if (start == null) return null;

  const later = (ms: number, then: () => void) => {
    if (answer.current != null) clearTimeout(answer.current);
    answer.current = setTimeout(then, ms);
  };
  /** Answered from the device's network, as the web's demo answers from `navigator.onLine`: offline, Not sent. */
  const onAsk = (key: AutoKey) => {
    const next = pressAsk(ask, key);
    if (next === ask) return;
    setAsk(next);
    setLiftsAt(null);
    later(ASK_MS, () => {
      const at = Date.now();
      const retryAfter = limit == null ? null : stillLimited(limit, at);
      if (retryAfter != null) {
        setLiftsAt(askLiftsAt(retryAfter, at));
        setAsk((now) => answerAsk(now, false));
        return;
      }
      void getNetworkStateAsync()
        .then((network) => network.isConnected !== false)
        .catch(() => true)
        .then((sent) => {
          if (!mounted.current) return;
          setAsk((now) => answerAsk(now, sent));
          if (sent) later(350, () => moveScreenReaderFocus(sentRef.current));
        });
    });
  };
  const clear = () => {
    setWarnings([]);
    setArrived([]);
  };
  /** A cleared banner fades out over 120 ms; Reduce motion clears it at once. */
  const onClear = () => {
    if (reduced) {
      clear();
      return;
    }
    Animated.timing(stackShown, { toValue: 0, duration: 120, useNativeDriver: true }).start(() => {
      if (!mounted.current) return;
      clear();
      stackShown.setValue(1);
    });
  };
  const next = nextShort(warnings);

  const banners = (
    <View style={styles.stack} testID="messages.credits">
      <Animated.View style={[styles.stack, { opacity: stackShown }]}>
        {warnings.map((warning) => (
          <Banner
            key={warning.key}
            warning={warning}
            arriving={arrived.includes(warning.key)}
            canBill={start.canBill}
            owners={start.owners}
            ask={ask}
            notSent={CW.notSent(liftsAt)}
            onAsk={onAsk}
            sentRef={sentRef}
          />
        ))}
      </Animated.View>
      {start.live && (
        <DemoOnly title="Demo only: what sc-3980’s topics bring to an open page">
          <SecondaryButton
            label={next == null ? 'Both sends are warned' : `${next.message} falls short`}
            onPress={() => {
              if (next == null) return;
              setArrived((was) => [...was, next.key]);
              setWarnings((was) => [...was, next]);
            }}
            testID="messages.credits.arrive"
          />
          <SecondaryButton
            label="Credits are added"
            onPress={onClear}
            testID="messages.credits.clear"
          />
        </DemoOnly>
      )}
    </View>
  );

  return {
    banners: warnings.length === 0 && !start.live ? null : banners,
    marks: rowMarks(warnings),
    warned: warnings.map((one) => ({
      key: one.key,
      title: CW.title(one.message),
      when: CW.sendsOn(one.date),
      muted: start.bellMuted === true,
    })),
  };
}

function Banner({
  warning,
  arriving,
  canBill,
  owners,
  ask,
  notSent,
  onAsk,
  sentRef,
}: {
  warning: Warning;
  arriving: boolean;
  canBill: boolean;
  owners: number;
  ask: AskState;
  notSent: string;
  onAsk: (key: AutoKey) => void;
  sentRef: RefObject<ViewInstance | null>;
}) {
  const reduced = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(arriving ? 0 : 1));

  useEffect(() => {
    if (!arriving) return;
    if (reduced) shown.setValue(1);
    else Animated.timing(shown, { toValue: 1, duration: 200, useNativeDriver: true }).start();
  }, [arriving, reduced, shown]);

  return (
    <Animated.View
      style={[styles.banner, { opacity: shown }]}
      testID={`messages.credits.${warning.key}`}
    >
      <Glyph name="warn" size={20} ink={tokens.colorAttentionText} weight={2.2} />
      <View style={styles.words}>
        <Text size={15} weight="semibold" accessibilityRole="header" style={styles.title}>
          {CW.title(warning.message)}
        </Text>
        <Text size={14} weight="medium" style={styles.figures}>
          {CW.text(warning.date, warning.count)}
        </Text>
        {canBill ? (
          <Text size={14} weight="medium" style={styles.secondary}>
            {CW.inApp}
          </Text>
        ) : (
          <AskPart
            k={warning.key}
            owners={owners}
            ask={ask}
            notSent={notSent}
            onAsk={onAsk}
            sentRef={sentRef}
          />
        )}
      </View>
    </Animated.View>
  );
}

function AskPart({
  k,
  owners,
  ask,
  notSent,
  onAsk,
  sentRef,
}: {
  k: AutoKey;
  owners: number;
  ask: AskState;
  notSent: string;
  onAsk: (key: AutoKey) => void;
  sentRef: RefObject<ViewInstance | null>;
}) {
  const shown = bannerAsk(ask, k);
  const sent = CW.asked(owners);

  if (shown.kind === 'sent') {
    const line = (
      <View style={styles.row}>
        <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />
        <Text size={14} weight="medium" accessible={false} style={styles.grow}>
          {sent}
        </Text>
      </View>
    );

    return shown.announced ? (
      <View
        ref={sentRef}
        accessible
        accessibilityLabel={sent}
        testID={`messages.credits.${k}.asked`}
      >
        <ReadOut words={sent}>{line}</ReadOut>
      </View>
    ) : (
      <View accessible accessibilityLabel={sent} testID={`messages.credits.${k}.asked`}>
        {line}
      </View>
    );
  }

  return (
    <View style={styles.ask}>
      <TextAction
        label={CW.askOwner}
        onPress={() => onAsk(k)}
        off={shown.inert}
        checking={shown.busy ? W.sending : null}
        testID={`messages.credits.${k}.ask`}
      />
      {shown.failed && (
        <ReadOut
          words={notSent}
          interrupts
          accessibilityRole="alert"
          style={styles.row}
          testID={`messages.credits.${k}.failed`}
        >
          <Glyph name="alert" size={15} ink={tokens.colorBroken} weight={2.3} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.broken]}>
            {notSent}
          </Text>
        </ReadOut>
      )}
    </View>
  );
}

/** The row's mark in Automatic messages: a triangle and words, with no link or button. */
export function CreditsRowMark({ words, k }: { words: string; k: AutoKey }) {
  return (
    <View style={styles.row} testID={`auto.short.${k}`}>
      <Glyph name="warn" size={16} ink={tokens.colorAttentionText} weight={2.2} />
      <Text size={14} weight="semibold" style={[styles.grow, styles.attention, styles.figures]}>
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: tokens.spaceSm },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingVertical: 14,
    paddingHorizontal: tokens.spaceLg,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAttentionTint,
  },
  words: { flex: 1, minWidth: 0, alignItems: 'flex-start', gap: tokens.spaceXs },
  title: { color: tokens.colorAttentionText },
  attention: { color: tokens.colorAttentionText },
  secondary: { color: tokens.colorInkSecondary },
  broken: { color: tokens.colorBroken },
  figures: { fontVariant: ['tabular-nums'] },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  ask: { alignItems: 'flex-start', gap: tokens.spaceXxs },
});
