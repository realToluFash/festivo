import type { DraftChip, MessageCard } from '@soirely/api-client';
import { messageSegments } from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { type HostInstance, Pressable, StyleSheet, View } from 'react-native';

import { dateLocale } from '../../i18n/index.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { DoneLine } from '../DoneLine.tsx';
import { Glyph } from '../Glyph.tsx';
import { Pill } from '../SettingsParts.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { chipWords, draftToWords, leftOutWords } from './draftWords.ts';
import { type DraftCardActs, FOCUS_AFTER_MS } from './EventAssistant.tsx';

const BODY = 16;
const LINE = Math.ceil(BODY * 1.45);
const SMALL = 14.5;

/** The empty conversation's chips, one per row above the input: Overview's two questions (sc-147479), then sc-3994's drafting chips with the cost line under them all, read only as the drafting chips' hint; disabled offline, as Ask is. */
export function OpeningChips({
  questions,
  onQuestion,
  chips,
  cost,
  onAsk,
  offline,
}: {
  questions: readonly string[];
  onQuestion: (question: string) => void;
  chips: readonly DraftChip[];
  cost: string | null;
  onAsk: (chip: DraftChip) => void;
  offline: boolean;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.chips} testID="draft.chips">
      {questions.map((key) => (
        <Chip
          key={key}
          words={t(key)}
          sparkle={false}
          hint={null}
          offline={offline}
          onPress={() => onQuestion(t(key))}
          testID={`assistant.chip.${key.replace('assistant.', '')}`}
        />
      ))}
      {chips.map((chip) => (
        <Chip
          key={chip}
          words={chipWords(t, chip)}
          sparkle
          hint={cost}
          offline={offline}
          onPress={() => onAsk(chip)}
          testID={`draft.chip.${chip}`}
        />
      ))}
      {chips.length > 0 && cost != null && (
        <Text
          size={14}
          weight="medium"
          style={[styles.small, styles.secondary]}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          testID="draft.cost"
        >
          {cost}
        </Text>
      )}
    </View>
  );
}

function Chip({
  words,
  sparkle,
  hint,
  offline,
  onPress,
  testID,
}: {
  words: string;
  sparkle: boolean;
  hint: string | null;
  offline: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={offline}
      style={({ pressed }) => [styles.chip, offline && styles.chipOff, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={words}
      accessibilityHint={hint ?? undefined}
      accessibilityState={{ disabled: offline }}
      testID={testID}
    >
      {sparkle && (
        <Glyph
          name="sparkle"
          size={16}
          ink={offline ? tokens.colorInkSecondary : tokens.colorAccentText}
          weight={2}
        />
      )}
      <Text
        size={15}
        weight="semibold"
        style={[styles.chipWords, offline ? styles.secondary : styles.ink]}
      >
        {words}
      </Text>
    </Pressable>
  );
}

/** The Message with each token as Insert's chip, read as what fills it. */
function DraftText({ wire }: { wire: string }) {
  const { t } = useTranslation();
  const segments = messageSegments(wire);
  const label = segments
    .map((segment) =>
      segment.kind === 'text'
        ? segment.text
        : t('eventMessages.tokenHint', { token: t(`eventMessages.token.${segment.token}`) }),
    )
    .join('');

  return (
    <View style={styles.flow} accessible accessibilityLabel={label}>
      {segments.flatMap((segment, index) =>
        segment.kind === 'token' ? (
          <View key={index} style={[styles.token, { minHeight: LINE }]}>
            <Text size={14} weight="semibold" accessible={false} style={styles.tokenWord}>
              {t(`eventMessages.token.${segment.token}`)}
            </Text>
          </View>
        ) : (
          (segment.text.match(/\S+\s*|\s+/gu) ?? []).map((word, at) => (
            <Text
              key={`${index}.${at}`}
              size={BODY}
              weight="medium"
              accessible={false}
              style={[styles.line, styles.ink]}
            >
              {word}
            </Text>
          ))
        ),
      )}
    </View>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text size={13} weight="semibold" style={[styles.label, styles.secondary]}>
        {label}
      </Text>
      {children}
    </View>
  );
}

/** In a row on a tablet, Discard then the primary last; stacked full width on a phone, the primary on top. */
function Actions({
  primary,
  secondary,
  foot = null,
}: {
  primary: { label: string; onPress: () => void; testID: string };
  secondary: { label: string; onPress: () => void; testID: string };
  foot?: RefObject<HostInstance | null> | null;
}) {
  const phone = useLayout().kind === 'phone';
  const first = (
    <Pill
      label={primary.label}
      kind="primary"
      full={phone}
      grows
      height={tokens.sizeHit}
      onPress={primary.onPress}
      testID={primary.testID}
    />
  );
  const second = (
    <Pill
      label={secondary.label}
      kind="secondary"
      full={phone}
      grows
      height={tokens.sizeHit}
      onPress={secondary.onPress}
      testID={secondary.testID}
    />
  );

  return phone ? (
    <View ref={foot} style={styles.stack}>
      {first}
      {second}
    </View>
  ) : (
    <View ref={foot} style={styles.row}>
      {second}
      {first}
    </View>
  );
}

/** In the sheet New message is behind the card, so the screen reader goes to the card's line instead (sc-3994). */
function useFocusIn(sheet: boolean, now: string) {
  const line = useRef<TextHandle>(null);
  const first = useRef(now);

  useEffect(() => {
    if (!sheet || now === first.current) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(line.current), FOCUS_AFTER_MS);

    return () => clearTimeout(later);
  }, [sheet, now]);

  return line;
}

export type SettleOn = (
  line: RefObject<HostInstance | null>,
  foot: RefObject<HostInstance | null>,
) => void;

/** In the half sheet the conversation ends on the line of the card just acted on, not on whatever turn is last (sc-3994). */
function useSettleOn(settle: SettleOn | null, at: MessageCard['at']) {
  const line = useRef<HostInstance>(null);
  const foot = useRef<HostInstance>(null);
  const was = useRef(at);

  useEffect(() => {
    if (at === was.current) return;
    was.current = at;
    settle?.(line, foot);
  }, [at, settle]);

  return { line, foot };
}

/** sc-3994's card: the draft read-only until used, its audience as the composer's To names it with the server's count. */
export function DraftCard({
  card,
  typed,
  sheet,
  acts,
  settle = null,
}: {
  card: MessageCard;
  typed: boolean;
  sheet: boolean;
  acts: DraftCardActs;
  settle?: SettleOn | null;
}) {
  const { t } = useTranslation();
  const { proposal, at } = card;
  const lineRef = useFocusIn(sheet, `${at}:${String(typed)}`);
  const { line: settleRef, foot: settleFoot } = useSettleOn(settle, at);
  const lineAndSettleRef = (node: TextHandle | null) => {
    lineRef.current = node;
    settleRef.current = node;
  };

  if (at === 'discarded' || at === 'kept')
    return (
      <View ref={at === 'kept' ? settleRef : null} testID={`draft.${at}`}>
        <DoneLine
          text={t(at === 'discarded' ? 'draftAssist.discarded' : 'draftAssist.kept')}
          size={SMALL}
          reads={false}
        />
      </View>
    );

  if (proposal.kind === 'leftOut') {
    const reason = proposal.reason === '' ? t('draftAssist.incomplete') : proposal.reason;

    return (
      <View style={[styles.card, styles.leftOut]} testID="draft.leftOut">
        <View style={styles.leftLine}>
          <Glyph name="alert" size={18} ink={tokens.colorBroken} weight={2.2} />
          <View
            style={styles.reason}
            accessible
            accessibilityLabel={leftOutWords(t, proposal.reason)}
          >
            <Text size={BODY} weight="semibold" style={[styles.line, styles.ink]}>
              {t('draftAssist.leftOut')}
            </Text>
            <Text size={BODY} weight="medium" style={[styles.line, styles.ink, styles.grow]}>
              {reason}
            </Text>
          </View>
        </View>
        <View style={styles.start}>
          <Pill
            label={t('draftAssist.discard')}
            kind="secondary"
            full={false}
            grows
            height={tokens.sizeHit}
            onPress={acts.discard}
            testID="draft.discard"
          />
        </View>
      </View>
    );
  }

  const { draft } = proposal;

  return (
    <View style={styles.card} testID="draft.card">
      <Field label={t('draftAssist.draftFor')}>
        <View style={styles.to}>
          <Text size={15} weight="semibold" style={[styles.small, styles.ink]}>
            {draftToWords(t, draft, dateLocale())}
          </Text>
        </View>
      </Field>
      {draft.subject !== '' && (
        <Field label={t('eventMessages.subject')}>
          <Text size={BODY} weight="semibold" style={[styles.line, styles.ink]}>
            {draft.subject}
          </Text>
        </Field>
      )}
      <Field label={t('eventMessages.message')}>
        <View style={styles.paras}>
          {draft.message.split(/\n+/u).map((para, index) => (
            <DraftText key={index} wire={para} />
          ))}
        </View>
      </Field>
      {at === 'card' && typed && (
        <Text
          ref={lineAndSettleRef}
          size={SMALL}
          weight="medium"
          style={[styles.small, styles.ink]}
        >
          {t('draftAssist.beside')}
        </Text>
      )}
      {at === 'card' &&
        (typed ? (
          <Actions
            primary={{
              label: t('draftAssist.useThis'),
              onPress: acts.useThis,
              testID: 'draft.useThis',
            }}
            secondary={{
              label: t('draftAssist.keepMine'),
              onPress: acts.keepMine,
              testID: 'draft.keepMine',
            }}
            foot={settleFoot}
          />
        ) : (
          <Actions
            primary={{ label: t('draftAssist.useIt'), onPress: acts.useIt, testID: 'draft.useIt' }}
            secondary={{
              label: t('draftAssist.discard'),
              onPress: acts.discard,
              testID: 'draft.discard',
            }}
          />
        ))}
      {at === 'opened' && (
        <Text
          ref={lineAndSettleRef}
          size={SMALL}
          weight="semibold"
          style={[styles.small, styles.secondary]}
          testID="draft.opened"
        >
          {t('draftAssist.opened')}
        </Text>
      )}
      {at === 'replaced' && (
        <View ref={settleRef} style={styles.undo} testID="draft.replaced">
          <Text size={SMALL} weight="semibold" style={[styles.small, styles.ink, styles.grow]}>
            {t('draftAssist.replaced')}
          </Text>
          <TextAction label={t('draftAssist.undo')} onPress={acts.undo} testID="draft.undo" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  reason: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', columnGap: 4 },
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
  line: { lineHeight: LINE },
  small: { lineHeight: SMALL * 1.4 },
  label: { lineHeight: 13 * 1.4 },
  pressed: { opacity: tokens.opacityPressed },
  chips: { gap: tokens.spaceSm, alignItems: 'flex-start' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    minHeight: tokens.sizeHit,
    maxWidth: '100%',
    paddingHorizontal: tokens.spaceLg,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.sizeHit / 2,
    borderWidth: 1,
    borderColor: tokens.colorAccentTintBorder,
    backgroundColor: tokens.colorAccentTint,
  },
  chipOff: { borderColor: tokens.colorBorder, backgroundColor: tokens.colorNeutralFill },
  chipWords: { flexShrink: 1, lineHeight: 15 * 1.35 },
  card: {
    gap: tokens.spaceLg,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  leftOut: {
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorAttentionWash,
  },
  leftLine: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  field: { gap: tokens.spaceXxs },
  to: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: tokens.spaceMd,
    paddingVertical: tokens.spaceXxs,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
  },
  paras: { gap: tokens.spaceSm },
  flow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  token: {
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceSm,
    marginHorizontal: 1,
    borderRadius: 7,
    backgroundColor: tokens.colorAccentTint,
  },
  tokenWord: { color: tokens.colorAccentText },
  start: { alignItems: 'flex-start' },
  stack: { gap: tokens.spaceSm },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: tokens.spaceSm },
  undo: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: tokens.spaceSm },
});
