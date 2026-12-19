import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, SecondaryButton } from '../../components/Buttons.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import {
  SHEET_GRABBER_STRIP,
  Sheet,
  SheetActions,
  SheetScrollView,
} from '../../components/Sheet.tsx';
import { Text } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { serviceTabsFor } from '../../kit/serviceTabs.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { wayBackOf } from '../station/wayInRoute.ts';
import { FlagLine, Glyph } from '../queue/QueueParts.tsx';
import {
  Chip,
  type CountKey,
  CountShape,
  PATHS,
  TextAction,
  shared,
} from '../service/HowItsGoingParts.tsx';
import { DockedUndo, FitTabBar, WholeFlag, WholeText, useFoot } from '../undoDock/UndoDock.tsx';
import {
  type TabLanguage,
  type UndoSize,
  tabLanguageOf,
  undoDocks,
  undoScale,
  undoSizeOf,
} from '../undoDock/undoDockRules.ts';
import {
  flagIn,
  flaggedTitleIn,
  seatLabelIn,
  seatNumberSize,
  seatWordIn,
  seatsTitleIn,
} from '../undoDock/wholeWordsRules.ts';
import {
  EVENT,
  type Floor,
  type FloorFlags,
  type Guest,
  LEAD,
  type Place,
  REASONS,
  ROOM_COURSE,
  alertsLead,
  canSendBack,
  canSendBackOwed,
  choicesFor,
  choose,
  closeTable,
  coversLine,
  dismissNotSent,
  flaggedLine,
  flaggedOpen,
  floorDishOf,
  floorFlaggedOf,
  floorSeed,
  floorStateOf,
  groupsOf,
  headerLine,
  heldLine,
  loseConnection,
  mayWrite,
  movedTo,
  namesShown,
  onItLine,
  openSendBack,
  openTable,
  owedLine,
  pickReason,
  reconnect,
  rowSaid,
  seatWord,
  sendBack,
  sendBackItems,
  servedElsewhere,
  servedLine,
  shownPlace,
  stripLine,
  trayLine,
  undo,
  wordOf,
  wordSaid,
  withDish,
  withFlags,
  cancelSendBack,
} from './FloorModel.ts';
import { FloorRequestsPart } from './FloorRequestsPart.tsx';
import { floorRequestsOf } from './floorRequests.ts';

const SEND = ['M12 19V5', 'm6 11 6-6 6 6'];
const CHEVRON_RIGHT = ['m9 6 6 6-6 6'];
const CHEVRON_LEFT = ['m15 6-6 6 6 6'];
const CHECK = ['m5 12 5 5 9-10'];

const OWED_INSET = tokens.spaceMd + 2;

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** ?from= for the way in it opened from (sc-98893): its ‹ names Overview or Your night. ?size= stands in for the device's text size on the Undo line, the tabs and a table's seats, ?lang=fr for their words (sc-126439, sc-135108). ?dish=long renames Pounded yam to a word too wide for its row; ?flag=peanut flags the guest it is served to, so Flagged guests carry it (sc-136118); ?flag=more and ?flag=long add the longest flag words (sc-142320). ?requests=2 or 0 draws the table's Requests part (sc-137720). */
export function FloorRoute() {
  const params = useLocalSearchParams<{
    state?: string;
    from?: string;
    size?: string;
    lang?: string;
    dish?: string;
    flag?: string;
    requests?: string;
  }>();
  const state = floorStateOf(params.state);
  const size = undoSizeOf(params.size);
  const language = tabLanguageOf(params.lang);
  const dish = floorDishOf(params.dish);
  const flags = floorFlaggedOf(params.flag);
  const requests = floorRequestsOf(params.requests);

  return (
    <FloorDemo
      key={`${state}:${params.from ?? ''}:${size}:${language}:${dish}:${flags}:${String(requests)}`}
      start={state}
      back={wayBackOf(params.from)}
      size={size}
      language={language}
      manage={params.size != null}
      dish={dish}
      flags={flags}
      requests={requests}
    />
  );
}

function FloorDemo({
  start,
  back,
  size,
  language,
  manage,
  dish,
  flags,
  requests,
}: {
  start: ReturnType<typeof floorStateOf>;
  back: string | null;
  size: UndoSize;
  language: TabLanguage;
  manage: boolean;
  dish: string;
  flags: FloorFlags;
  requests: number | null;
}) {
  const insets = useSafeAreaInsets();
  const kind = useLayout().kind;
  const { fontScale } = useWindowDimensions();
  const phone = kind === 'phone';
  const wide = kind === 'tabletLandscape';
  const scale = undoScale(size, fontScale);
  const docked = undoDocks(scale);
  const [room, setRoom] = useState(0);
  const { foot, onBand } = useFoot();
  const [f, setF] = useState<Floor>(() => {
    const seed = floorSeed(start);

    return withDish(withFlags(seed, flags), dish);
  });
  const openerRef = useRef<ViewInstance | null>(null);
  const headingRef = useRef<ViewInstance | null>(null);
  const shown = shownPlace(f);
  const inFront = !wide && f.open != null;

  useReadOut(f.said === 0 ? null : f.heard, { answer: f.said });
  useSystemBack(inFront, () => setF(closeTable(f)));

  const tabs = serviceTabsFor({ phone, manage: f.manage || manage });
  const footSpace = docked && (
    <View style={{ height: foot }} {...hidden} testID="floor.undo.foot" />
  );
  const pad = phone ? tokens.spaceXl : 28;
  const inPane = wide && shown != null;
  const band = docked && f.undo != null && (
    <DockedUndo
      line={f.undo.line}
      until={f.undo.until}
      kept={f.undo.kept}
      scale={scale}
      room={room}
      onUndo={() => setF(undo(f))}
      onHeight={onBand}
      testID="floor.undo"
    />
  );

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <View
        style={shared.grow}
        onLayout={(e) => {
          if (!inPane) setRoom(e.nativeEvent.layout.height);
        }}
      >
        <View style={styles.row}>
          {(wide || f.open == null) && (
            <ScrollView
              style={wide ? styles.listPane : shared.grow}
              contentContainerStyle={[styles.body, { paddingHorizontal: wide ? 20 : pad }]}
              testID="floor.list"
            >
              <FloorList
                f={f}
                setF={setF}
                wide={wide}
                phone={phone}
                start={start}
                back={back}
                docked={docked}
              />
              {!inPane && footSpace}
            </ScrollView>
          )}
          {(wide || f.open != null) && shown != null && (
            <View
              style={shared.grow}
              onLayout={(e) => {
                if (inPane) setRoom(e.nativeEvent.layout.height);
              }}
            >
              <ScrollView
                style={shared.grow}
                contentContainerStyle={[styles.body, { paddingHorizontal: pad }]}
                testID="floor.table"
              >
                <TableView
                  f={f}
                  p={shown}
                  setF={setF}
                  wide={wide}
                  phone={phone}
                  headingRef={headingRef}
                  openerRef={openerRef}
                  docked={docked}
                  scale={scale}
                  language={language}
                  requests={requests}
                />
                {footSpace}
              </ScrollView>
              {inPane && band}
            </View>
          )}
        </View>
        {!inPane && band}
      </View>
      <Sheet
        open={f.sheet != null}
        onClose={() => setF(cancelSendBack(f))}
        scrimLabel="Close without sending"
        opener={openerRef}
        testID="floor.sheet"
      >
        <SendBackSheet
          f={f}
          setF={setF}
          phone={phone}
          onSent={() => {
            openerRef.current = headingRef.current;
          }}
        />
      </Sheet>
      <FitTabBar
        tabs={tabs}
        current="floor"
        onPick={() => undefined}
        bottom={Math.max(insets.bottom, tokens.spaceSm)}
        scale={scale}
        language={language}
      />
    </View>
  );
}

function FloorStrip({ f }: { f: Floor }) {
  return (
    <View style={styles.strip}>
      {f.online ? (
        <View style={styles.dot} {...hidden} />
      ) : (
        <Glyph paths={PATHS.offline} ink={tokens.colorInk} side={16} />
      )}
      <Text size={14} weight={f.online ? 'medium' : 'semibold'} style={shared.grow}>
        {stripLine(f)}
      </Text>
    </View>
  );
}

function NotSent({ f, setF }: { f: Floor; setF: (f: Floor) => void }) {
  if (f.notSent.length === 0) return null;
  return (
    <View style={styles.notSent} accessibilityRole="alert" testID="floor.notSent">
      <View style={styles.line}>
        <Glyph paths={PATHS.sentBack} ink={tokens.colorInk} side={18} />
        <Text size={15} weight="bold" style={shared.grow}>
          Not sent · the floor changed while you were offline
        </Text>
      </View>
      {f.notSent.map((t) => (
        <Text key={t} size={15} weight="medium" style={styles.indent}>
          {t}
        </Text>
      ))}
      <View style={styles.indent}>
        <SecondaryButton
          label="Dismiss"
          onPress={() => setF(dismissNotSent(f))}
          testID="floor.notSent.dismiss"
        />
      </View>
    </View>
  );
}

/** Keeps its room with no step offered, so its coming and going moves nothing below the strip (sc-102799). */
function UndoLine({ f, setF }: { f: Floor; setF: (f: Floor) => void }) {
  if (f.undo == null) return <View style={styles.undo} {...hidden} testID="floor.undo.slot" />;
  return (
    <View style={[styles.undo, styles.undoShown]} testID="floor.undo">
      <View style={shared.grow}>
        <Text size={15} weight="semibold">
          {f.undo.line}
        </Text>
        <Text size={13} weight="medium" style={shared.secondary}>
          {`Undo until ${f.undo.until}`}
        </Text>
        {f.undo.kept && (
          <Text size={13} weight="semibold">
            Waiting to send
          </Text>
        )}
      </View>
      <TextAction
        label="Undo"
        paths={PATHS.sentBack}
        onPress={() => setF(undo(f))}
        accessibilityLabel={`Undo ${f.undo.line}`}
        testID="floor.undo.press"
      />
    </View>
  );
}

const SHAPE_OF: Partial<Record<string, CountKey>> = {
  'To serve': 'toServe',
  'On a tray': 'onTray',
  Dishing: 'onTray',
  Checked: 'onTray',
  'On its way': 'onTray',
  'Waiting on the kitchen': 'kitchen',
  Served: 'served',
};

function Shape({ word }: { word: string }) {
  const count = SHAPE_OF[word];
  if (count != null) return <CountShape kind={count} />;
  if (word === 'Not here yet') return <View style={styles.notHere} {...hidden} />;
  if (word === 'Not fired yet') return <View style={styles.notFired} {...hidden} />;
  return null;
}

function WordLine({ word, said, size }: { word: string; said: string; size: number }) {
  return (
    <View style={shared.wrap}>
      <Shape word={word} />
      <Text size={size} weight="semibold" style={shared.grow}>
        {said}
      </Text>
    </View>
  );
}

function FloorList({
  f,
  setF,
  wide,
  phone,
  start,
  back,
  docked,
}: {
  f: Floor;
  setF: (f: Floor) => void;
  wide: boolean;
  phone: boolean;
  start: ReturnType<typeof floorStateOf>;
  back: string | null;
  docked: boolean;
}) {
  return (
    <>
      <Pressable
        onPress={goBack}
        accessibilityRole="button"
        accessibilityLabel={back ?? 'Back'}
        style={[styles.back, phone && styles.phoneHit]}
        testID="floor.back"
      >
        <Text size={15} weight="semibold" style={shared.accent}>
          {back == null ? 'Back' : `‹ ${back}`}
        </Text>
      </Pressable>
      <View style={styles.header}>
        <Text size={wide ? 28 : 30} weight="bold" accessibilityRole="header">
          Floor
        </Text>
        <Text size={15} weight="medium" style={shared.secondary}>
          {`${EVENT} · ${ROOM_COURSE}`}
        </Text>
        <FloorStrip f={f} />
      </View>
      {f.line !== '' && (
        <View style={styles.moved} testID="floor.moved">
          <Glyph paths={PATHS.person} ink={tokens.colorAccentText} side={18} />
          <Text size={15} weight="semibold" style={shared.grow}>
            {f.line}
          </Text>
        </View>
      )}
      <NotSent f={f} setF={setF} />
      {!wide && !docked && <UndoLine f={f} setF={setF} />}
      {groupsOf(f).map((g) =>
        g.kind === 'none' ? (
          <View key="none" style={styles.none} testID="floor.none">
            <Glyph paths={PATHS.person} ink={tokens.colorInkSecondary} side={18} />
            <Text size={15} weight="medium" style={shared.grow}>
              {g.line}
            </Text>
          </View>
        ) : (
          <View key={g.title} style={styles.group} testID={`floor.group.${g.kind}`}>
            <Text size={17} weight="bold" accessibilityRole="header">
              {g.title}
            </Text>
            {g.places.map((p) => (
              <Row
                key={p.name}
                p={p}
                other={g.kind === 'other'}
                current={wide && f.selected === p.name}
                phone={phone}
                onPress={() => setF(openTable(f, p.name))}
              />
            ))}
          </View>
        ),
      )}
      <DemoOnly title="Demo only: what happens elsewhere in the room">
        <SecondaryButton
          label="Table 4’s tray is served, from another phone"
          onPress={() => setF(servedElsewhere(f))}
          testID="floor.demo.served"
        />
        <SecondaryButton
          label="The floor lead moves Grace to Section D"
          onPress={() => setF(movedTo(f, 'D'))}
          testID="floor.demo.move"
        />
        <SecondaryButton
          label={f.online ? 'Lose the connection' : 'Connect again'}
          onPress={() => setF(f.online ? loseConnection(f) : reconnect(f))}
          testID="floor.demo.online"
        />
        <SecondaryButton
          label="Start again"
          onPress={() => setF(floorSeed(start))}
          testID="floor.demo.reset"
        />
      </DemoOnly>
    </>
  );
}

function Row({
  p,
  other,
  current,
  phone,
  onPress,
}: {
  p: Place;
  other: boolean;
  current: boolean;
  phone: boolean;
  onPress: () => void;
}) {
  const flagged = flaggedOpen(p).length;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={rowSaid(p, other)}
      accessibilityState={{ selected: current }}
      style={({ pressed }) => [
        styles.rowCard,
        phone && styles.rowPhone,
        current && styles.rowCurrent,
        pressed && styles.pressed,
      ]}
      testID={`floor.row.${p.name}`}
    >
      <View style={[shared.grow, styles.rowText]}>
        <View style={shared.wrap}>
          <Text size={17} weight="bold">
            {p.name}
          </Text>
          {other && (
            <Text size={14} weight="medium" style={shared.secondary}>
              {`Section ${p.section}`}
            </Text>
          )}
        </View>
        <WordLine word={wordOf(p)} said={wordSaid(p)} size={15} />
        <View style={styles.meta}>
          <Text size={14} weight="medium" style={shared.secondary}>
            {servedLine(p)}
          </Text>
          <Text size={14} weight="medium" style={shared.secondary}>
            {coversLine(p.covers)}
          </Text>
          {flagged > 0 && <FlagLine flag={flaggedLine(flagged)} />}
        </View>
      </View>
      <Glyph paths={CHEVRON_RIGHT} ink={tokens.colorInkTertiary} side={20} />
    </Pressable>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.part}>
      <Text size={15} weight="bold" style={shared.secondary} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

function TableView({
  f,
  p,
  setF,
  wide,
  phone,
  headingRef,
  openerRef,
  docked,
  scale,
  language,
  requests,
}: {
  f: Floor;
  p: Place;
  setF: (f: Floor) => void;
  wide: boolean;
  phone: boolean;
  headingRef: React.RefObject<ViewInstance | null>;
  openerRef: React.RefObject<ViewInstance | null>;
  docked: boolean;
  scale: number;
  language: TabLanguage;
  requests: number | null;
}) {
  const flagged = flaggedOpen(p);
  return (
    <>
      <View style={styles.header}>
        {!wide && (
          <Pressable
            onPress={() => setF(closeTable(f))}
            accessibilityRole="button"
            style={[styles.floorBack, phone && styles.phoneHit]}
            testID="floor.table.back"
          >
            <Glyph paths={CHEVRON_LEFT} ink={tokens.colorAccentText} side={22} />
            <Text size={16} weight="semibold" style={shared.accent}>
              Floor
            </Text>
          </Pressable>
        )}
        <View ref={headingRef}>
          <Text size={wide ? 28 : 30} weight="bold" accessibilityRole="header">
            {p.name}
          </Text>
        </View>
        <WordLine word={wordOf(p)} said={wordSaid(p)} size={16} />
        <Text size={15} weight="medium" style={shared.secondary}>
          {headerLine(p)}
        </Text>
        <FloorStrip f={f} />
      </View>
      <NotSent f={f} setF={setF} />
      {!docked && <UndoLine f={f} setF={setF} />}
      {flagged.length > 0 && (
        <Part title={flaggedTitleIn(language)}>
          {flagged.map((g) => (
            <Flagged key={g.seat} f={f} p={p} g={g} scale={scale} language={language} />
          ))}
        </Part>
      )}
      {requests != null && (
        <FloorRequestsPart count={requests} scale={scale} language={language} phone={phone} />
      )}
      {p.trays.length > 0 && (
        <Part title="Trays">
          {p.trays.map((t) => (
            <View key={t.waiter} style={styles.tray}>
              <Text size={15} weight="semibold">
                {trayLine(t)}
              </Text>
              {t.paused && <Chip word="Paused" paths={PATHS.pause} tone="paused" />}
            </View>
          ))}
        </Part>
      )}
      <Part title={seatsTitleIn(language)}>
        <View style={styles.seats}>
          {p.seats.map((g) => (
            <Seat
              key={g.seat}
              f={f}
              p={p}
              g={g}
              setF={setF}
              phone={phone}
              openerRef={openerRef}
              scale={scale}
              language={language}
            />
          ))}
        </View>
      </Part>
      <View style={styles.onIt}>
        <Text size={15} weight="semibold">
          {onItLine(f, p)}
        </Text>
      </View>
    </>
  );
}

/** A flagged guest's name, seat, flags, dish and stage each keep every word whole, as a seat's do (sc-136118, sc-142320). */
function Flagged({
  f,
  p,
  g,
  scale,
  language,
}: {
  f: Floor;
  p: Place;
  g: Guest;
  scale: number;
  language: TabLanguage;
}) {
  const [room, setRoom] = useState(0);

  return (
    <View style={styles.flagged} testID={`floor.flagged.${String(g.seat)}`}>
      <View style={styles.flaggedText} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
        <GuestWords
          f={f}
          p={p}
          g={g}
          scale={scale}
          room={room}
          language={language}
          dishSize={14}
          kept={false}
        />
      </View>
    </View>
  );
}

/** A guest's name, seat, flags, dish and stage, every word whole at any size: one rule for a seat's row and a flagged guest's, at their own dish size (sc-136118). */
function GuestWords({
  f,
  p,
  g,
  scale,
  room,
  language,
  dishSize,
  kept,
}: {
  f: Floor;
  p: Place;
  g: Guest;
  scale: number;
  room: number;
  language: TabLanguage;
  dishSize: number;
  kept: boolean;
}) {
  const named = namesShown(f, p) && g.name != null;

  return (
    <>
      <View style={shared.wrap}>
        <WholeText
          words={named && g.name != null ? g.name : seatLabelIn(g.seat, language)}
          size={16}
          scale={scale}
          room={room}
          weight="bold"
        />
        {named && (
          <WholeText
            words={seatLabelIn(g.seat, language)}
            size={14}
            scale={scale}
            room={room}
            weight="medium"
            style={shared.secondary}
          />
        )}
      </View>
      {g.flags.map((fl, i) => (
        <WholeFlag
          key={fl}
          flag={flagIn(fl, language)}
          scale={scale}
          line={room}
          testID={`floor.flag.${String(g.seat)}.${String(i)}`}
        />
      ))}
      {g.dish != null && (
        <WholeText words={g.dish} size={dishSize} scale={scale} room={room} weight="medium" />
      )}
      <SeatWordLine word={seatWord(g)} scale={scale} language={language} kept={kept} />
    </>
  );
}

function Seat({
  f,
  p,
  g,
  setF,
  phone,
  openerRef,
  scale,
  language,
}: {
  f: Floor;
  p: Place;
  g: Guest;
  setF: (f: Floor) => void;
  phone: boolean;
  openerRef: React.RefObject<ViewInstance | null>;
  scale: number;
  language: TabLanguage;
}) {
  const [room, setRoom] = useState(0);
  const can = mayWrite(f, p);
  const buttonsRef = useRef(new Map<string, ViewInstance | null>());
  const press = (key: string, owedAt: number | null) => {
    openerRef.current = buttonsRef.current.get(key) ?? null;
    setF(openSendBack(f, p.name, g.seat, owedAt));
  };
  const h = g.held;
  return (
    <View style={styles.seat} testID={`floor.seat.${g.seat}`}>
      <View style={styles.badge} {...hidden}>
        <Text
          size={seatNumberSize(scale)}
          weight="bold"
          allowFontScaling={false}
          accessible={false}
        >
          {String(g.seat)}
        </Text>
      </View>
      <View
        style={[shared.grow, styles.seatText]}
        onLayout={(e) => setRoom(e.nativeEvent.layout.width)}
      >
        <GuestWords
          f={f}
          p={p}
          g={g}
          scale={scale}
          room={room}
          language={language}
          dishSize={15}
          kept={g.kept}
        />
        {h != null && (
          <View style={styles.held}>
            <Text size={14} weight="medium" style={shared.secondary}>
              {heldLine(h)}
            </Text>
            {!can && h.choice != null && (
              <Text size={14} weight="semibold">
                {h.choice}
              </Text>
            )}
            {can && (
              <View style={styles.choices}>
                {choicesFor(h).map((c) => {
                  const on = h.choice === c;
                  return (
                    <Pressable
                      key={c}
                      onPress={() => setF(choose(f, p.name, g.seat, c))}
                      accessibilityRole="togglebutton"
                      accessibilityState={{ checked: on }}
                      style={[styles.choice, phone && styles.phoneHit, on && styles.choiceOn]}
                      testID={`floor.choice.${g.seat}.${on ? 'on' : 'off'}`}
                    >
                      {on && <Glyph paths={CHECK} ink={tokens.colorAccentText} side={16} />}
                      <Text size={15} weight={on ? 'bold' : 'semibold'}>
                        {c}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {h.kept && <Chip word="Waiting to send" paths={SEND} tone="outline" />}
          </View>
        )}
        {canSendBack(f, p, g) && (
          <View style={styles.start}>
            <SecondaryButton
              label="Send back"
              ref={(v) => {
                buttonsRef.current.set('order', v);
              }}
              onPress={() => press('order', null)}
              testID={`floor.sendBack.${g.seat}`}
            />
          </View>
        )}
        {g.owed.map((o, i) => (
          <View key={`${String(o.id)}.${String(i)}`} style={styles.owed}>
            <WholeText
              words={owedLine(p, o)}
              size={14}
              scale={scale}
              room={Math.max(0, room - OWED_INSET)}
              weight="medium"
            />
            <SeatWordLine word={o.stage} scale={scale} language={language} kept={o.kept} />
            {canSendBackOwed(f, p, o) && (
              <View style={styles.start}>
                <SecondaryButton
                  label="Send back"
                  ref={(v) => {
                    buttonsRef.current.set(String(i), v);
                  }}
                  onPress={() => press(String(i), i)}
                  testID={`floor.sendBack.${g.seat}.${String(i)}`}
                />
              </View>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

/** A seat's stage: its shape, then its word at the text size, each word whole on as many lines as it needs (sc-135108). */
function SeatWordLine({
  word,
  scale,
  language,
  kept,
}: {
  word: string;
  scale: number;
  language: TabLanguage;
  kept: boolean;
}) {
  const [room, setRoom] = useState(0);

  return (
    <View style={shared.wrap}>
      <Shape word={word} />
      <View
        style={kept ? styles.keptWord : shared.grow}
        onLayout={(e) => setRoom(e.nativeEvent.layout.width)}
      >
        <WholeText
          words={seatWordIn(word, language)}
          size={14}
          scale={scale}
          room={room}
          weight="semibold"
        />
      </View>
      {kept && <Chip word="Waiting to send" paths={SEND} tone="outline" />}
    </View>
  );
}

function SendBackSheet({
  f,
  setF,
  phone,
  onSent,
}: {
  f: Floor;
  setF: (f: Floor) => void;
  phone: boolean;
  onSent: () => void;
}) {
  const what = sendBackItems(f);
  const sh = f.sheet;
  if (what == null || sh == null) return null;
  const send = (
    <PrimaryButton
      label="Send back"
      off={sh.reason == null}
      paired={!phone}
      onPress={() => {
        onSent();
        setF(sendBack(f));
      }}
      testID="floor.sendBack.send"
    />
  );
  const cancel = (
    <SecondaryButton
      label="Cancel"
      stacked={phone}
      paired={!phone}
      onPress={() => setF(cancelSendBack(f))}
      testID="floor.sendBack.cancel"
    />
  );
  return (
    <SheetScrollView
      holdsHeading
      style={styles.sheetScroll}
      contentContainerStyle={styles.sheet}
      bounces={false}
      testID="floor.sendBack.sheet"
    >
      <View style={styles.header}>
        <Text size={22} weight="bold" accessibilityRole="header">
          {what.title}
        </Text>
        <Text size={15} weight="medium" style={shared.secondary}>
          {what.who}
        </Text>
      </View>
      <View accessibilityRole="radiogroup" style={styles.reasons}>
        {REASONS.map((r) => {
          const on = sh.reason === r;
          return (
            <Pressable
              key={r}
              onPress={() => setF(pickReason(f, r))}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={styles.reason}
              testID={`floor.reason.${r}`}
            >
              <View style={[styles.radio, on && styles.radioOn]} {...hidden} />
              <View style={[shared.grow, styles.reasonText]}>
                <Text size={16} weight="semibold">
                  {r}
                </Text>
                {alertsLead(r) && (
                  <Text size={14} weight="medium" style={shared.secondary}>
                    {`Also alerts the floor lead, ${LEAD}.`}
                  </Text>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
      <SheetActions>
        {phone ? (
          <>
            {send}
            {cancel}
          </>
        ) : (
          <>
            {cancel}
            {send}
          </>
        )}
      </SheetActions>
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorInset },
  row: { flex: 1, flexDirection: 'row' },
  listPane: {
    width: 400,
    flexGrow: 0,
    borderRightWidth: 1,
    borderRightColor: tokens.colorBorder,
  },
  body: { paddingTop: tokens.spaceSm, gap: tokens.spaceXl, paddingBottom: 40 },
  back: { minHeight: tokens.sizeHit, justifyContent: 'center', alignSelf: 'flex-start' },
  header: { gap: tokens.spaceXs },
  strip: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: tokens.colorAccent },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  indent: { paddingLeft: 28, alignItems: 'flex-start' },
  notSent: {
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
  },
  moved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
    borderWidth: 1,
    borderColor: tokens.colorAccentTintBorder,
  },
  none: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorControlBorder,
  },
  group: { gap: tokens.spaceSm },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    minHeight: 76,
    paddingVertical: 14,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  rowPhone: { minHeight: 84, paddingHorizontal: tokens.spaceLg },
  rowCurrent: {
    backgroundColor: tokens.colorAccentTint,
    borderColor: tokens.colorAccent,
    borderLeftWidth: 4,
  },
  pressed: { opacity: tokens.opacityPressed },
  rowText: { gap: 5 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 2 },
  notHere: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkTertiary,
  },
  notFired: { width: 14, height: 14, borderRadius: 3, backgroundColor: tokens.colorTrack },
  part: { gap: tokens.spaceSm },
  flagged: {
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: tokens.colorBrokenTint,
  },
  flaggedText: {
    gap: 4,
  },
  tray: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  seats: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceMd },
  seat: {
    flexGrow: 1,
    flexBasis: 300,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    padding: 14,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: tokens.colorInset,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seatText: { gap: tokens.spaceXs },
  keptWord: { flexShrink: 1, minWidth: 0 },
  held: { gap: tokens.spaceSm, alignItems: 'flex-start' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    minHeight: tokens.sizeHit,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
    borderWidth: 1.5,
    borderColor: tokens.colorControlBorder,
  },
  choiceOn: { backgroundColor: tokens.colorAccentTint, borderColor: tokens.colorAccent },
  phoneHit: { minHeight: tokens.sizeHitPhonePrimary },
  start: { alignItems: 'flex-start' },
  owed: {
    gap: tokens.spaceXs,
    paddingLeft: tokens.spaceMd,
    borderLeftWidth: 2,
    borderLeftColor: tokens.colorControlBorder,
  },
  onIt: {
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  floorBack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: tokens.sizeHit,
    alignSelf: 'flex-start',
    marginLeft: -tokens.spaceSm,
  },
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
  sheetScroll: { flexShrink: 1 },
  sheet: {
    gap: tokens.spaceLg,
    paddingTop: 27 - SHEET_GRABBER_STRIP,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.spaceLg,
  },
  reasons: { gap: tokens.spaceSm },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    minHeight: 52,
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  reasonText: { gap: 2 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: tokens.colorFieldBorder,
  },
  radioOn: { borderWidth: 6, borderColor: tokens.colorAccent },
});
