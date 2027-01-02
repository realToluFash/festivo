import { type ReactNode, useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { AskProps } from '../../components/AskLayer.tsx';
import { SheetLayer } from '../../components/FormLayers.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { TextAction, TurningMark } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { NewTyped } from '../events/NewEventModel.ts';
import {
  AD,
  ASSIST_SAMPLE,
  ASSIST_SOURCE,
  type Assist,
  type AssistField,
  type AssistState,
  accepted,
  costLine,
  delivered,
  dismissed,
  drafting,
  edited,
  failed,
  proposalOf,
  sourceLine,
  spent,
  stillProposed,
  typedOf,
  valuesOf,
} from './AssistantDraftModel.ts';

const DRAFT_MS = 2500;

const LABEL: Record<AssistField, string> = {
  name: 'Event name',
  type: 'Type',
  host: 'Hosted by',
  start: 'Starts',
  end: 'Ends',
  venueName: 'Venue name',
  timeZone: 'Time zone',
};

type Outcome = 'deliver' | 'fail' | 'off';
type Over = { layer: ReactNode; onClose: () => void };

/** sc-31233 in the app: Draft with the assistant on New event from an enquiry, each proposal under its field until it is accepted, dismissed or changed. */
export function useAssistant({
  state,
  client,
  opened,
  typed,
  locale,
  put,
  focusField,
  proceed,
  off,
}: {
  state: AssistState | null;
  client: string;
  opened: { assist: Assist; asking: boolean } | null;
  typed: NewTyped;
  locale: string;
  put: (next: Partial<NewTyped>) => void;
  focusField: (field: AssistField) => void;
  proceed: () => void;
  off: boolean;
}) {
  const kind = useLayout().kind;
  const [assist, setAssist] = useState<Assist | null>(opened?.assist ?? null);
  const [asking, setAsking] = useState(opened?.asking ?? false);
  const [outcome, setOutcome] = useState<Outcome>('deliver');
  const [timed, setTimed] = useState(false);
  const sample = state == null ? null : ASSIST_SAMPLE[ASSIST_SOURCE[state]];

  useReadOut(assist?.said ?? null, { quietAtMount: true });

  const end = (how: Outcome) => {
    setTimed(false);
    if (assist == null || sample == null || assist.phase !== 'drafting') return;
    if (how !== 'deliver') return setAssist(failed(assist, how === 'off'));
    const done = delivered(assist, valuesOf(typed), sample.answer, sample.notes);
    setAssist(done.assist);
    put(typedOf(done.values, typed.hosts));
  };
  const ended = useEffectEvent((how: Outcome) => end(how));

  useEffect(() => {
    if (!timed) return undefined;
    const later = setTimeout(() => ended(outcome), DRAFT_MS);

    return () => clearTimeout(later);
  }, [timed, outcome]);

  if (assist == null || state == null || sample == null) return null;

  const focusSoon = (field: AssistField) => setTimeout(() => focusField(field), 0);
  const touch = (field: AssistField) =>
    setAssist((was) => (was == null || was.marks[field] === 'edited' ? was : edited(was, field)));
  const accept = (field: AssistField) => {
    setAssist({ ...accepted(assist, field), said: null });
    focusSoon(field);
  };
  const dismiss = (field: AssistField) => {
    const gone = dismissed(assist, field);
    setAssist({ ...gone.assist, said: null });
    put(typedOf({ ...valuesOf(typed), [field]: gone.value }, typed.hosts));
    focusSoon(field);
  };
  const draft = () => {
    if (off || assist.phase === 'drafting') return;
    setAssist(drafting(assist, client));
    setTimed(true);
  };
  const left = stillProposed(assist);
  const shown = assist.phase !== 'off' && !spent(assist.allowance);
  const cost = costLine(assist.allowance, locale);

  const strip = (field: AssistField): ReactNode => {
    const proposal = proposalOf(assist, field);
    if (proposal == null) return null;
    const source = sourceLine(proposal.source, locale);

    return (
      <View style={styles.strip} testID={`events.new.assist.${field}`}>
        <View
          accessible
          accessibilityLabel={AD.proposedFor(LABEL[field], source)}
          style={styles.strip}
        >
          <View style={styles.mark}>
            <View style={styles.ring} />
            <Text size={13.5} weight="semibold" style={styles.markWord}>
              {AD.proposed}
            </Text>
          </View>
          <Text size={13.5} weight="medium" style={[styles.secondary, styles.lines]}>
            {source}
          </Text>
        </View>
        <View style={styles.actions}>
          <TextAction
            label={AD.accept}
            accessibilityLabel={`${AD.accept} ${LABEL[field]}`}
            off={off}
            onPress={() => accept(field)}
            testID={`events.new.assist.${field}.accept`}
          />
          <TextAction
            label={AD.dismiss}
            accessibilityLabel={`${AD.dismiss} ${LABEL[field]}`}
            off={off}
            onPress={() => dismiss(field)}
            testID={`events.new.assist.${field}.dismiss`}
          />
        </View>
      </View>
    );
  };

  const panel = (
    <View style={styles.panel}>
      {shown && (
        <Pill
          label={assist.drafts > 0 ? AD.again : AD.draft}
          kind={off || assist.phase === 'drafting' ? 'off' : 'secondary'}
          glyph="sparkle"
          full={kind === 'phone'}
          height={tokens.sizeHit}
          onPress={draft}
          testID="events.new.assist.draft"
        />
      )}
      {shown && cost != null && (
        <Text
          size={13}
          weight="medium"
          style={[styles.secondary, styles.lines, styles.cost]}
          testID="events.new.assist.cost"
        >
          {cost}
        </Text>
      )}
      {assist.said != null && (
        <View style={styles.line}>
          {assist.phase === 'drafting' ? (
            <TurningMark side={16} />
          ) : (
            <Glyph
              name={assist.phase === 'drafted' ? 'info' : 'alert'}
              size={16}
              ink={tokens.colorInkSecondary}
              weight={2.2}
            />
          )}
          <Text size={14.5} weight="semibold" style={[styles.secondary, styles.grow]}>
            {assist.said}
          </Text>
        </View>
      )}
      {assist.phase === 'drafting' && (
        <DemoOnly title={AD.demoTitle}>
          <TextAction label={AD.demoDeliver} onPress={() => end('deliver')} />
          <TextAction label={AD.demoFail} onPress={() => end('fail')} />
          <TextAction label={AD.demoOff} onPress={() => end('off')} />
        </DemoOnly>
      )}
      {assist.phase === 'ready' && (
        <DemoOnly title={AD.demoTitle}>
          {(['deliver', 'fail', 'off'] as const).map((one) => (
            <TextAction
              key={one}
              label={`${outcome === one ? '● ' : '○ '}${
                one === 'deliver' ? AD.demoDeliver : one === 'fail' ? AD.demoFail : AD.demoOff
              }`}
              onPress={() => setOutcome(one)}
            />
          ))}
        </DemoOnly>
      )}
    </View>
  );

  const read = sample.notes.length - assist.unread;
  const tail = assist.phase === 'drafted' && (
    <View style={styles.tail} testID="events.new.assist.tail">
      {assist.unread > 0 && (
        <Text size={14.5} weight="medium" style={[styles.secondary, styles.lines]}>
          {AD.notesRead(read, assist.unread)}
        </Text>
      )}
      {assist.settle.length > 0 && (
        <View style={styles.settle}>
          <Text size={16} weight="semibold" accessibilityRole="header">
            {AD.settle}
          </Text>
          {assist.settle.map((one) => (
            <View key={one} style={styles.item}>
              <Text size={15} weight="medium" accessible={false}>
                •
              </Text>
              <Text size={15} weight="medium" style={[styles.grow, styles.lines]}>
                {one}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  const keep = () => {
    setAsking(false);
    const first = left[0];
    if (first != null) focusSoon(first);
  };
  const go = () => {
    setAsking(false);
    proceed();
  };
  const ask: AskProps | null =
    asking && kind === 'tabletLandscape'
      ? {
          title: AD.askTitle(left.length),
          line: AD.askLine(left.length),
          keep: { label: AD.check(left.length), testID: 'events.new.assist.check' },
          confirm: { label: AD.createEvent, testID: 'events.new.assist.create' },
          onKeep: keep,
          onConfirm: go,
        }
      : null;
  const over: Over | null =
    asking && kind !== 'tabletLandscape'
      ? {
          layer: (
            <SheetLayer onClose={keep} label={AD.check(left.length)}>
              <View style={[styles.sheet, kind === 'phone' && styles.sheetPhone]}>
                <Text size={20} weight="bold" accessibilityRole="header">
                  {AD.askTitle(left.length)}
                </Text>
                <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
                  {AD.askLine(left.length)}
                </Text>
                <View style={styles.sheetActions}>
                  <Pill label={AD.createEvent} onPress={go} testID="events.new.assist.create" />
                  <Pill
                    label={AD.check(left.length)}
                    kind="secondary"
                    onPress={keep}
                    testID="events.new.assist.check"
                  />
                </View>
              </View>
            </SheetLayer>
          ),
          onClose: keep,
        }
      : null;

  return {
    panel,
    tail,
    strip,
    touch,
    ask,
    over,
    holds: () => {
      if (left.length === 0) return false;
      setAsking(true);
      return true;
    },
  };
}

const styles = StyleSheet.create({
  panel: { gap: tokens.spaceMd, alignItems: 'flex-start' },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  lines: { lineHeight: 15 * 1.45 },
  cost: { marginTop: -tokens.spaceSm, alignSelf: 'stretch' },
  strip: { gap: tokens.spaceXs, alignItems: 'flex-start' },
  mark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
    paddingLeft: 6,
    paddingRight: 10,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorAttentionTint,
  },
  ring: {
    width: 12,
    height: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: tokens.colorAttention,
    borderRadius: 6,
    backgroundColor: tokens.colorCard,
  },
  markWord: { color: tokens.colorAttentionText },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXl },
  tail: {
    gap: tokens.spaceLg,
    padding: tokens.spaceXl,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorCard,
  },
  settle: { gap: tokens.spaceXs },
  item: { flexDirection: 'row', gap: tokens.spaceSm },
  sheet: { gap: tokens.spaceSm, padding: tokens.space3xl },
  sheetPhone: { paddingBottom: tokens.space5xl },
  sheetActions: { gap: tokens.spaceMd, paddingTop: tokens.spaceLg },
});
