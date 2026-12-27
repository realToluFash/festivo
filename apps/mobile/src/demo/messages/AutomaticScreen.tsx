import { Redirect, router, useLocalSearchParams, type Href } from 'expo-router';
import { type ReactNode, type RefObject, useContext, useEffect, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  PixelRatio,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { DestructiveButton, QuietButton, SecondaryButton } from '../../components/Buttons.tsx';
import { OnOffSwitch } from '../../components/OnOffSwitch.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Sheet } from '../../components/Sheet.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { type PaidRowWidths, estimateBeside } from '../../kit/automaticMessages.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../queue/QueueParts.tsx';
import { Glyph as Mark } from '../../components/Glyph.tsx';
import {
  AUTO_KEYS,
  AUTO_VIEW_ONLY,
  AW,
  footerOf,
  CLOCK,
  type AutoKey,
  type AutoState,
  type AutoStateName,
  EVENT,
  NO_SWITCH,
  type PaidView,
  SAID_WORDS,
  autoStateOf,
  confirmOff,
  confirmWords,
  draftLine,
  keepOn,
  press,
  pressPaid,
  pressRemindersSms,
  pressWhatsApp,
  publish,
  rowOf,
} from './AutomaticModel.ts';
import { SAMPLE_EVENT_ID } from './MessagesSample.ts';
import { CreditsRowMark } from './CreditsBanners.tsx';
import { CreditsMarks } from './CreditsWarning.ts';
import { CUT, CopyCut, copyCutOf, cutDelivery, cutRow, plainOff } from './CopyCut.ts';
import { TipLine } from './CopyCutParts.tsx';

const REPLY_BY = '/demo/events/evt-draft-4?state=replyByEmpty' as Href;

const COIN = [
  'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18z',
  'M12 16.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z',
];

/** /demo/automatic-messages (sc-3974): the card opens from the Messages list's Automatic messages row (#107681), so this opens Messages there: on its own page under the event's ‹ Messages, bell and tabs on a phone and in tablet portrait, in the pane in landscape (#128920). */
export function AutomaticRoute() {
  const params = useLocalSearchParams<{ state?: string; copy?: string }>();

  return <Redirect href={automaticInMessages(autoStateOf(params.state), copyCutOf(params.copy))} />;
}

export const automaticInMessages = (state: AutoStateName, cut = false): Href =>
  `/demo/events/${SAMPLE_EVENT_ID}?area=messages&state=${AUTO_INBOX[state] ?? 'inUse'}&auto=${state}${cut ? '&copy=cut' : ''}` as Href;

/** The Messages state the card's state stands in: a draft event, or reading without messages.manage. */
const AUTO_INBOX: Partial<Record<AutoStateName, string>> = {
  draft: 'closedDraft',
  publishLate: 'closedDraft',
  ...Object.fromEntries(AUTO_VIEW_ONLY.map((state) => [state, 'noManage'])),
};

type Focus = AutoKey | 'paid' | 'remindersSms' | 'remindersWhatsApp';

type Apply = (next: AutoState, focus?: Focus | null) => void;

/** The Automatic messages card with its turn-off confirm: its own page under the event's ‹ Messages, or the right-hand pane in landscape. Without messages.manage the switches show On or Off and cannot be pressed. */
export function AutomaticCard({
  s,
  onChange,
  manage,
  wide,
  pushed = false,
  headRef,
}: {
  s: AutoState;
  onChange: (next: AutoState) => void;
  manage: boolean;
  /** Landscape: the confirm docks on the right. */
  wide: boolean;
  /** On its own page, headed by its name and the event's, as the product's. */
  pushed?: boolean;
  headRef?: RefObject<TextHandle | null>;
}) {
  const [said, setSaid] = useState(0);
  const switches = {
    reminders: useRef<ViewInstance | null>(null),
    before: useRef<ViewInstance | null>(null),
    paid: useRef<ViewInstance | null>(null),
    remindersSms: useRef<ViewInstance | null>(null),
    remindersWhatsApp: useRef<ViewInstance | null>(null),
  };
  const focusTo = useRef<Focus | null>(null);

  useReadOut(said === 0 || s.said === '' ? null : s.said, { answer: said });

  useEffect(() => {
    const to = focusTo.current;
    if (to == null) return;
    focusTo.current = null;
    moveScreenReaderFocus(switches[to].current);
  });

  const apply: Apply = (next, focus = null) => {
    focusTo.current = focus;
    onChange(next);
    setSaid((n) => n + 1);
  };

  const draft = draftLine(s);

  return (
    <>
      <Body pushed={pushed} wide={wide}>
        {pushed && (
          <View style={styles.header}>
            <Text ref={headRef} size={30} weight="bold" accessibilityRole="header">
              {AW.heading}
            </Text>
            <View style={styles.eventLine}>
              <Text size={15} weight="medium" style={styles.secondary}>
                {EVENT}
              </Text>
              <Phase draft={draft != null} />
            </View>
          </View>
        )}
        <Card s={s} apply={apply} switches={switches} manage={manage} titled={!pushed} />
        <DemoOnly title="Demo only">
          <Text size={14} style={styles.secondary}>
            {`Read out as a switch settles: “${SAID_WORDS.isOn}” and “${SAID_WORDS.isOff}” ${SAID_WORDS.proposed}.`}
          </Text>
          <Text size={14} style={styles.secondary}>
            Before you come and its SMS and WhatsApp setting are AC, not yet built: the API’s
            automatic messages have Reminders to answer only (sc-4329, sc-5937).
          </Text>
          <Text size={14} style={styles.secondary}>
            Reminders to answer’s figure is AC, not yet built (sc-5937): what its sends still to go
            would take by SMS and WhatsApp, as things stand.
          </Text>
          {!manage && (
            <Text size={14} style={styles.secondary}>
              {`Without messages.manage, under the heading: “${NO_SWITCH}”`}
            </Text>
          )}
          {draft != null && manage && (
            <SecondaryButton
              label="Make live"
              onPress={() => apply(publish(s), 'reminders')}
              testID="auto.publish"
            />
          )}
        </DemoOnly>
      </Body>
      <TurnOff s={s} apply={apply} wide={wide} switches={switches} />
    </>
  );
}

/** Pushed, the page scrolls in the event's frame, under its ‹ Messages, bell and tabs; in the pane it scrolls on its own. */
function Body({ pushed, wide, children }: { pushed: boolean; wide: boolean; children: ReactNode }) {
  if (pushed) return <View style={styles.bodyPushed}>{children}</View>;

  return (
    <ScrollView contentContainerStyle={[styles.body, wide && styles.bodyPane]}>
      {children}
    </ScrollView>
  );
}

function Phase({ draft }: { draft: boolean }) {
  return (
    <View style={[styles.phase, draft && styles.phaseDraft]}>
      <View style={[styles.phaseMark, draft && styles.ring]} />
      <Text size={13} weight="semibold" style={draft ? undefined : styles.accentText}>
        {draft ? 'Draft' : 'Live'}
      </Text>
    </View>
  );
}

type Switches = Record<Focus, RefObject<ViewInstance | null>>;

function Card({
  s,
  apply,
  switches,
  manage,
  titled,
}: {
  s: AutoState;
  apply: Apply;
  switches: Switches;
  manage: boolean;
  /** In the pane the card's own heading names it; on its own screen the screen's title does. */
  titled: boolean;
}) {
  const draft = draftLine(s);
  const cut = useContext(CopyCut);

  if (s.loading)
    return (
      <View style={styles.card} accessibilityState={{ busy: true }} testID="auto.loading">
        {titled && (
          <Text size={20} weight="bold" accessibilityRole="header">
            {AW.heading}
          </Text>
        )}
        <Text size={14} style={styles.secondary}>
          {AW.loading}
        </Text>
        {AUTO_KEYS.map((key) => (
          <View
            key={key}
            style={styles.row}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <View style={[styles.bone, styles.boneTitle]} />
            <View style={[styles.bone, styles.boneLine]} />
            <View style={[styles.bone, styles.boneInset]} />
          </View>
        ))}
      </View>
    );

  return (
    <View style={styles.card} testID="auto.card">
      {titled && (
        <Text size={20} weight="bold" accessibilityRole="header">
          {AW.heading}
        </Text>
      )}
      {cut && (
        <TipLine cut={cutDelivery(footerOf(s), manage ? null : NO_SWITCH)} testID="auto.delivery" />
      )}
      {!manage && !cut && (
        <View style={styles.why} testID="auto.why">
          <View style={styles.whyMark}>
            <Mark name="info" size={16} ink={tokens.colorInkSecondary} weight={2.2} />
          </View>
          <Text size={14} weight="medium" style={[styles.grow, styles.secondary]}>
            {NO_SWITCH}
          </Text>
        </View>
      )}
      {draft != null && (
        <View style={styles.inset}>
          <View style={styles.ring} />
          <Text size={14} weight="semibold" style={styles.grow}>
            {cut ? CUT.draft : draft}
          </Text>
        </View>
      )}
      {AUTO_KEYS.map((key) => (
        <Row key={key} s={s} k={key} apply={apply} switches={switches} manage={manage} />
      ))}
      {!cut && (
        <Text size={14} style={styles.secondary}>
          {footerOf(s)}
        </Text>
      )}
    </View>
  );
}

function Row({
  s,
  k,
  apply,
  switches,
  manage,
}: {
  s: AutoState;
  k: AutoKey;
  apply: Apply;
  switches: Switches;
  manage: boolean;
}) {
  const row = rowOf(s, k);
  const short = useContext(CreditsMarks)[k];
  const cut = useContext(CopyCut);

  return (
    <View style={styles.row} testID={`auto.row.${k}`}>
      <View style={styles.rowTop}>
        <Text size={17} weight="semibold" style={styles.grow} accessibilityRole="header">
          {row.name}
        </Text>
        <View ref={switches[k]}>
          {plainOff(s, cut) ? (
            <Text size={15} weight="semibold" style={styles.secondary} testID={`auto.off.${k}`}>
              {AW.off}
            </Text>
          ) : (
            <OnOffSwitch
              on={row.shownOn}
              words={{ on: AW.on, off: AW.off }}
              label={row.name}
              hint={[manage ? null : NO_SWITCH, row.when].filter(Boolean).join(' ')}
              disabled={!row.live || !manage}
              onChange={() => {
                const next = press(s, k);
                apply(next, next.confirm == null ? k : null);
              }}
              testID={`auto.switch.${k}`}
            />
          )}
        </View>
      </View>
      {cut ? (
        <TipLine cut={cutRow(row)} testID={`auto.when.${k}`} />
      ) : (
        <>
          <Text size={14} style={styles.secondary}>
            {row.when}
          </Text>
          {row.limit != null && (
            <Text size={14} style={styles.secondary}>
              {row.limit}
            </Text>
          )}
          <Text size={14} style={styles.secondary}>
            {row.time}
          </Text>
        </>
      )}
      {row.paid != null && (
        <PaidInset
          paid={row.paid}
          id={k === 'before' ? 'paid' : 'remindersSms'}
          short={short}
          manage={manage}
          switchRef={k === 'before' ? switches.paid : switches.remindersSms}
          onPress={(id) => apply(k === 'before' ? pressPaid(s) : pressRemindersSms(s), id)}
        />
      )}
      {row.whatsApp != null && (
        <PaidInset
          paid={row.whatsApp}
          id="remindersWhatsApp"
          short={null}
          manage={manage}
          switchRef={switches.remindersWhatsApp}
          onPress={(id) => apply(pressWhatsApp(s), id)}
        />
      )}
      {row.paid != null && short != null && <CreditsRowMark words={short} k={k} />}
      {row.gone != null && (
        <View style={styles.inset} testID={`auto.gone.${k}`}>
          <Mark name="tick" size={16} ink={tokens.colorInk} weight={2.6} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.figures]}>
            {row.gone}
          </Text>
        </View>
      )}
      {row.next != null && (
        <View style={styles.inset} testID={`auto.next.${k}`}>
          <Glyph paths={CLOCK} ink={tokens.colorInk} side={16} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.figures]}>
            {row.next}
          </Text>
        </View>
      )}
      {row.savedAsk != null && (
        <View style={styles.inset} testID={`auto.savedAsk.${k}`}>
          <Glyph paths={CLOCK} ink={tokens.colorInk} side={16} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.figures]}>
            {row.savedAsk}
          </Text>
        </View>
      )}
      {row.unavailable != null && cut && !manage && (
        <View style={styles.inset}>
          <View style={styles.ring} />
          <Text size={14} weight="semibold" style={styles.grow}>
            {row.unavailable}
          </Text>
        </View>
      )}
      {row.unavailable != null && (!cut || manage) && (
        <View style={styles.inset}>
          <View style={styles.ring} />
          <Pressable
            onPress={() => router.push(REPLY_BY)}
            accessibilityRole="link"
            hitSlop={tokens.spaceSm}
            style={styles.grow}
            testID="auto.replyBy"
          >
            <Text size={14} weight="semibold" style={styles.accentText}>
              {cut ? CUT.replyBy : row.unavailable}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** A row's paid switch with its figure beside it: Before you come's SMS and WhatsApp (sc-4329), Reminders to answer's SMS (sc-163997) and its WhatsApp (sc-181859). */
function PaidInset({
  paid,
  id,
  short,
  manage,
  switchRef,
  onPress,
}: {
  paid: PaidView;
  id: 'paid' | 'remindersSms' | 'remindersWhatsApp';
  short: string | null | undefined;
  manage: boolean;
  switchRef: RefObject<ViewInstance | null>;
  onPress: (id: Focus) => void;
}) {
  const [widths, setWidths] = useState<PaidRowWidths>({
    room: undefined,
    label: undefined,
    toggle: undefined,
    estimate: undefined,
  });
  const figure = paid.credits ?? paid.note ?? null;
  const keep = (key: keyof PaidRowWidths, width: number) =>
    setWidths((now) => (now[key] === width ? now : { ...now, [key]: width }));
  const measured = (key: keyof PaidRowWidths) => (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    keep(key, key === 'room' ? width - 2 * (tokens.spaceMd + INSET_BORDER) : width);
  };
  const beside =
    figure != null &&
    estimateBeside(widths, { label: tokens.spaceSm, estimate: tokens.spaceMd }, PixelRatio.get());

  return (
    <View
      style={[styles.inset, styles.paid, !beside && styles.paidBelow]}
      onLayout={measured('room')}
      testID={`auto.${id}`}
    >
      <MeasuredWords
        words={[paid.name]}
        size={15}
        weight="semibold"
        onWidth={(_, width) => keep('label', width)}
      />
      <View style={styles.paidTop}>
        <Text size={15} weight="semibold" style={styles.paidName}>
          {paid.name}
        </Text>
        <View ref={switchRef} onLayout={measured('toggle')}>
          <OnOffSwitch
            on={paid.on}
            words={paid.words}
            label={paid.name}
            hint={[manage ? null : NO_SWITCH, figure, short].filter(Boolean).join(' ')}
            disabled={!paid.live || !manage}
            onChange={() => onPress(id)}
            testID={`auto.switch.${id}`}
          />
        </View>
      </View>
      {paid.credits != null && (
        <View
          style={[styles.coinLine, !beside && styles.coinBelow]}
          onLayout={measured('estimate')}
          testID={`auto.${id}.credits`}
        >
          <Glyph paths={COIN} ink={tokens.colorInk} side={16} />
          <Text size={14} weight="semibold" style={styles.figures}>
            {paid.credits}
          </Text>
        </View>
      )}
      {paid.credits == null && paid.note != null && (
        <View style={styles.coinLine} onLayout={measured('estimate')} testID={`auto.${id}.note`}>
          <Text size={14} weight="medium" style={styles.secondary}>
            {paid.note}
          </Text>
        </View>
      )}
    </View>
  );
}

function TurnOff({
  s,
  apply,
  wide,
  switches,
}: {
  s: AutoState;
  apply: Apply;
  wide: boolean;
  switches: Switches;
}) {
  const words = confirmWords(s);
  const key = s.confirm ?? 'reminders';
  const keep = () => apply(keepOn(s), key);

  return (
    <Sheet
      open={s.confirm != null}
      onClose={keep}
      opener={switches[key]}
      docked={wide}
      testID="auto.confirm"
    >
      {words != null && (
        <View style={styles.sheet}>
          <Text size={22} weight="bold" accessibilityRole="header">
            {words.title}
          </Text>
          <Text size={15} style={styles.secondary}>
            {words.body}
          </Text>
          <View style={styles.sheetActions}>
            <DestructiveButton
              label={AW.turnOff}
              stacked
              onPress={() => apply(confirmOff(s), key)}
              testID="auto.confirm.off"
            />
            <QuietButton label={AW.keepOn} onPress={keep} testID="auto.confirm.keep" />
          </View>
        </View>
      )}
    </Sheet>
  );
}

const INSET_BORDER = 1;

const styles = StyleSheet.create({
  body: { gap: tokens.spaceLg, padding: tokens.spaceLg, paddingBottom: tokens.space3xl },
  bodyPane: { paddingHorizontal: 0, paddingTop: 22 },
  bodyPushed: { gap: tokens.spaceLg },
  header: { gap: tokens.spaceXs },
  eventLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  card: {
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
  },
  row: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceLg,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  rowTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceMd },
  inset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    minHeight: 44,
    paddingHorizontal: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
    borderWidth: INSET_BORDER,
    borderColor: tokens.colorInsetBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  paid: { rowGap: tokens.spaceXs, columnGap: tokens.spaceMd },
  paidBelow: { flexDirection: 'column', alignItems: 'stretch' },
  paidTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    flexGrow: 1,
    flexShrink: 1,
  },
  paidName: { flexGrow: 1, flexShrink: 1 },
  coinLine: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  coinBelow: { alignSelf: 'flex-start' },
  ring: {
    width: 12,
    height: 12,
    borderWidth: 2,
    borderColor: tokens.colorInkSecondary,
    borderRadius: tokens.radiusPill,
    backgroundColor: 'transparent',
  },
  phase: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceXxs,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorAccentTint,
  },
  phaseDraft: { backgroundColor: tokens.colorNeutralFill },
  phaseMark: {
    width: 8,
    height: 8,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorAccent,
  },
  bone: { borderRadius: tokens.radiusSmall, backgroundColor: tokens.colorNeutralFill },
  boneTitle: { width: '40%', height: 20 },
  boneLine: { width: '80%', height: 14 },
  boneInset: { width: '100%', height: 44 },
  sheet: { gap: tokens.spaceMd, padding: tokens.spaceXl },
  sheetActions: { gap: tokens.spaceSm, marginTop: tokens.spaceSm },
  why: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  whyMark: { paddingTop: 1 },
  grow: { flex: 1 },
  secondary: { color: tokens.colorInkSecondary },
  accentText: { color: tokens.colorAccentText },
  figures: { fontVariant: ['tabular-nums'] },
});
