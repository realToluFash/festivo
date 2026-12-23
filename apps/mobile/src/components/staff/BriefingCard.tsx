import type { BriefingTextScope, StaffBriefing, StaffEntry } from '@soirely/api-client';
import type { ReactNode, Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { briefingDue, reachTally } from '@soirely/domain';

import { BRIEFING_STATES, BRIEFING_WORDS } from '../../kit/staffBriefing.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { PrimaryButton, QuietButton, SecondaryButton } from '../Buttons.tsx';
import { Glyph } from '../Glyph.tsx';
import { ShapeMark } from '../StatusMark.tsx';
import { MessagesStopNotice } from '../MessagesStop.tsx';
import { Text } from '../Text.tsx';
import { UnreachableMark } from './StaffNotices.tsx';

/** A briefing state as a shape beside its word, never colour alone: a filled tick, an open tick, a heavy amber ring, a dashed ring. */
export function BriefMark({ briefing, side = 14 }: { briefing: StaffBriefing; side?: number }) {
  if (briefing === 'read') return <ShapeMark kind="yes" side={side} ink={tokens.colorAccent} />;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.ring,
        { width: side, height: side, borderRadius: side / 2 },
        briefing === 'none' && styles.dashed,
        briefing === 'changed' && styles.heavy,
      ]}
    >
      {briefing === 'sent' && (
        <Glyph name="tick" size={Math.round(side * 0.6)} ink={tokens.colorAccent} weight={3.4} />
      )}
    </View>
  );
}

export function BriefWord({
  briefing,
  size = 14,
  weight = 'semibold',
}: {
  briefing: StaffBriefing;
  size?: number;
  weight?: 'medium' | 'semibold';
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.word}>
      <BriefMark briefing={briefing} side={size} />
      <Text size={size} weight={weight} accessible={false} style={styles.shrink}>
        {t(BRIEFING_WORDS[briefing])}
      </Text>
    </View>
  );
}

/** The Briefing card above the roster (sc-95654), as /demo/events/evt-wed-4?area=staff draws it: the tally counted from the rows, Send the briefing to {n} and Send to {n} changed (sc-95657), Copy link, Edit the rules (House rules with staff.read only) and Preview as. */
export function BriefingCard({
  people,
  acts,
  manages,
  openCopy,
  openSend,
  sending,
  stopRefused,
  openRules,
  openPreview,
  result,
  onDismiss,
  openSendRef,
  openChangedRef,
  openCopyRef,
  openRulesRef,
  openPreviewRef,
  timeZone,
}: {
  people: readonly StaffEntry[];
  /** staff.manage, on an event not yet finished. */
  acts: boolean;
  /** staff.manage, finished or not: only a person without it reads the lock. */
  manages: boolean;
  openCopy: () => void;
  openSend: (scope: BriefingTextScope) => void;
  /** The scope whose check is loading. */
  sending: BriefingTextScope | null;
  /** The stop's refusal of Send the briefing or Send to changed (sc-156159), under them and before Copy link. */
  stopRefused: ReactNode;
  openRules: () => void;
  openPreview: (() => void) | null;
  /** A send's result, and who it held for credits, each with their own Copy link. */
  result: { lines: string[]; held: ReactNode } | null;
  onDismiss: () => void;
  openSendRef: Ref<ViewInstance>;
  openChangedRef: Ref<ViewInstance>;
  openCopyRef: Ref<ViewInstance>;
  openRulesRef: Ref<ViewInstance>;
  openPreviewRef: Ref<ViewInstance>;
  /** The event's zone, which the stop's notice writes its time in. */
  timeZone: string;
}) {
  const { t } = useTranslation();
  const phone = useLayout().kind === 'phone';
  const { tally, unreachable } = reachTally(people);
  const unsent = briefingDue(people, 'unsent').length;
  const changed = briefingDue(people, 'changed').length;

  return (
    <View style={[styles.card, phone && styles.phoneCard]} testID="briefing.card">
      <Text
        size={phone ? tokens.typeTitleSection.size : 19}
        weight="bold"
        accessibilityRole="header"
      >
        {t('briefing.card')}
      </Text>
      <Text size={15} style={styles.secondary}>
        {t('briefing.cardSub')}
      </Text>
      {!manages && (
        <View style={styles.lock} testID="briefing.readOnly">
          <Glyph name="lock" size={16} ink={tokens.colorInkSecondary} />
          <Text size={15} weight="medium" style={[styles.secondary, styles.shrink]}>
            {t('briefing.lock')}
          </Text>
        </View>
      )}
      <View
        style={styles.tally}
        accessible
        accessibilityLabel={`${t('briefing.tally')}: ${[
          ...BRIEFING_STATES.map((state) => `${t(BRIEFING_WORDS[state])} ${tally[state]}`),
          ...(unreachable > 0 ? [`${t('notices.unreachable')} ${unreachable}`] : []),
        ].join(', ')}`}
        testID="briefing.tally"
      >
        {BRIEFING_STATES.map((state) => (
          <View key={state} style={styles.tallyOne} testID={`briefing.tally.${state}`}>
            <BriefWord briefing={state} size={15} weight="medium" />
            <Text size={15} weight="bold" style={styles.figure}>
              {tally[state]}
            </Text>
          </View>
        ))}
        {unreachable > 0 && (
          <View style={styles.tallyOne} testID="briefing.tally.unreachable">
            <View style={styles.word}>
              <UnreachableMark side={15} />
              <Text size={15} weight="medium" accessible={false} style={styles.attention}>
                {t('notices.unreachable')}
              </Text>
            </View>
            <Text size={15} weight="bold" style={styles.figure}>
              {unreachable}
            </Text>
          </View>
        )}
      </View>
      {acts && (unsent > 0 || changed > 0) && (
        <MessagesStopNotice timeZone={timeZone} testID="briefing.stop.notice" />
      )}
      {acts && (
        <View style={styles.acts}>
          {unsent > 0 && (
            <PrimaryButton
              ref={openSendRef}
              label={t('briefing.sendAll', { count: unsent })}
              onPress={() => openSend('unsent')}
              busy={sending === 'unsent'}
              paired
              testID="briefing.send"
            />
          )}
          {changed > 0 && (
            <SecondaryButton
              ref={openChangedRef}
              label={t('briefing.sendChanged', { count: changed })}
              onPress={() => openSend('changed')}
              off={sending === 'changed'}
              paired
              testID="briefing.changed"
            />
          )}
          {stopRefused != null && <View style={styles.wholeRow}>{stopRefused}</View>}
          <SecondaryButton
            ref={openCopyRef}
            label={t('staffLink.copy')}
            onPress={openCopy}
            paired
            testID="briefing.copy"
          />
        </View>
      )}
      <View style={styles.acts}>
        <QuietButton
          ref={openRulesRef}
          label={acts ? t('briefing.editRules') : t('briefing.rules')}
          onPress={openRules}
          testID="briefing.rules"
        />
        {openPreview != null && (
          <QuietButton
            ref={openPreviewRef}
            label={t('briefing.previewAs')}
            onPress={openPreview}
            testID="briefing.preview"
          />
        )}
      </View>
      {result != null && (
        <View style={styles.result} testID="briefing.result">
          <View style={styles.word}>
            <Glyph name="tick" size={18} ink={tokens.colorAccentText} />
            <Text size={15} weight="semibold" style={styles.shrink}>
              {result.lines.join(' ')}
            </Text>
          </View>
          {result.held}
          <QuietButton
            label={t('briefing.dismiss')}
            onPress={onDismiss}
            testID="briefing.result.dismiss"
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  phoneCard: { padding: tokens.spaceXl, borderRadius: tokens.radiusCardLarge },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttentionText },
  shrink: { flexShrink: 1 },
  figure: { fontVariant: ['tabular-nums'] },
  lock: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  tally: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: tokens.spaceXl,
    rowGap: tokens.spaceSm,
  },
  tallyOne: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  word: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  acts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceMd },
  wholeRow: { flexBasis: '100%' },
  result: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorInset,
  },
  ring: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: tokens.colorAccent,
  },
  dashed: { borderStyle: 'dashed', borderColor: tokens.colorInkSecondary },
  heavy: { borderWidth: 4, borderColor: tokens.colorAttention },
});
