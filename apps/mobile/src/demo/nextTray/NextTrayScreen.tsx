import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, QuietButton, SecondaryButton } from '../../components/Buttons.tsx';
import { Field, TextField } from '../../components/Field.tsx';
import { ReadOut, useReadOut } from '../../components/ReadOut.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { Text } from '../../components/Text.tsx';
import { serviceTabsFor } from '../../kit/serviceTabs.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { type Ask, askTitle } from '../askAtTable/askAtTableModel.ts';
import { Glyph } from '../queue/QueueParts.tsx';
import { Chip, PATHS, TextAction, shared } from '../service/HowItsGoingParts.tsx';
import { WARN } from '../service/RequestsScreen.tsx';
import { DockedUndo, FitTabBar, useFoot } from '../undoDock/UndoDock.tsx';
import {
  type ServiceTab,
  type TabLanguage,
  type UndoSize,
  tabLanguageOf,
  undoDocks,
  undoScale,
  undoSizeOf,
} from '../undoDock/undoDockRules.ts';
import {
  CLOSED_FIRST,
  CLOSED_FIRST_WHAT,
  DECLINE_BLANK,
  LEAD,
  LEAD_FIRST,
  NOTHING_TO_SERVE,
  NOT_SENT_HEADING,
  type NextState,
  type Request,
  SECTION,
  type TrayStateName,
  WAITER,
  afterClose,
  chooseHeld,
  closeCard,
  dish,
  doneRequest,
  goNext,
  goOffline,
  guestOf,
  heldAt,
  keepRequest,
  leaveNext,
  nextTray,
  noTablesLine,
  openList,
  readyLine,
  reasonFor,
  reconnect,
  seed,
  sendDecline,
  setPerTrip,
  startDecline,
  startTray,
  stripLine,
  takeRequest,
  trayStateOf,
  undo,
  undoOver,
  undoTooLate,
  waitingOnKitchen,
} from './nextTrayModel.ts';
import { Kicker, type SetS, TrayInHand, Waiting, Who, type Words, type Z } from './TrayInHand.tsx';

const NEXT_WORDS: Readonly<Record<Words, readonly [string, Words]>> = {
  sample: ['Long names on the tray', 'en'],
  en: ['Long names, Spanish words', 'es'],
  es: ['Back to the sample names', 'sample'],
};

/** ?size= stands in for the device's text size on the Undo line and the tabs, ?lang=fr for the tabs' words (sc-126439); with ?size= the person also holds service.manage, so the tabs are four, Team the fourth (sc-36034). */
export function NextTrayRoute() {
  const params = useLocalSearchParams<{
    state?: string;
    words?: string;
    size?: string;
    lang?: string;
  }>();
  const state = trayStateOf(params.state);
  const words = startWordsOf(params.words, state);
  const size = undoSizeOf(params.size);
  const language = tabLanguageOf(params.lang);

  return (
    <NextTray
      key={`${state}.${words}.${size}.${language}`}
      start={state}
      startWords={words}
      size={size}
      language={language}
      manage={params.size != null}
    />
  );
}

function startWordsOf(raw: string | undefined, state: TrayStateName): Words {
  if (raw === 'en' || raw === 'es' || raw === 'sample') return raw;
  return state === 'narrow' ? 'en' : 'sample';
}

const HEADING = 'heading';
const noticeOf = (id: string) => `notice.${id}`;
const wordsOf = (id: string) => `words.${id}`;

interface RequestFocus {
  hold: (key: string, node: ScreenReaderTarget | null) => void;
  answer: (next: NextState, id: string) => void;
  close: (id: string) => void;
}

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

function NextTray({
  start,
  startWords,
  size,
  language,
  manage,
}: {
  start: TrayStateName;
  startWords: Words;
  size: UndoSize;
  language: TabLanguage;
  manage: boolean;
}) {
  const { kind } = useLayout();
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [s, setS] = useState<NextState>(() => seed(start));
  const [tab, setTab] = useState<ServiceTab>('next');
  const [words, setWords] = useState<Words>(startWords);
  const [room, setRoom] = useState(0);
  const { foot, onBand } = useFoot();
  const phone = kind === 'phone';
  const scale = undoScale(size, fontScale);
  const docked = undoDocks(scale);
  const z: Z = { phone, side: phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit, words };
  const targets = useRef(new Map<string, ScreenReaderTarget | null>());
  const [aim, setAim] = useState<{ to: string } | null>(null);
  useReadOut(s.say === '' ? null : s.say, { answer: s });
  useEffect(() => {
    if (aim != null) moveScreenReaderFocus(targets.current.get(aim.to) ?? null);
  }, [aim]);

  const focus: RequestFocus = {
    hold: (key, node) => targets.current.set(key, node),
    answer: (next, id) => {
      setS(next);
      if (next.requests.some((r) => r.id === id && r.closed != null)) setAim({ to: noticeOf(id) });
    },
    close: (id) => {
      const to = afterClose(s, id);
      setS(closeCard(s, id));
      setAim({ to: to == null ? HEADING : wordsOf(to) });
    },
  };
  const pickTab = (to: ServiceTab) => {
    if (to !== 'next') setS(leaveNext(s));
    setTab(to);
  };

  const head = <Head s={s} setS={setS} z={z} docked={docked} hold={focus.hold} />;
  const demo = <Switches s={s} setS={setS} start={start} words={words} setWords={setWords} />;
  const tabs = (
    <FitTabBar
      tabs={serviceTabsFor({ phone, manage })}
      current={tab}
      onPick={pickTab}
      bottom={insets.bottom}
      scale={scale}
      language={language}
    />
  );
  const floor = tab === 'service' ? <ServiceNote /> : tab === 'team' ? <TeamNote /> : <FloorNote />;
  const footSpace = docked && (
    <View style={{ height: foot }} {...hidden} testID="nextTray.undo.foot" />
  );
  const band = docked && tab === 'next' && s.undo != null && (
    <DockedUndo
      line={s.undo.what}
      until={s.undo.until}
      kept={false}
      scale={scale}
      room={room}
      onUndo={() => setS(undo(s))}
      onHeight={onBand}
      testID="nextTray.undo"
    />
  );

  if (kind === 'tabletLandscape') {
    const inHand = s.tray != null || s.afterTray != null;
    return (
      <View style={[styles.page, { paddingTop: insets.top }]}>
        <View style={[styles.row, styles.right]}>
          <View style={styles.left} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
            <ScrollView contentContainerStyle={styles.body}>
              {head}
              {tab === 'next' ? (
                <List s={s} setS={setS} z={z} focus={focus} withTray={false} />
              ) : (
                floor
              )}
              {footSpace}
            </ScrollView>
            {band}
          </View>
          <ScrollView style={styles.right} contentContainerStyle={styles.body}>
            {inHand ? (
              <>
                <TrayInHand s={s} setS={setS} z={z} />
                <AfterTray s={s} setS={setS} z={z} />
              </>
            ) : (
              <Text size={15} style={shared.secondary}>
                No tray in hand. Start one from Next.
              </Text>
            )}
            {demo}
          </ScrollView>
        </View>
        {tabs}
      </View>
    );
  }

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <View style={shared.grow} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
        <ScrollView contentContainerStyle={[styles.body, phone && styles.bodyPhone]}>
          {head}
          {tab === 'next' ? <List s={s} setS={setS} z={z} focus={focus} withTray /> : floor}
          {demo}
          {footSpace}
        </ScrollView>
        {band}
      </View>
      {tabs}
    </View>
  );
}

function Head({
  s,
  setS,
  z,
  docked,
  hold,
}: {
  s: NextState;
  setS: SetS;
  z: Z;
  docked: boolean;
  hold: RequestFocus['hold'];
}) {
  return (
    <View style={styles.head}>
      <Pressable
        onPress={goBack}
        accessibilityRole="button"
        style={[styles.back, { minHeight: z.side }]}
        testID="nextTray.back"
      >
        <Text size={15} weight="semibold" style={shared.accent}>
          Back
        </Text>
      </Pressable>
      <Text ref={(n) => hold(HEADING, n)} size={30} weight="bold" accessibilityRole="header">
        Next
      </Text>
      <Text size={15} style={shared.secondary}>
        {s.onSection ? `${WAITER} · ${SECTION}` : WAITER}
      </Text>
      <ReadOut words={stripLine(s)} style={styles.strip} accessibilityRole="text">
        {s.online ? (
          <View style={styles.dot} />
        ) : (
          <Glyph paths={PATHS.offline} ink={tokens.colorInk} side={16} />
        )}
        <Text size={14} weight={s.online ? 'medium' : 'semibold'} style={shared.grow}>
          {stripLine(s)}
        </Text>
      </ReadOut>
      {s.refused !== '' && (
        <View accessibilityRole="alert" style={styles.notice} testID="nextTray.refused">
          <Glyph paths={PATHS.offline} ink={tokens.colorInk} side={18} />
          <Text size={15} weight="semibold" style={shared.grow}>
            {s.refused}
          </Text>
        </View>
      )}
      {s.notSent.length > 0 && (
        <View accessibilityRole="alert" style={styles.notSent} testID="nextTray.notSent">
          <Text size={15} weight="bold">
            {NOT_SENT_HEADING}
          </Text>
          {s.notSent.map((line) => (
            <Text key={line} size={15} weight="medium">
              {line}
            </Text>
          ))}
          <View style={styles.start}>
            <SecondaryButton
              label="Dismiss"
              onPress={() => setS({ ...s, notSent: [] })}
              testID="nextTray.notSent.ok"
            />
          </View>
        </View>
      )}
      {docked ? null : s.undo == null ? (
        <View style={styles.undo} {...hidden} testID="nextTray.undo.slot" />
      ) : (
        <View style={[styles.undo, styles.undoShown]}>
          <View style={shared.grow}>
            <Text size={15} weight="semibold">
              {s.undo.what}
            </Text>
            <Text size={13} weight="medium" style={shared.secondary}>
              {`Undo until ${s.undo.until}`}
            </Text>
          </View>
          <TextAction
            label="Undo"
            paths={PATHS.sentBack}
            onPress={() => setS(undo(s))}
            accessibilityLabel={`Undo ${s.undo.what}`}
            testID="nextTray.undo"
          />
        </View>
      )}
    </View>
  );
}

function List({
  s,
  setS,
  z,
  focus,
  withTray,
}: {
  s: NextState;
  setS: SetS;
  z: Z;
  focus: RequestFocus;
  withTray: boolean;
}) {
  const offer = nextTray(s);
  const open = openList(s);
  const held = waitingOnKitchen(s);
  const nothing = s.onSection && s.tray == null && s.afterTray == null && offer == null;
  return (
    <View style={styles.list}>
      {!s.onSection && (
        <Text size={17} weight="semibold" testID="nextTray.noTables">
          {noTablesLine(LEAD)}
        </Text>
      )}
      {withTray && <TrayInHand s={s} setS={setS} z={z} />}
      {withTray && <AfterTray s={s} setS={setS} z={z} />}
      {open.map((it) =>
        it.kind === 'ask' ? (
          <AskCard key={`ask.${it.ask.table}`} a={it.ask} z={z} />
        ) : (
          <RequestCard key={it.request.id} r={it.request} s={s} setS={setS} z={z} focus={focus} />
        ),
      )}
      {offer != null && <Offer s={s} setS={setS} z={z} />}
      {nothing && open.length === 0 && (
        <Text size={17} weight="semibold" testID="nextTray.nothing">
          {NOTHING_TO_SERVE}
        </Text>
      )}
      {held.length > 0 && (
        <View style={styles.section}>
          <View style={styles.rowCenter}>
            <Glyph paths={PATHS.hourglass} ink={tokens.colorInk} side={18} />
            <Text size={19} weight="bold" accessibilityRole="header">
              Waiting on the kitchen
            </Text>
          </View>
          {held.map((p) => {
            const g = guestOf(p.guest);
            return (
              <View key={p.id} style={shared.card}>
                <Kicker>{`${g.table} · Seat ${g.seat}`}</Kicker>
                <Text size={17} weight="semibold">
                  {g.name}
                </Text>
                <Text size={15}>{`Waiting for ${(p.held?.items ?? []).join(', ')}`}</Text>
                {readyLine(p) !== '' && (
                  <Text size={14} style={shared.secondary}>
                    {readyLine(p)}
                  </Text>
                )}
                {p.held?.choice === 'wait' && (
                  <Text size={14} style={shared.secondary}>
                    Wait for all
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

function Offer({ s, setS, z }: { s: NextState; setS: SetS; z: Z }) {
  const offer = nextTray(s);
  if (offer == null) return null;
  const n = s.perTrip;
  return (
    <View style={[shared.card, styles.offer]} testID="nextTray.offer">
      <View style={styles.stepper}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Plates per trip"
          accessibilityValue={{ min: 1, max: 8, now: n, text: String(n) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) =>
            setS(setPerTrip(s, e.nativeEvent.actionName === 'increment' ? n + 1 : n - 1))
          }
          style={styles.stepLabel}
        >
          <Text size={15} weight="semibold">
            Plates per trip
          </Text>
          <Waiting on={s.waiting.includes('perTrip')} />
        </View>
        <View style={styles.rowCenter}>
          <Step
            side={z.side}
            plus={false}
            off={n <= 1}
            onPress={() => setS(setPerTrip(s, n - 1))}
          />
          <Text size={20} weight="bold" style={styles.stepNumber} accessible={false}>
            {String(n)}
          </Text>
          <Step side={z.side} plus off={n >= 8} onPress={() => setS(setPerTrip(s, n + 1))} />
        </View>
      </View>
      <Kicker>Next tray</Kicker>
      <Text size={28} weight="bold" accessibilityRole="header">
        {offer.table}
      </Text>
      <Text size={15} style={shared.secondary}>
        {offer.plates.length === 1 ? '1 plate' : `${offer.plates.length} plates`}
      </Text>
      {offer.plates.map((p) => (
        <View key={p.id} style={styles.offerPlate}>
          <Who plate={p}>
            <Text size={14} style={shared.secondary}>
              {dish(p)}
            </Text>
          </Who>
        </View>
      ))}
      {s.tray == null && (
        <PrimaryButton
          label="Start the tray"
          onPress={() => setS(startTray(s))}
          testID="nextTray.start"
        />
      )}
    </View>
  );
}

function Step({
  side,
  plus,
  off,
  onPress,
}: {
  side: number;
  plus: boolean;
  off: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      accessibilityLabel={plus ? 'More plates per trip' : 'Fewer plates per trip'}
      style={({ pressed }) => [
        styles.step,
        { width: side, height: side },
        off && styles.stepOff,
        pressed && styles.pressed,
      ]}
      testID={`nextTray.perTrip.${plus ? 'plus' : 'minus'}`}
    >
      <Glyph
        paths={plus ? ['M12 5v14', 'M5 12h14'] : ['M5 12h14']}
        ink={off ? tokens.colorInkTertiary : tokens.colorInk}
        side={20}
      />
    </Pressable>
  );
}

function AfterTray({ s, setS, z }: { s: NextState; setS: SetS; z: Z }) {
  const table = s.afterTray;
  if (table == null) return null;
  const held = heldAt(s, table);
  return (
    <View style={[shared.card, styles.offer]} testID="nextTray.afterTray">
      <Kicker>{`${table} · Held`}</Kicker>
      <Text size={22} weight="bold" accessibilityRole="header">
        {`Still waiting at ${table}`}
      </Text>
      {held.map((p) => {
        const g = guestOf(p.guest);
        const h = p.held;
        if (h == null) return null;
        return (
          <View key={p.id} style={styles.offerPlate}>
            <Who plate={p}>
              <Text size={15}>{`Waiting for ${h.items.join(', ')}`}</Text>
              {readyLine(p) !== '' && (
                <Text size={14} style={shared.secondary}>
                  {readyLine(p)}
                </Text>
              )}
            </Who>
            <View style={styles.choices}>
              {h.anyReady && (
                <SecondaryButton
                  label="What’s ready, now"
                  paired={z.phone}
                  onPress={() => setS(chooseHeld(s, p.id, 'now'))}
                  accessibilityLabel={`What’s ready, now, ${g.name}`}
                  testID={`nextTray.held.${p.id}.now`}
                />
              )}
              <SecondaryButton
                label="Wait for all"
                paired={z.phone}
                onPress={() => setS(chooseHeld(s, p.id, 'wait'))}
                accessibilityLabel={`Wait for all, ${g.name}`}
                testID={`nextTray.held.${p.id}.wait`}
              />
            </View>
            <Waiting on={s.waiting.includes(p.id)} />
          </View>
        );
      })}
      <PrimaryButton label="Next tray" onPress={() => setS(goNext(s))} testID="nextTray.next" />
    </View>
  );
}

function AskCard({ a, z }: { a: Ask; z: Z }) {
  return (
    <Pressable
      onPress={() => router.push('/demo/ask-at-table?state=askOpen')}
      accessibilityRole="button"
      accessibilityLabel={askTitle(a)}
      style={({ pressed }) => [shared.card, { minHeight: z.side }, pressed && styles.pressed]}
      testID={`nextTray.ask.${a.table}`}
    >
      <Chip word="Ask at the table" paths={PATHS.request} tone="attention" />
      <Text size={20} weight="bold">
        {askTitle(a)}
      </Text>
    </Pressable>
  );
}

function RequestCard({
  r,
  s,
  setS,
  z,
  focus,
}: {
  r: Request;
  s: NextState;
  setS: SetS;
  z: Z;
  focus: RequestFocus;
}) {
  const where = r.seat == null ? r.table : `${r.table} · seat ${r.seat}`;
  return (
    <View style={shared.card} testID={`nextTray.request.${r.id}`}>
      <View style={styles.rowCenter}>
        <Glyph paths={PATHS.request} ink={tokens.colorInk} side={16} />
        <Kicker>{`Request · ${where}`}</Kicker>
      </View>
      <Text ref={(n) => focus.hold(wordsOf(r.id), n)} size={17} weight="semibold">
        {r.words}
      </Text>
      {r.closed == null && (
        <Text size={14} style={shared.secondary}>
          {r.mine ? `Yours · opened ${r.opened}` : `Nobody has it yet · opened ${r.opened}`}
        </Text>
      )}
      {r.closed != null ? (
        <View style={styles.section}>
          <View
            ref={(n) => focus.hold(noticeOf(r.id), n)}
            accessible
            accessibilityLabel={r.closed.notice}
            style={styles.notice}
            testID={`nextTray.closed.${r.id}`}
          >
            <Glyph paths={WARN} ink={tokens.colorAttentionText} side={18} />
            <Text size={15} weight="semibold" style={shared.grow}>
              {r.closed.notice}
            </Text>
          </View>
          <View style={styles.rowCenter}>
            <Glyph
              paths={r.closed.outcome === 'Done' ? PATHS.check : PATHS.close}
              ink={tokens.colorInk}
              side={16}
            />
            <Text size={15} weight="semibold">
              {r.closed.outcome}
            </Text>
          </View>
          {r.closed.reason !== '' && (
            <Text size={15}>{`Why it can’t be done: ${r.closed.reason}`}</Text>
          )}
          <View style={styles.start}>
            <SecondaryButton
              label="Close"
              tall={z.phone}
              onPress={() => focus.close(r.id)}
              accessibilityLabel={`Close, ${r.words}`}
              testID={`nextTray.closed.${r.id}.close`}
            />
          </View>
        </View>
      ) : r.declining ? (
        <View style={styles.section}>
          <Field label="Why it can’t be done" error={r.reasonWrong ? DECLINE_BLANK : null}>
            <TextField
              accessibilityLabel="Why it can’t be done"
              value={r.reason}
              onChangeText={(v) => setS(reasonFor(s, r.id, v))}
              wrong={r.reasonWrong}
              testID={`nextTray.reason.${r.id}`}
            />
          </Field>
          <View style={styles.choices}>
            <QuietButton
              label="Keep it"
              onPress={() => setS(keepRequest(s, r.id))}
              testID={`nextTray.keepRequest.${r.id}`}
            />
            <PrimaryButton
              label="Decline request"
              onPress={() => focus.answer(sendDecline(s, r.id), r.id)}
              testID={`nextTray.declineSend.${r.id}`}
            />
          </View>
        </View>
      ) : (
        <View style={styles.choices}>
          <PrimaryButton
            label={r.mine ? 'Done' : 'I’ll do it'}
            paired
            onPress={() => focus.answer(r.mine ? doneRequest(s, r.id) : takeRequest(s, r.id), r.id)}
            testID={`nextTray.request.${r.id}.${r.mine ? 'done' : 'take'}`}
          />
          <SecondaryButton
            label="Decline"
            paired
            onPress={() => setS(startDecline(s, r.id))}
            testID={`nextTray.request.${r.id}.decline`}
          />
        </View>
      )}
    </View>
  );
}

function ServiceNote() {
  return (
    <DemoOnly title="Board only: Service is sc-4009’s, in its own demo">
      <SecondaryButton
        label="Open Service’s demo"
        onPress={() => router.push('/demo/service-fire')}
        testID="nextTray.demo.service"
      />
    </DemoOnly>
  );
}

function TeamNote() {
  return (
    <DemoOnly title="Board only: Team is sc-36034’s, in its own demo">
      <SecondaryButton
        label="Open Team’s demo"
        onPress={() => router.push('/demo/team')}
        testID="nextTray.demo.team"
      />
    </DemoOnly>
  );
}

function FloorNote() {
  return (
    <DemoOnly title="Board only: Floor is sc-4021’s, in its own demo">
      <SecondaryButton
        label="Open Floor’s demo"
        onPress={() => router.push('/demo/floor')}
        testID="nextTray.demo.floor"
      />
    </DemoOnly>
  );
}

function Switches({
  s,
  setS,
  start,
  words,
  setWords,
}: {
  s: NextState;
  setS: SetS;
  start: TrayStateName;
  words: Words;
  setWords: (to: Words) => void;
}) {
  return (
    <DemoOnly title="Board only: the connection, and the room around this phone">
      <SecondaryButton
        label={NEXT_WORDS[words][0]}
        onPress={() => setWords(NEXT_WORDS[words][1])}
        testID="nextTray.demo.spanish"
      />
      {seed(start).closedFirst !== 'nobody' && (
        <>
          <Text size={14} style={shared.secondary}>
            {`Before the next press: ${CLOSED_FIRST_WHAT[s.closedFirst]}.`}
          </Text>
          {CLOSED_FIRST.filter((who) => who !== s.closedFirst).map((who) => (
            <SecondaryButton
              key={who}
              label={CLOSED_FIRST_WHAT[who]}
              onPress={() => setS({ ...s, closedFirst: who })}
              testID={`nextTray.demo.closedFirst.${who}`}
            />
          ))}
        </>
      )}
      {s.undo != null && (
        <>
          <SecondaryButton
            label="Let Undo’s 2 minutes pass"
            onPress={() => setS(undoOver(s))}
            testID="nextTray.demo.undoOver"
          />
          <SecondaryButton
            label="Undo reaches the server too late"
            onPress={() => setS(undoTooLate(s))}
            testID="nextTray.demo.undoLate"
          />
        </>
      )}
      <SecondaryButton
        label={s.online ? 'Lose the connection' : 'Come back online'}
        onPress={() => setS(s.online ? goOffline(s) : reconnect(s))}
        testID="nextTray.demo.online"
      />
      {s.leadTookOff != null && (
        <Text size={14} style={shared.secondary}>
          {`Meanwhile, ${LEAD_FIRST} took ${guestOf(s.leadTookOff.split('.')[0] ?? '').name} off this tray on Floor.`}
        </Text>
      )}
      <SecondaryButton
        label="Start this state again"
        onPress={() => setS(seed(start))}
        testID="nextTray.demo.reset"
      />
    </DemoOnly>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorPage },
  row: { flexDirection: 'row' },
  left: { width: 440, borderRightWidth: 1, borderRightColor: tokens.colorBorder },
  right: { flex: 1 },
  body: { padding: tokens.space3xl, gap: tokens.spaceXl, paddingBottom: tokens.space6xl },
  bodyPhone: { paddingHorizontal: tokens.spaceXl },
  back: { alignSelf: 'flex-start', justifyContent: 'center' },
  head: { gap: tokens.spaceXs },
  strip: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: tokens.colorAccent },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  notSent: {
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
  },
  start: { alignItems: 'flex-start' },
  undo: {
    minHeight: 72,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusInset,
  },
  undoShown: { backgroundColor: tokens.colorInset },
  list: { gap: tokens.spaceLg },
  section: { gap: tokens.spaceSm },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  offer: { gap: tokens.spaceSm },
  offerPlate: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spaceSm,
    paddingBottom: tokens.spaceSm,
  },
  stepLabel: { flex: 1, minWidth: 120 },
  stepNumber: { minWidth: 28, textAlign: 'center' },
  step: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  stepOff: { borderStyle: 'dashed', backgroundColor: tokens.colorInset },
  pressed: { opacity: tokens.opacityPressed },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
});
