import {
  type InvitationOutcome,
  type LimitRefusal,
  limitLiftLine,
  limitRefusalOf,
  type LimitWay,
  planStepOf,
  sayPlanFixedElsewhere,
} from '@soirely/domain';
import { type MutableRefObject, type RefObject, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { dateLocale } from '../i18n/index.ts';
import { layerSheetFoot } from '../kit/sheet.ts';
import { tokens } from '../theme/tokens.ts';
import { AskOwner, useOwnerAsk } from './AskOwner.tsx';
import { holdKeysUnderLayer } from './keyboardWatch.ts';
import { SheetLayer } from './FormLayers.tsx';
import type { Layer } from './SummaryOverlays.tsx';
import { useShellLayout } from './settingsShell.ts';
import { Glyph } from './Glyph.tsx';
import { Pill } from './SettingsParts.tsx';
import { Sheet, SheetScrollView } from './Sheet.tsx';
import { TextAction } from './SummaryRows.tsx';
import { Text } from './Text.tsx';
import { SETTLED_MS } from './Screen.tsx';
import { moveScreenReaderFocus, type ScreenReaderTarget } from './screenReaderFocus.ts';

interface RefusalProps {
  refusal: LimitRefusal;
  /** Holds billing.manage, so a plan limit says the plan cannot be changed here. */
  billing: boolean;
  /** The event whose people met the limit, which Ask an owner's email names. */
  eventId?: string | undefined;
  /** Remove a guest's link, closing the refusal onto the guest list. */
  onGuestList?: (() => void) | undefined;
  /** Withdraw an invitation's and Remove a member's rows, closing the refusal onto Members. */
  onMembers?: (() => void) | undefined;
  onBack: () => void;
  testID?: string | undefined;
}

/** sc-3930 in the app: a plan's hard limit, or the ceiling, refused in a bottom sheet on a phone and a centred card on a tablet. */
export function LimitRefusalSheet({
  refusal,
  opener,
  ...props
}: Omit<RefusalProps, 'refusal'> & {
  refusal: LimitRefusal | null;
  opener: RefObject<ScreenReaderTarget | null>;
}) {
  const { kept, back } = useBackKept(props.onBack);

  return (
    <Sheet
      open={refusal != null}
      onClose={back}
      opener={opener}
      {...(props.testID == null ? {} : { testID: props.testID })}
    >
      {refusal != null && (
        <LimitRefusalBody refusal={refusal} {...props} onBack={back} keptRef={kept} />
      )}
    </Sheet>
  );
}

/** A join the seats refused, from an invitation's row: Not now closes it, and the next Accept that meets them opens it again. `outcome` is the one this row's own Accept came to, as every frame on the stack reads the account's outcomes and each would open its own (sc-100169). */
export function SeatsFullSheet({
  outcome,
  testID,
}: {
  outcome: InvitationOutcome | undefined;
  testID?: string | undefined;
}) {
  const { t } = useTranslation();
  const [shut, setShut] = useState<InvitationOutcome | null>(null);
  const opener = useRef<ScreenReaderTarget>(null);
  const refusal =
    outcome?.kind === 'seatsFull' && outcome !== shut
      ? limitRefusalOf(outcome.error, 'seatAccept', t, dateLocale())
      : null;

  return (
    <LimitRefusalSheet
      refusal={refusal}
      billing={false}
      opener={opener}
      onBack={() => setShut(outcome ?? null)}
      testID={testID}
    />
  );
}

/** The same refusal over a focused screen, in that screen's window: its `over` layer, on a tablet the same card as the sheet's. The layer and the window's own close, Android's Back among them, share one `back`, so either marks it kept (sc-100169). */
export function useLimitRefusalOver(
  refusal: LimitRefusal | null,
  props: Omit<RefusalProps, 'refusal'>,
): Layer | null {
  const { kept, back } = useBackKept(props.onBack);

  return refusal == null
    ? null
    : {
        layer: (
          <SheetLayer label={refusal.back} alert scrolls={false} dialog onClose={back}>
            <LimitRefusalBody refusal={refusal} {...props} onBack={back} keptRef={kept} inLayer />
          </SheetLayer>
        ),
        onClose: back,
      };
}

/** Back, or the scrim and the escape, marks the refusal kept, so keys it put down come back on the form's field as it closes. */
function useBackKept(onBack: () => void) {
  const kept = useRef(false);

  return {
    kept,
    back: () => {
      kept.current = true;
      onBack();
    },
  };
}

function LimitRefusalBody({
  refusal,
  billing,
  eventId,
  onGuestList,
  onMembers,
  onBack,
  testID = 'limitReached',
  keptRef,
  inLayer = false,
}: RefusalProps & { keptRef: MutableRefObject<boolean>; inLayer?: boolean }) {
  const { t } = useTranslation();
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const { ask, press } = useOwnerAsk(refusal.planWay, eventId);
  const lift = limitLiftLine(refusal.planWay, t);
  const [linesHeight, setLinesHeight] = useState(0);
  const [titleLine, setTitleLine] = useState(0);
  const foot = inLayer
    ? layerSheetFoot({ os: Platform.OS, phone, bottomInset: insets.bottom })
    : null;

  // The keys go down as it opens, so the refusal shows whole; Back brings keys that were up back on the field, and keys that were down stay down (sc-100169).
  useEffect(() => {
    keptRef.current = false;
    const giveKeysBack = holdKeysUnderLayer();

    return () => {
      const field = giveKeysBack(keptRef.current);
      if (field != null) setTimeout(() => moveScreenReaderFocus(field), SETTLED_MS);
    };
  }, [keptRef]);

  return (
    <View style={[styles.sheet, foot != null && { paddingBottom: foot }]} accessibilityRole="alert">
      <ScrollView
        style={[styles.title, { minHeight: Math.max(titleLine, GLYPH_ROW) }]}
        bounces={false}
      >
        <View style={styles.titleRow}>
          <View style={styles.hard}>
            <Glyph name="x" size={14} ink={tokens.colorInk} weight={2.6} />
          </View>
          <Text
            size={20}
            weight="bold"
            accessibilityRole="header"
            style={styles.grow}
            testID={`${testID}.title`}
            onTextLayout={(event) => setTitleLine(event.nativeEvent.lines[0]?.height ?? 0)}
          >
            {refusal.title}
          </Text>
        </View>
      </ScrollView>
      <SheetScrollView
        style={[styles.linesBox, { minHeight: Math.min(linesHeight, LINES_FLOOR) }]}
        contentContainerStyle={styles.lines}
        onContentSizeChange={(_, height) => setLinesHeight(height)}
      >
        {refusal.line != null && <Text size={15.5}>{refusal.line}</Text>}
        {refusal.raised != null && <Text size={15.5}>{refusal.raised}</Text>}
        {refusal.figure != null && (
          <Text size={14} style={[styles.secondary, styles.figures]}>
            {refusal.figure}
          </Text>
        )}
        <View style={styles.safe}>
          <Glyph name="shield" size={16} ink={tokens.colorAccentText} weight={2.2} />
          <Text size={14.5} weight="semibold" style={[styles.grow, styles.safeInk]}>
            {refusal.safe}
          </Text>
        </View>
        {refusal.goLive != null && (
          <View style={styles.inset}>
            <Glyph name="clock" size={16} ink={tokens.colorInk} weight={2.2} />
            <Text size={15} style={styles.grow}>
              {refusal.goLive}
            </Text>
          </View>
        )}
        {refusal.ways.includes('removeGuest') && (
          <View style={styles.row}>
            <Text size={15} weight="semibold">
              {t('limitReached.removeGuest')}
            </Text>
            <Text size={14} style={styles.secondary}>
              {t('limitReached.removeGuestLine')}
            </Text>
            {onGuestList != null && (
              <TextAction
                label={t('limitReached.toGuestList')}
                onPress={onGuestList}
                testID={`${testID}.guestList`}
              />
            )}
          </View>
        )}
        {onMembers != null &&
          refusal.ways
            .filter((way) => way === 'withdraw' || way === 'removeMember')
            .map((way) => (
              <SeatWay key={way} way={way} onPress={onMembers} testID={`${testID}.${way}`} />
            ))}
        {refusal.untick != null && (
          <Text size={15} weight="medium" testID={`${testID}.untick`}>
            {refusal.untick}
          </Text>
        )}
        {lift != null && <Text size={15.5}>{lift}</Text>}
        {sayPlanFixedElsewhere(refusal, billing) && (
          <Text size={15} weight="medium" testID={`${testID}.inApp`}>
            {t('limitReached.inApp')}
          </Text>
        )}
        {planStepOf(refusal, billing) === 'ask' && (
          <AskOwner ask={ask} onPress={press} testID={`${testID}.ask`} />
        )}
      </SheetScrollView>
      <Pill
        label={refusal.back}
        kind="secondary"
        height={tokens.sizeHitPhonePrimary}
        grows
        onPress={onBack}
        testID={`${testID}.back`}
      />
    </View>
  );
}

function SeatWay({
  way,
  onPress,
  testID,
}: {
  way: Extract<LimitWay, 'withdraw' | 'removeMember'>;
  onPress: () => void;
  testID: string;
}) {
  const { t } = useTranslation();

  return (
    <Pressable
      style={[styles.row, styles.rowLink]}
      accessibilityRole="link"
      onPress={onPress}
      testID={testID}
    >
      <View style={styles.grow}>
        <Text size={15} weight="semibold">
          {t(`limitReached.${way}`)}
        </Text>
        <Text size={14} style={styles.secondary}>
          {t(`limitReached.${way}Line`)}
        </Text>
      </View>
      <Glyph name="chevron" size={16} ink={tokens.colorInkSecondary} weight={2.2} />
    </Pressable>
  );
}

/** Room the lines keep however long the title runs, so a way past the limit can always be scrolled to (sc-100169). */
const LINES_FLOOR = 140;

/** The close glyph's circle and its top margin: with the title's first line, the least the title's box shrinks to. */
const GLYPH_ROW = 26;

const styles = StyleSheet.create({
  sheet: {
    flexShrink: 1,
    gap: 14,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: 22,
    paddingBottom: 34,
  },
  title: { flexGrow: 0, flexShrink: 1 },
  linesBox: { flexGrow: 0, flexShrink: 1 },
  lines: { gap: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  hard: {
    width: 24,
    height: 24,
    marginTop: 2,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  safe: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: tokens.colorAccentTint,
  },
  safeInk: { color: tokens.colorAccentText },
  inset: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    backgroundColor: tokens.colorInset,
  },
  row: {
    gap: 2,
    minHeight: tokens.sizeHit,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  rowLink: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
