import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { QuietButton } from '../../components/Buttons.tsx';
import { DoneLine } from '../../components/FormLayers.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { ReadOut } from '../../components/ReadOut.tsx';
import { Sheet, SheetScrollView } from '../../components/Sheet.tsx';
import { TextAction } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import { Title } from '../../components/Title.tsx';
import { type ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { SAMPLE_RETRY_AFTER, limitEndsAt, stillLimited } from '../askLimited.ts';
import {
  type Ask,
  type FirstToEnd,
  LW,
  type LimitState,
  type Owners,
  type Refusal,
  type Way,
  answerOf,
  endOf,
  mayAsk,
  notSentLine,
  planWayOf,
  refusalOf,
  refusedOn,
} from './limitRules.ts';
import { PLAN_NAME } from './planLift.ts';

const SENDING_MS = 900;
const LINES_FLOOR = 140;
const GLYPH_ROW = 26;

/** sc-3930 in the app: a bottom sheet on a phone, a centred dialog on a tablet either way round, over the screen it was met on. */
export function LimitReachedScreen({
  limit,
  role,
  ask,
  override,
  firstToEnd,
  limited = false,
  on = 'free',
}: LimitState) {
  const insets = useSafeAreaInsets();
  const { kind } = useLayout();
  const [open, setOpen] = useState(true);
  const [times, setTimes] = useState(0);
  const [told, setTold] = useState<string | null>(null);
  const refusal = refusalOf(limit, override, firstToEnd, on);
  const opener = useRef<ScreenReaderTarget>(null);
  const close = () => {
    setOpen(false);
    setTold(`${refusal.back}: the work is as it was.`);
  };

  return (
    <View style={[styles.page, { paddingTop: insets.top + tokens.spaceXl }]}>
      <View style={[styles.shell, kind !== 'phone' && styles.wide]}>
        <Title size={kind === 'phone' ? 28 : 34} accessibilityRole="header">
          {refusedOn(limit)}
        </Title>
        <Text size={tokens.typeBodyPhone.size} muted>
          The screen the refusal was met on, as a shell. Nothing on it changed.
        </Text>
        <DemoOnly
          title={
            told ??
            `Role: ${role === 'manage' ? 'billing.manage' : 'anyone else'}. Plan: ${PLAN_NAME[on]}. In the app no refusal says where plans are changed.`
          }
        >
          {!open && (
            <QuietButton
              ref={opener}
              label="Show the refusal again"
              onPress={() => {
                setTold(null);
                setTimes(times + 1);
                setOpen(true);
              }}
              testID="demo.limit.again"
            />
          )}
          <QuietButton label="Back to the demo" onPress={goBack} testID="demo.limit.back" />
        </DemoOnly>
      </View>
      <Sheet open={open} opener={opener} onClose={close}>
        <LimitRefusal
          key={times}
          refusal={refusal}
          role={role}
          start={ask}
          limited={limited}
          tell={setTold}
          onBack={close}
        />
      </Sheet>
    </View>
  );
}

function LimitRefusal({
  refusal,
  role,
  start,
  limited,
  tell,
  onBack,
}: {
  refusal: Refusal;
  role: LimitState['role'];
  start: Ask;
  /** Opens past the hourly limit, its line already naming the minute (sc-171229). */
  limited: boolean;
  tell: (words: string) => void;
  onBack: () => void;
}) {
  const planWay = planWayOf(refusal, role);
  const [offline, setOffline] = useState(false);
  const [owners, setOwners] = useState<Owners>(start.now === 'sent' ? start.owners : 'several');
  const [opened] = useState(Date.now);
  const [limitUntil, setLimitUntil] = useState(() => (limited ? limitEndsAt(opened) : null));
  const [first] = useState(() =>
    limited ? answerOf(false, owners, SAMPLE_RETRY_AFTER, opened) : start,
  );
  const [linesHeight, setLinesHeight] = useState(0);
  const [titleLine, setTitleLine] = useState(0);

  return (
    <View style={styles.sheet} accessibilityRole="alert">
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
            onTextLayout={(event) => setTitleLine(event.nativeEvent.lines[0]?.height ?? 0)}
          >
            {refusal.title}
          </Text>
        </View>
      </ScrollView>
      <SheetScrollView
        bounces={false}
        keyboardShouldPersistTaps="handled"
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
        {refusal.ways.map((way) => (
          <WayPast key={way} way={way} firstToEnd={refusal.firstToEnd} tell={tell} />
        ))}
        {planWay != null && refusal.plan?.line != null && (
          <Text size={15.5}>{refusal.plan.line}</Text>
        )}
        {planWay === 'inApp' && (
          <Text size={15} weight="medium">
            {LW.inApp}
          </Text>
        )}
        {planWay === 'ask' && (
          <AskOwner start={first} offline={offline} owners={owners} limitUntil={limitUntil} />
        )}
      </SheetScrollView>
      <Pill
        label={refusal.back}
        kind="secondary"
        height={tokens.sizeHitPhonePrimary}
        onPress={onBack}
        testID="demo.limit.wayBack"
      />
      {planWay === 'ask' && (
        <DemoOnly title="Stand-in for the server, in the demo only.">
          <QuietButton
            label={offline ? 'Offline: on' : 'Offline: off'}
            onPress={() => setOffline(!offline)}
            testID="demo.limit.offline"
          />
          <QuietButton
            label={owners === 'one' ? 'Owners: one' : 'Owners: several'}
            onPress={() => setOwners(owners === 'one' ? 'several' : 'one')}
            testID="demo.limit.owners"
          />
          <QuietButton
            label={limitUntil != null ? 'Past the hourly limit: on' : 'Past the hourly limit: off'}
            onPress={() => setLimitUntil(limitUntil != null ? null : limitEndsAt(Date.now()))}
            testID="demo.limit.limited"
          />
        </DemoOnly>
      )}
    </View>
  );
}

function WayPast({
  way,
  firstToEnd,
  tell,
}: {
  way: Way;
  firstToEnd: FirstToEnd | null;
  tell: (words: string) => void;
}) {
  if (way === 'goLive') {
    if (firstToEnd == null) return null;
    const { date, time } = endOf(firstToEnd.endsAt, firstToEnd.timeZone);
    return (
      <View style={styles.inset}>
        <Glyph name="clock" size={16} ink={tokens.colorInk} weight={2.2} />
        <Text size={15} style={styles.grow}>
          {LW.goLive(firstToEnd.name, date, time)}
        </Text>
      </View>
    );
  }

  if (way === 'removeGuest')
    return (
      <View style={styles.row}>
        <Text size={15} weight="semibold">
          {LW.removeGuest}
        </Text>
        <Text size={14} style={styles.secondary}>
          {LW.removeGuestLine}
        </Text>
        <TextAction
          label={LW.toGuestList}
          onPress={() => tell('The guest list opens, with the form kept.')}
          testID="demo.limit.guestList"
        />
      </View>
    );

  const withdraw = way === 'withdraw';
  return (
    <Pressable
      style={[styles.row, styles.rowLink]}
      accessibilityRole="link"
      onPress={() => tell('Members opens, with the invitation kept.')}
      testID={`demo.limit.${way}`}
    >
      <View style={styles.grow}>
        <Text size={15} weight="semibold">
          {withdraw ? LW.withdraw : LW.removeMember}
        </Text>
        <Text size={14} style={styles.secondary}>
          {withdraw ? LW.withdrawLine : LW.removeMemberLine}
        </Text>
      </View>
      <Glyph name="chevron" size={16} ink={tokens.colorInkSecondary} weight={2.2} />
    </Pressable>
  );
}

/** Ask an owner in its four states: sending keeps the label and sends nothing more, sent replaces the button, Not sent keeps it, with the minute when past the hourly limit (sc-171229). */
function AskOwner({
  start,
  offline,
  owners,
  limitUntil,
}: {
  start: Ask;
  offline: boolean;
  owners: Owners;
  limitUntil: number | null;
}) {
  const [ask, setAsk] = useState<Ask>(start);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function press(): void {
    if (!mayAsk(ask)) return;
    setAsk({ now: 'sending' });
    timer.current = setTimeout(() => {
      const now = Date.now();
      const retryAfter = limitUntil == null ? null : stillLimited(limitUntil, now);
      setAsk(answerOf(offline, owners, retryAfter, now));
    }, SENDING_MS);
  }

  if (ask.now === 'sent') return <DoneLine text={LW.sent[ask.owners]} size={14.5} />;
  const notSent = notSentLine(ask);

  return (
    <View style={styles.ask}>
      <Pill
        label={LW.askOwner}
        kind="secondary"
        height={tokens.sizeHitPhonePrimary}
        busy={ask.now === 'sending'}
        onPress={press}
        testID="demo.limit.ask"
      />
      {notSent != null && (
        <ReadOut
          words={notSent}
          interrupts
          accessibilityRole="alert"
          style={styles.notSent}
          testID="demo.limit.notSent"
        >
          <View style={styles.notSentMark}>
            <Glyph name="alert" size={15} ink={tokens.colorBroken} weight={2.3} />
          </View>
          <Text
            size={13.5}
            weight="semibold"
            style={[styles.grow, styles.notSentLine, styles.broken, styles.figures]}
          >
            {notSent}
          </Text>
        </ReadOut>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorCard },
  shell: { gap: tokens.spaceLg, paddingHorizontal: tokens.spaceXxl },
  wide: { paddingHorizontal: tokens.space5xl },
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
  ask: { gap: 6 },
  notSent: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  notSentMark: { paddingTop: 1 },
  notSentLine: { lineHeight: 13.5 * 1.4 },
  broken: { color: tokens.colorBroken },
});
