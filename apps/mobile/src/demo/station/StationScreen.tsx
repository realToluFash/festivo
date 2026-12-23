import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DestructiveButton, QuietButton, SecondaryButton } from '../../components/Buttons.tsx';
import { readOut } from '../../components/ReadOut.tsx';
import { Sheet, SheetActions } from '../../components/Sheet.tsx';
import { StatusChip } from '../../components/StatusChip.tsx';
import { Text } from '../../components/Text.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { Glyph } from '../queue/QueueParts.tsx';
import { OFFLINE_GLYPH } from '../team/TeamParts.tsx';
import {
  PRINT_WORDS,
  type PassWorld,
  type PrintPlatform,
  type PrintState,
  type DemoStateName,
  autoPrint,
  cancelDialogue,
  changePrinter,
  allowNetwork,
  choosePrinter,
  closePanel,
  closePicker,
  demoStateOf,
  goOnlineOn,
  openPrinting,
  openTickets,
  otherPlatform,
  pendingLeaves,
  pickWhich,
  platformOf,
  openSettings,
  pressSwitch,
  refuseNetwork,
  printChosen,
  printTray,
  reopen,
  seedWorld,
  sent,
  setRoll,
  setUnreachable,
  showsPrint,
  startTrayOn,
} from './printModel.ts';
import {
  PrintControls,
  PrintDialogue,
  PrintFoot,
  PrintingPanel,
  TicketsPanel,
  printNote,
} from './PrintParts.tsx';
import { type StationOpening, openedOn, stationIdOf, wayBackOf } from './wayInRoute.ts';
import {
  CONFIRM_LEAD,
  EMPTY,
  EVENT,
  REFUSED,
  RUN_OUT,
  type StationState,
  type Tray,
  armRunOutRival,
  askRunOut,
  canUndo,
  cancelRunOut,
  choose,
  confirmRunOut,
  dismissNotSent,
  dismissNotice,
  faced,
  flagParts,
  flaggedCount,
  giveTray,
  headingTrays,
  hereLine,
  hereTrays,
  isKept,
  laterStopMarks,
  leadServes,
  leftToDish,
  MARK_THIS_PLATE,
  markAvailable,
  markPreparing,
  markReady,
  movedTo,
  nameOf,
  notSentLine,
  offers,
  openPick,
  pauseTray,
  pick,
  plural,
  runOutQuestion,
  showsHeading,
  stateLine,
  stillNeed,
  stillNeedLine,
  strip,
  takePlateOff,
  takeToTable,
  topOfHere,
  trayCounts,
  trayReading,
  undo,
  undoLine,
  wait,
  waiterMarks,
  walkHere,
} from './stationModel.ts';
import {
  Chip,
  FlagLine,
  FlaggedCount,
  GLYPH,
  Quiet,
  Segments,
  StationList,
  Times,
} from './StationParts.tsx';

/** ?from= for the way in it opened from (sc-95382): its ‹ names Overview or Your night; ?on= for the station it opens on; ?platform= for the Pass's printing (sc-4018). */
export function StationRoute() {
  const params = useLocalSearchParams<{
    state?: string;
    from?: string;
    on?: string;
    platform?: string;
  }>();
  const state = demoStateOf(params.state);
  const back = wayBackOf(params.from);
  const platform = platformOf(params.platform, Platform.OS);

  return (
    <KitchenStation
      key={`${state}:${params.from ?? ''}:${params.on ?? ''}:${platform}`}
      start={state}
      on={stationIdOf(params.on)}
      back={back}
      platform={platform}
    />
  );
}

interface TrayPrint {
  p: PrintState;
  onPrint: (id: string, from: ViewInstance | null) => void;
}

interface Sizes {
  phone: boolean;
  side: number;
  table: number;
  line: number;
  item: number;
}

function KitchenStation({
  start,
  on,
  back,
  platform,
}: {
  start: DemoStateName;
  on: StationOpening | null;
  back: string | null;
  platform: PrintPlatform;
}) {
  const { kind } = useLayout();
  const insets = useSafeAreaInsets();
  const opened = (x: PassWorld): PassWorld => ({ ...x, s: openedOn(x.s, on) });
  const [w, setW] = useState<PassWorld>(() => opened(seedWorld(start, platform)));
  const s = w.s;
  const go = (f: (x: PassWorld) => PassWorld) => setW(autoPrint(f(w)));
  const setS = (n: StationState) => go((x) => ({ ...x, s: n }));
  const ticketsOpener = useRef<ViewInstance | null>(null);
  const printingOpener = useRef<ViewInstance | null>(null);
  const printOpener = useRef<ViewInstance | null>(null);
  const opener = useRef<ViewInstance | null>(null);
  const runOutOpener = useRef<ViewInstance | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const phone = kind === 'phone';
  const z: Sizes = {
    phone,
    side: phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit,
    table: phone ? 28 : 34,
    line: phone ? 17 : 19,
    item: phone ? 20 : 24,
  };

  useEffect(() => (s.say === '' ? undefined : readOut(s.say)), [s.say]);
  useEffect(() => (s.moved === '' ? undefined : readOut(s.moved)), [s.moved]);
  useEffect(() => (s.notice == null ? undefined : readOut(s.notice.line)), [s.notice]);

  if (s.access !== 'pass') return <Refused s={s} insets={insets.top} side={z.side} />;

  const side = z.side;
  const page = (children: React.ReactNode) => (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={[styles.body, phone && styles.bodyPhone]}>
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          style={[styles.back, { minHeight: side }]}
          testID="station.back"
        >
          {back == null ? (
            <Text size={15} weight="semibold" style={styles.accent}>
              Back
            </Text>
          ) : (
            <View style={styles.backTo}>
              <Text
                size={15}
                weight="semibold"
                style={styles.accent}
                importantForAccessibility="no"
              >
                ‹
              </Text>
              <Text size={15} weight="semibold" style={styles.accent}>
                {back}
              </Text>
            </View>
          )}
        </Pressable>
        {children}
        <Switches
          s={s}
          w={w}
          setS={setS}
          go={go}
          reset={() => setW(opened(seedWorld(start, platform)))}
        />
      </ScrollView>
    </View>
  );

  if (s.station == null) {
    return page(
      <View style={styles.landing} testID="station.landing">
        <Text size={z.table} weight="bold" accessibilityRole="header">
          Pick a kitchen station
        </Text>
        <Text size={16} style={styles.secondary}>
          {`${s.you} · you’re on no kitchen station tonight. Open one to see the trays that need it.`}
        </Text>
        <Strip s={s} />
        <StationList
          current={null}
          you={s.you}
          roster={s.roster}
          side={z.side}
          onPick={(id) => setS(pick(s, id))}
        />
      </View>,
    );
  }

  const trayPrint: TrayPrint | null = showsPrint(s)
    ? {
        p: w.print,
        onPrint: (id, from) => {
          printOpener.current = from;
          go((x) => printTray(x, id));
        },
      }
    : null;
  const tray = <Facing s={s} z={z} print={trayPrint} />;
  const left = (
    <Left
      s={s}
      setS={setS}
      z={z}
      strip={kind === 'tabletPortrait'}
      asked={asked}
      opener={runOutOpener}
      onAsk={(item) => {
        setAsked(item);
        setS(askRunOut(s, item));
      }}
    />
  );
  const heading = showsHeading(s.station) ? <Heading s={s} z={z} /> : null;

  return (
    <>
      {page(
        <>
          <Header s={s} z={z} opener={opener} onOpen={() => setS(openPick(s, true))}>
            {showsPrint(s) && (
              <PrintControls
                w={w}
                side={z.side}
                ticketsRef={ticketsOpener}
                printingRef={printingOpener}
                onTickets={() => go(openTickets)}
                onPrinting={() => go(openPrinting)}
              />
            )}
          </Header>
          {s.moved !== '' && (
            <View style={styles.moved} testID="station.moved">
              <Glyph paths={GLYPH.info} ink={tokens.colorAccentText} side={18} circle />
              <Text size={16} weight="semibold">
                {s.moved}
              </Text>
            </View>
          )}
          {s.notSent.length > 0 && (
            <View style={styles.notSent} accessibilityRole="alert" testID="station.notSent">
              <Text size={16} weight="bold">
                Not sent · the floor changed while you were offline
              </Text>
              {s.notSent.map((r) => (
                <Text key={r.item} size={16}>
                  {notSentLine(s, r)}
                </Text>
              ))}
              <Quiet
                label="Got it"
                side={z.side}
                onPress={() => setS(dismissNotSent(s))}
                testID="station.notSent.ok"
              />
            </View>
          )}
          {kind === 'tabletLandscape' ? (
            <View style={styles.columns}>
              <View style={styles.main}>{tray}</View>
              <View style={styles.aside}>
                {left}
                {heading}
              </View>
            </View>
          ) : kind === 'tabletPortrait' ? (
            <View style={styles.stack}>
              {left}
              {tray}
              {heading}
            </View>
          ) : (
            <View style={styles.stack}>
              {tray}
              {left}
              {heading}
            </View>
          )}
        </>,
      )}
      <Sheet
        open={s.picking}
        onClose={() => setS(openPick(s, false))}
        scrimLabel="Close Kitchen stations"
        opener={opener}
        docked
        testID="station.sheet"
      >
        <View style={styles.sheet}>
          <Text size={22} weight="bold" accessibilityRole="header">
            Kitchen stations
          </Text>
          <Text size={15} style={styles.secondary}>
            {`${EVENT} · in the walking order`}
          </Text>
          <StationList
            current={s.station}
            you={s.you}
            roster={s.roster}
            side={z.side}
            onPick={(id) => setS(pick(s, id))}
          />
          <Quiet
            label="Close"
            side={z.side}
            onPress={() => setS(openPick(s, false))}
            testID="station.sheet.close"
          />
        </View>
      </Sheet>
      <Sheet
        open={s.confirming != null}
        onClose={() => setS(cancelRunOut(s))}
        scrimLabel="Cancel"
        opener={runOutOpener}
        testID="station.runOut.sheet"
      >
        {s.confirming != null && (
          <RunOutConfirm
            item={s.confirming}
            n={stillNeed(s, s.confirming)}
            phone={phone}
            onCancel={() => setS(cancelRunOut(s))}
            onGo={() => setS(confirmRunOut(s))}
          />
        )}
      </Sheet>
      <Sheet
        open={w.print.panel === 'tickets'}
        onClose={() => go(closePanel)}
        scrimLabel={PRINT_WORDS.cancel}
        opener={ticketsOpener}
        docked
        testID="station.tickets.sheet"
      >
        <TicketsPanel
          w={w}
          phone={phone}
          onWhich={(which) => go((x) => pickWhich(x, which))}
          onPrint={() => {
            printOpener.current = ticketsOpener.current;
            go(printChosen);
          }}
          onCancel={() => go(closePanel)}
        />
      </Sheet>
      <Sheet
        open={w.print.panel === 'printing'}
        onClose={() =>
          go(
            w.print.networkPrompt
              ? refuseNetwork
              : w.print.picker == null
                ? closePanel
                : closePicker,
          )
        }
        scrimLabel={PRINT_WORDS.close}
        opener={printingOpener}
        docked
        testID="station.printing.sheet"
      >
        <PrintingPanel
          w={w}
          phone={phone}
          side={z.side}
          onRoll={(roll) => go((x) => setRoll(x, roll))}
          onSwitch={() => go(pressSwitch)}
          onChange={() => go(changePrinter)}
          onPick={(name) => go((x) => choosePrinter(x, name))}
          onPickerCancel={() => go(closePicker)}
          onAllow={() => go(allowNetwork)}
          onDontAllow={() => go(refuseNetwork)}
          onSettings={() => go(openSettings)}
          onClose={() => go(closePanel)}
        />
      </Sheet>
      <Sheet
        open={w.print.dialogue != null}
        onClose={() => go(cancelDialogue)}
        opener={printOpener}
        testID="station.dialogue.sheet"
      >
        {w.print.dialogue != null && (
          <PrintDialogue
            w={w}
            phone={phone}
            onPrint={() => go(sent)}
            onCancel={() => go(cancelDialogue)}
          />
        )}
      </Sheet>
    </>
  );
}

/** Run out asks first; in a row Cancel comes first, and stacked on the phone Run out is on top. */
function RunOutConfirm({
  item,
  n,
  phone,
  onCancel,
  onGo,
}: {
  item: string;
  n: number;
  phone: boolean;
  onCancel: () => void;
  onGo: () => void;
}) {
  const go = (
    <DestructiveButton label="Run out" onPress={onGo} stacked={phone} testID="station.runOut.go" />
  );
  const keep = <QuietButton label="Cancel" onPress={onCancel} testID="station.runOut.cancel" />;
  return (
    <View style={styles.confirm}>
      <Text size={tokens.typeTitleSection.size} weight="bold" accessibilityRole="header">
        {runOutQuestion(item)}
      </Text>
      <Text size={tokens.typeBodyPhone.size}>{stillNeedLine(n)}</Text>
      <Text size={tokens.typeBodyPhone.size} style={styles.secondary}>
        {CONFIRM_LEAD}
      </Text>
      <SheetActions>
        {phone ? go : keep}
        {phone ? keep : go}
      </SheetActions>
    </View>
  );
}

function Strip({ s }: { s: StationState }) {
  return (
    <View style={styles.strip} accessibilityRole="text" testID="station.strip">
      {s.online ? (
        <View style={styles.dot} />
      ) : (
        <Glyph paths={OFFLINE_GLYPH} ink={tokens.colorInkSecondary} side={15} />
      )}
      <Text size={14} weight="medium" style={styles.secondary}>
        {strip(s)}
      </Text>
    </View>
  );
}

function Header({
  s,
  z,
  opener,
  onOpen,
  children,
}: {
  s: StationState;
  z: Sizes;
  opener: React.RefObject<ViewInstance | null>;
  onOpen: () => void;
  children?: React.ReactNode;
}) {
  const name = nameOf(s.station ?? 'pass');
  return (
    <View style={styles.header}>
      <Pressable
        ref={opener}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`Kitchen station · ${name}. Pick another station`}
        style={[styles.title, { minHeight: z.side }]}
        testID="station.title"
      >
        <Text
          size={z.phone ? 26 : 30}
          weight="bold"
          accessibilityRole="header"
          style={styles.titleWords}
        >
          {`Kitchen station · ${name}`}
        </Text>
        <Glyph paths={GLYPH.chevron} ink={tokens.colorInk} side={22} />
      </Pressable>
      <Text size={15} weight="medium" style={styles.secondary}>
        {`${s.you} · ${s.fired ?? 'No course fired'} · ${EVENT}`}
      </Text>
      <Strip s={s} />
      {children}
    </View>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text size={19} weight="bold" accessibilityRole="header" style={styles.grow}>
          {title}
        </Text>
        {count != null && count !== '' && (
          <View style={styles.count}>
            <Text size={13} weight="semibold" style={styles.secondary}>
              {count}
            </Text>
          </View>
        )}
      </View>
      {children}
    </View>
  );
}

function Empty({ words }: { words: string }) {
  return (
    <View style={styles.empty}>
      <Text size={17} style={styles.secondary}>
        {words}
      </Text>
    </View>
  );
}

function Facing({ s, z, print }: { s: StationState; z: Sizes; print: TrayPrint | null }) {
  const trays = hereTrays(s);
  const top = topOfHere(s);
  return (
    <Section title="As you face it" count={trays.length > 1 ? `${trays.length} trays here` : ''}>
      {s.fired == null ? (
        <Empty words={EMPTY.noCourse} />
      ) : trays.length === 0 ? (
        <Empty words={EMPTY.noTray} />
      ) : (
        trays.map((t) => (
          <TrayHere
            key={t.id}
            s={s}
            tray={t}
            z={z}
            first={top?.id === t.id}
            arrivedFirst={top?.id === t.id && top.arrivedFirst}
            print={print}
          />
        ))
      )}
    </Section>
  );
}

function TrayHere({
  s,
  tray,
  z,
  first,
  arrivedFirst,
  print,
}: {
  s: StationState;
  tray: Tray;
  z: Sizes;
  first: boolean;
  arrivedFirst: boolean;
  print: TrayPrint | null;
}) {
  const rows = faced(s, tray);
  const flagged = flaggedCount(tray);
  const note = print == null ? '' : printNote(print.p, tray.id);
  return (
    <View style={[styles.tray, first && styles.trayFirst]}>
      <View
        style={styles.reading}
        accessible
        accessibilityLabel={`${arrivedFirst ? 'Arrived first. ' : ''}${trayReading(s, tray)}${note}`}
        testID={`station.here.${tray.id}`}
      >
        <View style={styles.trayHead}>
          <View style={styles.grow}>
            <Text size={z.table} weight="bold">
              {tray.label}
            </Text>
            <Text size={z.line} weight="medium" style={styles.secondary}>
              {hereLine(tray, s.station ?? 'pass')}
            </Text>
          </View>
          {tray.paused && <PausedChip />}
          {flagged > 0 && <FlaggedCount n={flagged} />}
        </View>
        {rows.map((r, i) => (
          <View key={r.seat} style={[styles.plate, i > 0 && styles.sep]}>
            <View style={styles.pos}>
              <Text size={15} weight="bold">
                {String(r.pos)}
              </Text>
            </View>
            <View style={styles.grow}>
              <Text size={z.line} weight="semibold">
                {[r.seat, r.variant].filter((x) => x !== '').join(' · ')}
              </Text>
              {r.items.length === 0 ? (
                <Text size={z.line} style={styles.secondary}>
                  Nothing from here
                </Text>
              ) : (
                r.items.map((it) => {
                  const prep = r.preparing.includes(it);
                  const mark = r.marked[it];
                  return (
                    <View key={it} style={styles.itemLine}>
                      <Text size={z.item} weight="bold" style={styles.grow}>
                        {r.course === '' ? it : `${r.course} · ${it}`}
                      </Text>
                      {mark === 'on' && <Chip status="on" big={!z.phone} />}
                      {mark === 'off' && <Chip status="off" big={!z.phone} />}
                      {prep && mark == null && <Chip status="preparing" big={!z.phone} />}
                      {r.runOut.includes(it) && mark == null && (
                        <Chip status="runOut" big={!z.phone} />
                      )}
                    </View>
                  );
                })
              )}
              {flagParts(r, s.station).map((part) =>
                part === 'flags' ? (
                  <FlagLine key={part} flags={r.flags} size={z.line} />
                ) : (
                  <View
                    key={part}
                    style={styles.markLine}
                    testID={`station.mark.${tray.id}.${r.seat}`}
                  >
                    <Text size={z.line} weight="bold" style={styles.grow}>
                      {MARK_THIS_PLATE}
                    </Text>
                  </View>
                ),
              )}
            </View>
          </View>
        ))}
      </View>
      {print != null && (
        <PrintFoot
          p={print.p}
          tray={tray}
          side={z.side}
          line={z.line}
          onPrint={(from) => print.onPrint(tray.id, from)}
        />
      )}
    </View>
  );
}

function Left({
  s,
  setS,
  z,
  strip: compact,
  asked,
  opener,
  onAsk,
}: {
  s: StationState;
  setS: (s: StationState) => void;
  z: Sizes;
  strip: boolean;
  asked: string | null;
  opener: React.RefObject<ViewInstance | null>;
  onAsk: (item: string) => void;
}) {
  const lines = leftToDish(s);
  const st = s.station ?? 'pass';
  return (
    <Section title="Left to dish">
      {s.fired == null ? (
        <Empty words={EMPTY.noCourse} />
      ) : lines.length === 0 ? (
        <Empty words={EMPTY.noItem(st)} />
      ) : (
        <View style={styles.leftList}>
          {(compact ? pairs(lines) : lines.map((l) => [l])).map((row) => (
            <View key={row[0]?.item} style={compact ? styles.leftStrip : undefined}>
              {row.map((l) => {
                const state = s.items[l.item];
                const prep = state?.kind === 'preparing';
                const out = state?.kind === 'runOut';
                const offer = offers(s, l.item);
                const ref = l.item === asked ? opener : undefined;
                const sl = stateLine(s, l.item);
                const chooserOpen = s.choosing === l.item || prep;
                const words = [sl.word === 'Ready' ? '' : sl.line, sl.waiting].filter(
                  (x) => x !== '',
                );
                const u = s.undo[l.item];
                return (
                  <View
                    key={l.item}
                    style={[styles.itemCard, compact && styles.itemCardStrip]}
                    testID={`station.left.${l.item}`}
                  >
                    <View style={styles.itemHead}>
                      <View style={styles.grow}>
                        <Text size={z.line + 1} weight="bold">
                          {l.label}
                        </Text>
                        {(!out || sl.waiting !== '') && (
                          <Text size={z.line} weight="semibold" style={styles.tabular}>
                            {out ? sl.waiting : `${l.n} to dish`}
                          </Text>
                        )}
                      </View>
                      <Chip
                        status={
                          out
                            ? 'runOut'
                            : sl.word === 'Ready'
                              ? 'ready'
                              : sl.word === 'Held up'
                                ? 'heldUp'
                                : 'preparing'
                        }
                        words={out ? sl.line : undefined}
                        big
                      />
                    </View>
                    {!out && words.length > 0 && (
                      <Text
                        size={z.line - 2 < 15 ? 15 : z.line - 2}
                        weight="semibold"
                        style={sl.word === 'Held up' ? styles.broken : styles.attention}
                      >
                        {words.join(' · ')}
                      </Text>
                    )}
                    {isKept(s, l.item) && <Chip status="kept" />}
                    {out ? (
                      <SecondaryButton
                        label="Mark available again"
                        onPress={() => setS(markAvailable(s, l.item))}
                        stacked
                        accessibilityLabel={`${l.item}, Mark available again`}
                        ref={ref}
                        testID={`station.available.${l.item}`}
                      />
                    ) : (
                      <View style={styles.lineActions}>
                        <View style={styles.segments}>
                          <Segments
                            item={l.item}
                            id={l.item}
                            preparing={prep || s.choosing === l.item}
                            side={z.side}
                            onReady={() => setS(prep ? markReady(s, l.item) : choose(s, null))}
                            onPreparing={() => setS(choose(s, l.item))}
                          />
                        </View>
                        {offer.runOut && (
                          <DestructiveButton
                            label="Run out…"
                            onPress={() => onAsk(l.item)}
                            stacked={false}
                            accessibilityLabel={`${l.item}, Run out…`}
                            ref={ref}
                            testID={`station.runOut.${l.item}`}
                          />
                        )}
                      </View>
                    )}
                    {!out && chooserOpen && (
                      <Times
                        item={l.item}
                        chosen={prep ? state.eta : undefined}
                        side={z.side}
                        onPick={(eta) => setS(markPreparing(s, l.item, eta))}
                      />
                    )}
                    {!out && u != null && canUndo(s, l.item) && (
                      <View style={styles.undo}>
                        <Text size={14} style={[styles.secondary, styles.grow]}>
                          {undoLine(sl.word === 'Ready' ? 'Ready' : 'Preparing', u.at)}
                        </Text>
                        <Quiet
                          label="Undo"
                          side={z.side}
                          onPress={() => setS(undo(s, l.item))}
                          testID={`station.undo.${l.item}`}
                        />
                      </View>
                    )}
                    {s.notice?.item === l.item && (
                      <View
                        style={styles.notice}
                        accessibilityRole="alert"
                        testID={`station.notice.${l.item}`}
                      >
                        <View style={styles.noticeWords}>
                          <Glyph paths={GLYPH.info} ink={tokens.colorInk} side={18} circle />
                          <Text size={16} style={styles.grow}>
                            {s.notice.line}
                          </Text>
                        </View>
                        <Quiet
                          label="Got it"
                          side={z.side}
                          onPress={() => setS(dismissNotice(s))}
                          testID={`station.notice.ok.${l.item}`}
                        />
                      </View>
                    )}
                  </View>
                );
              })}
              {compact && row.length === 1 && <View style={styles.itemCardStrip} />}
            </View>
          ))}
        </View>
      )}
    </Section>
  );
}

function pairs<T>(xs: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += 2) out.push(xs.slice(i, i + 2));
  return out;
}

function Heading({ s, z }: { s: StationState; z: Sizes }) {
  const trays = headingTrays(s);
  const st = s.station ?? 'pass';
  return (
    <Section
      title="Heading here"
      count={trays.length > 0 ? plural(trays.length, 'tray', 'trays') : ''}
    >
      {s.fired == null ? (
        <Empty words={EMPTY.noCourse} />
      ) : trays.length === 0 ? (
        <Empty words={EMPTY.noHeading} />
      ) : (
        <View style={styles.card}>
          {trays.map((t, i) => {
            const counts = trayCounts(t, st);
            const flagged = flaggedCount(t);
            return (
              <View
                key={t.id}
                style={[styles.headRow, i > 0 && styles.sep]}
                accessible
                accessibilityLabel={`${t.label}, ${t.waiter}${t.paused ? ', paused' : ''}, ${counts.map((c) => `${c.item} ${c.n}`).join(', ')}${flagged > 0 ? `, ${flagged} flagged` : ''}`}
                testID={`station.heading.${t.id}`}
              >
                <View style={styles.headTop}>
                  <Text size={z.line + 3} weight="bold" style={styles.grow}>
                    {`${t.label} · ${t.waiter}`}
                  </Text>
                  {t.paused && <PausedChip />}
                </View>
                <View style={styles.counts}>
                  {counts.map((c) => (
                    <Text key={c.item} size={z.line} weight="semibold">
                      {`${c.item} · ${c.n}`}
                    </Text>
                  ))}
                  {flagged > 0 && <FlaggedCount n={flagged} />}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </Section>
  );
}

function Refused({ s, insets, side }: { s: StationState; insets: number; side: number }) {
  const r = s.access === 'floor' ? REFUSED.floor : REFUSED.none;
  return (
    <View style={[styles.page, { paddingTop: insets }]}>
      <View style={styles.body}>
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          style={[styles.back, { minHeight: side }]}
          testID="station.back"
        >
          <Text size={15} weight="semibold" style={styles.accent}>
            Back
          </Text>
        </Pressable>
        <View style={styles.refused} testID={`station.refused.${s.access}`}>
          <Text size={22} weight="bold" accessibilityRole="header">
            {r.title}
          </Text>
          <Text size={16} style={styles.secondary}>
            {r.line}
          </Text>
          <Quiet
            label="Back to the event"
            side={side}
            onPress={goBack}
            testID="station.refused.back"
          />
        </View>
        <DemoOnly title="Demo only">
          <Text size={14} style={styles.secondary}>
            {s.access === 'floor'
              ? 'sc-4002’s 403 for Can work the floor: no station is drawn.'
              : 'Without service.work the API refuses with a 403 and nothing here is drawn.'}
          </Text>
        </DemoOnly>
      </View>
    </View>
  );
}

function Switches({
  s,
  w,
  setS,
  go,
  reset,
}: {
  s: StationState;
  w: PassWorld;
  setS: (s: StationState) => void;
  go: (f: (x: PassWorld) => PassWorld) => void;
  reset: () => void;
}) {
  const t9 = s.trays.find((t) => t.label === 'Table 9');
  const t12 = s.trays.find((t) => t.label === 'Table 12');
  return (
    <DemoOnly title="Demo only: the board’s switches">
      <SecondaryButton label="Start again" onPress={reset} testID="station.demo.reset" />
      <SecondaryButton
        label="The waiter marks the next plate On"
        onPress={() => setS(waiterMarks(s, 'on'))}
        testID="station.demo.on"
      />
      <SecondaryButton
        label="The waiter marks the next plate Not on"
        onPress={() => setS(waiterMarks(s, 'off'))}
        testID="station.demo.off"
      />
      {s.station === 'pass' ? (
        <>
          <SecondaryButton
            label="A waiter starts the next tray"
            onPress={() => go(startTrayOn)}
            testID="station.demo.start"
          />
          {hereTrays(s).map((t) => (
            <View key={t.id} style={styles.switchPair}>
              <SecondaryButton
                label={`A later stop marks a plate on ${t.label}`}
                onPress={() => setS(laterStopMarks(s, t.id))}
                testID={`station.demo.later.${t.id}`}
              />
              <SecondaryButton
                label={`The waiter takes a plate off ${t.label}`}
                onPress={() => setS(takePlateOff(s, t.id))}
                testID={`station.demo.takeOff.${t.id}`}
              />
            </View>
          ))}
          {w.pending
            .filter((t) => !t.taken)
            .map((t) => (
              <SecondaryButton
                key={t.id}
                label={`${t.label} goes to its table before the refetch`}
                onPress={() => go((x) => pendingLeaves(x, t.id))}
                testID={`station.demo.pendingLeaves.${t.id}`}
              />
            ))}
          <SecondaryButton
            label={w.print.unreachable ? 'The printer is back' : 'The printer can’t be reached'}
            onPress={() => go((x) => setUnreachable(x, !x.print.unreachable))}
            testID="station.demo.unreachable"
          />
          <SecondaryButton
            label="Close and reopen the app"
            onPress={() => go(reopen)}
            testID="station.demo.reopen"
          />
          <SecondaryButton
            label={w.print.platform === 'ios' ? 'Android, for comparison' : 'Back to iOS'}
            onPress={() => go(otherPlatform)}
            testID="station.demo.platform"
          />
        </>
      ) : (
        <SecondaryButton
          label="The next tray walks here"
          onPress={() => setS(walkHere(s))}
          testID="station.demo.walk"
        />
      )}
      <SecondaryButton
        label="The top tray goes to its table"
        onPress={() => setS(takeToTable(s))}
        testID="station.demo.take"
      />
      <SecondaryButton
        label="Let a minute pass"
        onPress={() => setS(wait(s, 1))}
        testID="station.demo.wait"
      />
      <SecondaryButton
        label={s.online ? 'Lose the connection' : 'Come back online'}
        onPress={() => go((x) => goOnlineOn(x, !x.s.online))}
        testID="station.demo.online"
      />
      <SecondaryButton
        label={
          s.rival == null
            ? 'Kemi Adebayo marks Plantain first'
            : 'Kemi Adebayo marks Plantain first · on'
        }
        onPress={() =>
          setS({
            ...s,
            rival:
              s.rival == null
                ? {
                    item: 'Plantain',
                    by: 'Kemi Adebayo',
                    to: { kind: 'preparing', since: s.now, eta: 15, etaFrom: s.now },
                  }
                : null,
          })
        }
        testID="station.demo.rival"
      />
      {t9 != null && (
        <SecondaryButton
          label={
            t9.waiter === 'Chidi Okafor'
              ? 'The lead gives Table 9 to Funmi Bakare'
              : 'Table 9 is Funmi Bakare’s'
          }
          onPress={() => setS(giveTray(s, 'Table 9', 'Funmi Bakare'))}
          testID="station.demo.give"
        />
      )}
      {t12 != null && (
        <SecondaryButton
          label={t12.paused ? 'Yinka carries on with Table 12' : 'Yinka pauses Table 12'}
          onPress={() => setS(pauseTray(s, 'Table 12', !t12.paused))}
          testID="station.demo.pause"
        />
      )}
      <SecondaryButton
        label="Team moves you to the Grill"
        onPress={() => setS(movedTo(s, 'grill'))}
        testID="station.demo.moved"
      />
      {s.station === 'grill' && (
        <>
          <SecondaryButton
            label="The floor lead serves Grilled fish to 3 guests"
            onPress={() => setS(leadServes(s, RUN_OUT.item, RUN_OUT.substitute, RUN_OUT.served))}
            testID="station.demo.serve"
          />
          <SecondaryButton
            label={
              s.runOutRival == null
                ? 'Another disher marks it first'
                : 'Another disher marks it first · on'
            }
            onPress={() => setS(armRunOutRival(s, RUN_OUT.item))}
            testID="station.demo.runOutRival"
          />
        </>
      )}
    </DemoOnly>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorPage },
  body: { padding: tokens.space3xl, gap: tokens.spaceXl, paddingBottom: 96 },
  bodyPhone: { padding: tokens.spaceXl, paddingBottom: 96 },
  back: { minHeight: tokens.sizeHit, justifyContent: 'center', alignSelf: 'flex-start' },
  accent: { color: tokens.colorAccentText },
  backTo: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttentionText },
  broken: { color: tokens.colorBrokenText },
  tabular: { fontVariant: ['tabular-nums'] },
  grow: { flex: 1, minWidth: 0 },
  header: { gap: tokens.spaceXs },
  title: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    alignSelf: 'flex-start',
  },
  titleWords: { flexShrink: 1 },
  strip: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, minHeight: 24 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: tokens.colorAccent },
  landing: { gap: tokens.spaceMd },
  moved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
  },
  notSent: {
    gap: tokens.spaceXs,
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorAttentionTint,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
  },
  columns: { flexDirection: 'row', gap: tokens.space3xl, alignItems: 'flex-start' },
  main: { flex: 1, minWidth: 0 },
  aside: { width: 400, gap: tokens.space3xl },
  stack: { gap: tokens.space3xl },
  section: { gap: tokens.spaceSm },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    minHeight: tokens.sizeHit,
  },
  count: {
    minHeight: 26,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorNeutralFill,
  },
  empty: {
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
  },
  card: {
    paddingHorizontal: tokens.spaceXl,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  tray: {
    padding: tokens.spaceXl,
    gap: tokens.spaceXs,
    marginBottom: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  trayFirst: { borderWidth: 2, borderColor: tokens.colorAccent },
  reading: { gap: tokens.spaceXs },
  trayHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingBottom: tokens.spaceSm,
  },
  plate: { flexDirection: 'row', gap: tokens.spaceLg, paddingVertical: tokens.spaceLg },
  sep: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  pos: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorNeutralFill,
  },
  markLine: { flexDirection: 'row', marginTop: tokens.spaceXxs },
  itemLine: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, minHeight: 36 },
  leftList: { gap: tokens.spaceLg },
  leftStrip: { flexDirection: 'row', gap: tokens.spaceLg, alignItems: 'flex-start' },
  itemCard: {
    padding: tokens.spaceXl,
    gap: tokens.spaceSm,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  itemCardStrip: { flex: 1, minWidth: 0 },
  itemHead: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  undo: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  lineActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  segments: { flexGrow: 1, flexBasis: 200, minWidth: 0 },
  notice: {
    gap: tokens.spaceXs,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAttentionTint,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
  },
  noticeWords: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  confirm: { flexShrink: 1, gap: tokens.spaceLg, padding: tokens.space3xl },
  headRow: { paddingVertical: tokens.spaceLg, gap: tokens.spaceXs },
  headTop: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  counts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceLg },
  switchPair: { gap: tokens.spaceSm },
  sheet: { flexShrink: 1, gap: tokens.spaceMd, padding: tokens.space3xl },
  refused: {
    padding: tokens.space3xl,
    gap: tokens.spaceSm,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
});

function PausedChip() {
  const { t } = useTranslation();
  return <StatusChip look={{ tone: 'paused', shape: 'bars' }} word={t('station.paused')} />;
}
