import { type ReactNode, type RefObject, useEffect, useEffectEvent, useRef } from 'react';
import { type HostInstance, Pressable, StyleSheet, View } from 'react-native';

import { DoneLine } from '../../components/FormLayers.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/SummaryRows.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { TokenWords } from '../messages/MessageMarks.tsx';
import type { DraftMessage } from './DraftState.tsx';
import { AA } from './assistantModel.ts';
import { DM, audienceLine, bodyOf, draftChipsShown, leftOutOf } from './draftMessageModel.ts';

const BODY = 16;
const LINE = Math.ceil(BODY * 1.45);
const SMALL = 14.5;
const FOCUS_AFTER_MS = 250;

/** sc-3994's chips, above the input in the empty conversation, with the cost line under them. */
export function DraftChips({
  draft,
  talked,
  offline,
}: {
  draft: DraftMessage;
  talked: boolean;
  offline: boolean;
}) {
  const shown = draftChipsShown({
    asked: draft.asked != null,
    chips: draft.chips.length,
    talked,
  });
  if (!shown) return null;

  return (
    <View style={styles.chips} testID="draft.chips">
      {draft.chips.map((chip) => {
        const drafting = chip === 'reminder' || chip === 'thanks';

        return (
          <Pressable
            key={chip}
            onPress={() => draft.ask(chip)}
            disabled={offline}
            style={({ pressed }) => [
              styles.chip,
              offline && styles.chipOff,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={DM[chip]}
            accessibilityHint={drafting && draft.cost != null ? draft.cost : undefined}
            accessibilityState={{ disabled: offline }}
            testID={`draft.chip.${chip}`}
          >
            {drafting && (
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
              {DM[chip]}
            </Text>
          </Pressable>
        );
      })}
      {draft.cost != null && (
        <Text
          size={14}
          weight="medium"
          style={[styles.small, styles.secondary]}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          testID="draft.cost"
        >
          {draft.cost}
        </Text>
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

/** The card's actions: in a row on a tablet, Discard then the primary last; stacked full width on a phone, the primary on top. */
function Actions({
  primary,
  secondary,
  foot,
}: {
  primary: { label: string; onPress: () => void; testID: string };
  secondary: { label: string; onPress: () => void; testID: string };
  foot?: RefObject<HostInstance | null> | undefined;
}) {
  const phone = useShell().layout === 'phone';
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

function Gone({
  words,
  testID,
  line,
}: {
  words: string;
  testID: string;
  line?: RefObject<HostInstance | null> | undefined;
}) {
  return (
    <View ref={line} testID={testID}>
      <DoneLine text={words} size={SMALL} reads={false} />
    </View>
  );
}

/** The draft, read-only: its audience as To names it with Soirely's count, its Subject, and its Message with Insert's chips. */
export function DraftCard({
  draft,
  line,
  foot,
}: {
  draft: DraftMessage;
  line?: RefObject<HostInstance | null> | undefined;
  foot?: RefObject<HostInstance | null> | undefined;
}) {
  const { proposed, card, lineWaiting } = draft;
  const lineUnder = useRef<TextHandle>(null);
  const underAndLine = (node: TextHandle | null) => {
    lineUnder.current = node;
    if (line != null) line.current = node;
  };
  const focusLine = useEffectEvent(() => {
    moveScreenReaderFocus(lineUnder.current);
    draft.lineFocused();
  });
  useEffect(() => {
    if (!lineWaiting) return undefined;
    const later = setTimeout(() => focusLine(), FOCUS_AFTER_MS);

    return () => clearTimeout(later);
  }, [lineWaiting]);
  const left = leftOutOf(proposed);
  const body = bodyOf(proposed.message);

  if (card === 'discarded') return <Gone words={DM.discarded} testID="draft.discarded" />;
  if (card === 'kept') return <Gone words={DM.kept} testID="draft.kept" line={line} />;

  if (left != null || body == null || proposed.audience.kind === 'other')
    return (
      <View style={[styles.card, styles.leftOut]} testID="draft.leftOut">
        <View style={styles.leftLine}>
          <Glyph name="alert" size={18} ink={tokens.colorBroken} weight={2.2} />
          <View
            style={styles.reason}
            accessible
            accessibilityLabel={`${DM.leftOut} ${DM.reasons[left ?? 'incomplete']}`}
          >
            <Text size={BODY} weight="semibold" style={[styles.line, styles.ink]}>
              {DM.leftOut}
            </Text>
            <Text size={BODY} weight="medium" style={[styles.line, styles.ink, styles.grow]}>
              {DM.reasons[left ?? 'incomplete']}
            </Text>
          </View>
        </View>
        <View style={styles.start}>
          <Pill
            label={DM.discard}
            kind="secondary"
            full={false}
            grows
            height={tokens.sizeHit}
            onPress={draft.discard}
            testID="draft.discard"
          />
        </View>
      </View>
    );

  return (
    <View style={styles.card} testID="draft.card">
      <Field label={DM.draftFor}>
        <View style={styles.to}>
          <Text size={15} weight="semibold" style={[styles.small, styles.ink]}>
            {audienceLine(proposed.audience)}
          </Text>
        </View>
      </Field>
      {proposed.subject !== '' && (
        <Field label={DM.subject}>
          <Text size={BODY} weight="semibold" style={[styles.line, styles.ink]}>
            {proposed.subject}
          </Text>
        </Field>
      )}
      <Field label={DM.message}>
        <View style={styles.paras}>
          {body.split(/\n+/u).map((para, at) => (
            <TokenWords key={at} text={para} size={BODY} ink={tokens.colorInk} lineHeight={LINE} />
          ))}
        </View>
      </Field>
      {card === 'card' && draft.typed && (
        <Text ref={underAndLine} size={SMALL} weight="medium" style={[styles.small, styles.ink]}>
          {DM.beside}
        </Text>
      )}
      {card === 'card' &&
        (draft.typed ? (
          <Actions
            primary={{ label: DM.useThis, onPress: draft.useThis, testID: 'draft.useThis' }}
            secondary={{ label: DM.keepMine, onPress: draft.keepMine, testID: 'draft.keepMine' }}
            foot={foot}
          />
        ) : (
          <Actions
            primary={{ label: DM.useIt, onPress: draft.useIt, testID: 'draft.useIt' }}
            secondary={{ label: DM.discard, onPress: draft.discard, testID: 'draft.discard' }}
          />
        ))}
      {card === 'opened' && (
        <Text
          ref={underAndLine}
          size={SMALL}
          weight="semibold"
          style={[styles.small, styles.secondary]}
          testID="draft.opened"
        >
          {DM.opened}
        </Text>
      )}
      {card === 'replaced' && (
        <View ref={line} style={styles.undo} testID="draft.replaced">
          <Text size={SMALL} weight="semibold" style={[styles.small, styles.ink, styles.grow]}>
            {DM.replaced}
          </Text>
          <TextAction label={DM.undo} onPress={draft.undo} testID="draft.undo" />
        </View>
      )}
    </View>
  );
}

/** The chip's turn: the chip's words as the question, Working…, then the card and Looked at. */
export function DraftTurn({
  draft,
  line,
  foot,
}: {
  draft: DraftMessage;
  line?: RefObject<HostInstance | null> | undefined;
  foot?: RefObject<HostInstance | null> | undefined;
}) {
  if (draft.asked == null) return null;
  const question = DM[draft.asked];

  return (
    <View style={styles.turn} testID="draft.turn">
      <View style={styles.question} accessible accessibilityLabel={`${AA.you}: ${question}`}>
        <Text size={BODY} weight="medium" style={[styles.line, styles.ink]}>
          {question}
        </Text>
      </View>
      {draft.working != null && (
        <Text
          size={SMALL}
          weight="semibold"
          style={[styles.small, styles.secondary]}
          testID="draft.working"
        >
          {draft.working}
        </Text>
      )}
      {draft.card !== 'none' && (
        <View style={styles.answer}>
          <DraftCard draft={draft} line={line} foot={foot} />
          <Text size={14} weight="semibold" style={[styles.small, styles.secondary]}>
            {`${AA.lookedAt} ${DM.lookedAt}`}
          </Text>
        </View>
      )}
    </View>
  );
}

export function DraftDemo({ draft }: { draft: DraftMessage }) {
  if (draft.chips.every((chip) => chip === 'summarise' || chip === 'late')) return null;

  return (
    <DemoOnly title={DM.demoNext}>
      <TextAction
        label={DM.next[draft.next]}
        after="updown"
        onPress={draft.cycleNext}
        testID="draft.demo.next"
      />
    </DemoOnly>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  reason: { flex: 1, minWidth: 0, flexDirection: 'row', columnGap: tokens.spaceXs },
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
  turn: { gap: tokens.spaceMd },
  question: {
    alignSelf: 'flex-end',
    maxWidth: '86%',
    paddingHorizontal: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
  },
  answer: { gap: tokens.spaceMd },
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
  start: { alignItems: 'flex-start' },
  stack: { gap: tokens.spaceSm },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: tokens.spaceSm },
  undo: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: tokens.spaceSm },
});
