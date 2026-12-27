import { formattingLocale } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { type Href, router } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { Glyph } from '../../components/Glyph.tsx';
import { ScanUnavailable } from '../../components/ScannerView.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { useTranslation } from 'react-i18next';

import { Pill } from '../../components/SettingsParts.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { RowList, TextAction } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { Glass } from '../../components/TodayCover.tsx';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { DoorQr } from '../doorCode/DoorQr.tsx';
import { shownEvent } from '../events/EventsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import { useCoverStatusBar } from '../Welcome.tsx';
import { ArrivedButton } from './CheckIn.tsx';
import { clockOf, countAfter } from './GuestsModel.ts';
import { GuestsCard } from './GuestsParts.tsx';
import { ARRIVALS, READER, WEDDING } from './GuestsSample.ts';
import { W, say } from './GuestsWords.ts';
import { DoorGlyph, MarkSlot } from '../../components/ReplyMark.tsx';
import { type Seating, seatLineOf } from './DoorSeats.ts';
import {
  CAMERA_TOP,
  FINDER_GAP,
  HINT,
  UPRIGHT_FINDER,
  UPRIGHT_HEAD_TOP,
  phoneWarningMost,
  stackedFinder,
  uprightHeadMost,
} from '../../kit/scanLayout.ts';
import type { ErasedList } from './DoorErased.ts';
import { useRefusedArrivals } from './DoorRefusals.ts';
import { ShownRefusedArrivals } from './RefusedArrivals.tsx';
import {
  PHONE_FINDER,
  PHONE_FINDER_LEAST,
  NOW_AT,
  OFFLINE_SINCE,
  type ScanResult,
  type ScanState,
  type Scanned,
  erasedIn,
  isClosed,
  isOffline,
  isRefused,
  lineOf,
  nextRead,
  readOf,
  refusedSaid,
  resultOf,
  scannedOf,
  searchHref,
  phoneStackedFinder,
  tell,
  type DoorFrom,
  doorHref,
  type Told,
  wayOnOf,
} from './ScanModel.ts';

const SIDE_PANEL = 420;
const UP_PANEL = 540;
/** The held code the stand-in camera shows: a code holds nothing a camera could read out, so the drawn one is a pattern. */
const HELD = 'K7Q2-M9XR';

function leave(from: DoorFrom, erased: ErasedList | null): void {
  if (router.canGoBack()) router.back();
  else router.replace(doorHref(from, erased) as Href);
}

/** Search by name: back on Check-in, in its search, as sc-1301's not-on-list answer says; each tap a new ask. */
function toSearch(from: DoorFrom, erased: ErasedList | null): void {
  router.dismissTo(searchHref(Date.now(), from, erased) as Href);
}

function saidOf(result: ScanResult, locale: string, seating: Seating, offline: boolean): string {
  if (result.kind === 'notOnList') return W.notOnList;
  if (result.kind === 'noList') return `${W.noListTitle}. ${W.noListBody}`;
  if (result.kind === 'cameraOff') return `${W.cameraOffTitle}. ${W.cameraOffBody}`;
  if (result.kind === 'accessEnded') return refusedSaid(result.unsynced);
  const [host, ...rest] = result.people;
  if (host == null) return '';
  const said = (p: Scanned, line: string) =>
    [p.name, seatLineOf(p.key, seating, offline), line].filter((one) => one != null).join(', ');
  return [
    said(host, lineOf(host, locale, result.twice)),
    ...rest.map((p) => said(p, lineOf(p, locale, false))),
  ]
    .concat(result.twice ? [W.nothingNew] : [])
    .join('. ');
}

/** The not-on-list mark: a slash in a ring, drawn here (the product's icon set has none). */
function NotListedMark() {
  return (
    <View
      style={styles.disc}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
        <Circle cx={12} cy={12} r={9} stroke={tokens.colorInk} strokeWidth={2.3} />
        <Path
          d="m5.8 18.2 12.4-12.4"
          stroke={tokens.colorInk}
          strokeWidth={2.3}
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

/** The amber warning triangle the no-list state leads with (sc-1301, 21 Oct). */
function WarningMark() {
  return (
    <View
      style={[styles.bigDisc, styles.amberDisc]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 3.5 2.8 19.5h18.4zM12 10v4.5M12 17.2v.01"
          stroke={tokens.colorAttentionText}
          strokeWidth={2.2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

/** The result: the door's own row, larger; companions under it with their own Arrived; then Scan the next code. */
function Result({
  result,
  locale,
  seating,
  offline,
  big,
  onArrive,
  onUndo,
  onNext,
  onSearch,
}: {
  result: ScanResult;
  locale: string;
  seating: Seating;
  offline: boolean;
  big: boolean;
  onArrive: (key: string) => void;
  onUndo: (key: string) => void;
  onNext: () => void;
  onSearch: () => void;
}) {
  const grown = useAccessibilitySizes();
  const buttonHeight = big ? tokens.sizeHitPhoneHero : 48;
  const next = (
    <Pill
      label={W.scanNext}
      kind="secondary"
      height={buttonHeight}
      grows={grown}
      onPress={onNext}
      testID="scan.next"
    />
  );

  if (result.kind === 'notOnList')
    return (
      <View style={styles.result} testID="scan.result.notOnList">
        <View style={styles.answer}>
          <NotListedMark />
          <Text
            size={17}
            weight="semibold"
            accessibilityRole="header"
            style={[styles.grow, styles.answerWords]}
          >
            {W.notOnList}
          </Text>
        </View>
        <Pill
          label={W.searchByName}
          glyph="search"
          height={buttonHeight}
          grows={grown}
          onPress={onSearch}
          testID="scan.searchByName"
        />
        {next}
      </View>
    );
  if (result.kind === 'accessEnded') {
    const on = wayOnOf(result.way);
    return (
      <ScanUnavailable
        big={big}
        label={on.label}
        unsynced={result.unsynced}
        onBack={() => router.replace(on.href as Href)}
      />
    );
  }
  if (result.kind === 'noList' || result.kind === 'cameraOff') {
    const cameraOff = result.kind === 'cameraOff';
    return (
      <View style={styles.result} testID={`scan.result.${result.kind}`}>
        {cameraOff ? (
          <View
            style={styles.bigDisc}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Glyph name="camera" size={22} ink={tokens.colorInk} weight={2.2} />
          </View>
        ) : (
          <WarningMark />
        )}
        <Text size={20} weight="bold" accessibilityRole="header" style={styles.head}>
          {cameraOff ? W.cameraOffTitle : W.noListTitle}
        </Text>
        <Text size={15} weight="medium" style={[styles.secondary, styles.body]}>
          {cameraOff ? W.cameraOffBody : W.noListBody}
        </Text>
        {cameraOff && (
          <>
            <Pill
              label={W.openSettings}
              height={buttonHeight}
              grows={grown}
              onPress={() => void Linking.openSettings()}
              testID="scan.openSettings"
            />
            <Pill
              label={W.searchByName}
              kind="secondary"
              glyph="search"
              height={buttonHeight}
              grows={grown}
              onPress={onSearch}
              testID="scan.searchByName"
            />
          </>
        )}
      </View>
    );
  }

  const [host, ...companions] = result.people;
  if (host == null) return null;
  const trailOf = (p: Scanned): ReactNode => {
    if (p.erased) return null;
    if (p.arrivedAt == null)
      return (
        <ArrivedButton name={p.name} big={big} under={grown} onPress={() => onArrive(p.key)} />
      );
    if (result.twice) return null;
    return (
      <View style={grown && styles.undoUnder}>
        <TextAction
          label={W.undoArrival}
          plain
          wraps={grown}
          onPress={() => onUndo(p.key)}
          accessibilityLabel={`${W.undoArrival}, ${p.name}`}
          testID={`scan.undo.${p.key}`}
        />
      </View>
    );
  };
  const seatOf = (p: Scanned, size: number) => {
    const seat = seatLineOf(p.key, seating, offline);
    return seat == null ? null : (
      <Text size={size} weight="semibold" style={styles.seat} testID={`scan.seat.${p.key}`}>
        {seat}
      </Text>
    );
  };
  const lead = (p: Scanned) => (
    <MarkSlot kind={p.arrivedAt != null ? 'arrived' : p.kind} side={p.companion ? 22 : 24} />
  );

  return (
    <View style={styles.result} testID="scan.result.guest">
      <RowList
        items={[
          {
            key: host.key,
            inset: 40,
            row: (
              <View style={styles.hostRow}>
                <View style={styles.hostLead}>{lead(host)}</View>
                <View style={styles.grow}>
                  <Text size={20} weight="bold" accessibilityRole="header" style={styles.name}>
                    {host.name}
                  </Text>
                  {seatOf(host, 15)}
                  <Text size={15} weight="medium" style={[styles.secondary, styles.figures]}>
                    {lineOf(host, locale, result.twice)}
                  </Text>
                  {grown && trailOf(host)}
                </View>
                {!grown && trailOf(host)}
              </View>
            ),
          },
          ...companions.map((p) => ({
            key: p.key,
            inset: 80,
            row: (
              <View style={[styles.indent, styles.compRow, grown && styles.compRowGrown]}>
                {lead(p)}
                <View style={styles.grow}>
                  <Text size={16} weight="semibold" style={styles.compName}>
                    {p.name}
                  </Text>
                  {seatOf(p, 14)}
                  <Text size={14} weight="medium" style={[styles.secondary, styles.figures]}>
                    {lineOf(p, locale, false)}
                  </Text>
                  {grown && trailOf(p)}
                </View>
                {!grown && trailOf(p)}
              </View>
            ),
          })),
        ]}
      />
      {result.twice && (
        <View style={styles.info}>
          <Glyph name="info" size={15} ink={tokens.colorInk} weight={2.1} />
          <Text size={15} weight="medium" style={[styles.grow, styles.body]}>
            {W.nothingNew}
          </Text>
        </View>
      )}
      {next}
    </View>
  );
}

/** The strip fits its words on an upright iPad, where the corner it hangs in is only as wide as the count above it. */
function OfflineStrip({ waiting, fits }: { waiting: number; fits: boolean }) {
  return (
    <View style={styles.strip} testID="scan.offline">
      <Glyph name="alert" size={17} ink={tokens.colorAttentionText} weight={2.3} />
      <Text
        size={14.5}
        weight="semibold"
        style={[fits ? styles.fits : styles.grow, styles.figures, styles.stripWords]}
      >
        {say.offlineSince(OFFLINE_SINCE, waiting)}
      </Text>
    </View>
  );
}

function CountChip({
  arrived,
  expected,
  grows = false,
}: {
  arrived: number;
  expected: number;
  grows?: boolean;
}) {
  return (
    <View
      accessible
      accessibilityLabel={say.arrivedSaid(arrived, expected)}
      style={grows && styles.fits}
      testID="scan.count"
    >
      <Glass height={36} grows={grows} style={styles.chip}>
        <DoorGlyph side={16} ink={tokens.colorInkOnDark} />
        <Text size={15} weight="semibold" accessible={false} style={[styles.white, styles.figures]}>
          {`${say.arrivedOf(arrived, expected)} ${W.arrived}`}
        </Text>
      </Glass>
    </View>
  );
}

/** The stand-in camera: the viewfinder with the guest's phone held up in it. Pressing it reads the next code, as a camera would. */
function Viewfinder({ side, onRead, open }: { side: number; onRead: () => void; open: boolean }) {
  const held = Math.round(side * 0.6);
  return (
    <Pressable
      onPress={open ? onRead : undefined}
      disabled={!open}
      accessibilityRole="button"
      accessibilityLabel={W.pointAtCode}
      style={[styles.finder, { width: side, height: side }]}
      testID="scan.viewfinder"
    >
      <View style={[styles.held, { width: held, height: Math.round(held * 1.55) }]}>
        <View style={styles.heldFace}>
          <DoorQr code={HELD} side={Math.round(held * 0.75)} said={false} />
        </View>
      </View>
      {(['tl', 'tr', 'br', 'bl'] as const).map((at) => (
        <View key={at} style={[styles.corner, CORNER[at]]} />
      ))}
    </Pressable>
  );
}

function Hint({ grows = false }: { grows?: boolean }) {
  return (
    <Glass height={HINT} grows={grows} style={[styles.hint, grows && styles.fits]}>
      <Text size={15} weight="semibold" accessible={false} style={styles.white}>
        {W.pointAtCode}
      </Text>
    </Glass>
  );
}

/** ‹ Check-in on the camera: the house's back, in glass and white. */
function GlassBack({ onBack, grows = false }: { onBack: () => void; grows?: boolean }) {
  const { t } = useTranslation();

  return (
    <Pressable
      onPress={onBack}
      style={({ pressed }) => [styles.glassBack, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('frame.backTo', { place: W.checkIn })}
      testID="scan.back"
    >
      <Glass height={44} grows={grows} style={styles.backGlass}>
        <Glyph name="back" size={18} ink={tokens.colorInkOnDark} weight={2.4} />
        <Text size={15} weight="semibold" accessible={false} style={styles.white}>
          {W.checkIn}
        </Text>
      </Glass>
    </Pressable>
  );
}

function CameraTop({ landscape, onBack }: { landscape: boolean; onBack: (() => void) | null }) {
  return (
    <View style={[styles.top, landscape && styles.topWide]}>
      {onBack != null && <GlassBack onBack={onBack} />}
      <View style={styles.title} pointerEvents="none">
        <Text size={17} weight="bold" accessibilityRole="header" style={styles.white}>
          {W.scanCode}
        </Text>
      </View>
    </View>
  );
}

function StackedTop({
  onBack,
  count = null,
  strip = null,
  warning = null,
  onBottom,
}: {
  onBack: (() => void) | null;
  count?: ReactNode;
  strip?: ReactNode;
  warning?: ReactNode;
  onBottom?: (bottom: number) => void;
}) {
  return (
    <View
      style={styles.stacked}
      onLayout={({ nativeEvent: { layout } }) => onBottom?.(layout.y + layout.height)}
      testID="scan.stackedTop"
    >
      <View style={styles.stackedRow}>
        <StackedNames onBack={onBack} />
        {count}
      </View>
      {strip}
      {warning != null && (
        <ScrollView style={styles.stackedWarn} alwaysBounceVertical={false}>
          {warning}
        </ScrollView>
      )}
    </View>
  );
}

function StackedNames({ onBack }: { onBack: (() => void) | null }) {
  return (
    <>
      {onBack != null && <GlassBack onBack={onBack} grows />}
      <Text
        size={17}
        weight="bold"
        accessibilityRole="header"
        style={[styles.white, styles.stackedTitle]}
      >
        {W.scanCode}
      </Text>
    </>
  );
}

/** The stacked top on a phone: the header stays, and all that is under it scrolls in the height the viewfinder leaves. */
function PhoneStackedTop({
  onBack,
  count,
  strip,
  warning,
  hint,
  onNamesBottom,
}: {
  onBack: (() => void) | null;
  count: ReactNode;
  strip: ReactNode;
  warning: ReactNode;
  hint: ReactNode;
  onNamesBottom: (bottom: number) => void;
}) {
  return (
    <>
      <View
        style={[styles.stackedRow, styles.phoneNames]}
        onLayout={({ nativeEvent: { layout } }) => onNamesBottom(layout.y + layout.height)}
        testID="scan.stackedTop"
      >
        <StackedNames onBack={onBack} />
      </View>
      {count != null && <View style={styles.phoneCount}>{count}</View>}
      <ScrollView
        style={styles.phoneUnder}
        contentContainerStyle={styles.phoneUnderBody}
        alwaysBounceVertical={false}
        testID="scan.stackedUnder"
      >
        {strip}
        {warning}
        {hint != null && <View style={styles.phoneHint}>{hint}</View>}
      </ScrollView>
    </>
  );
}

/** Scan a code (sc-1301): the camera, the count, the viewfinder, and a result as the door's own row, larger. */
export function ScannerScreen({
  state,
  waiting,
  unsynced,
  seating,
  from,
}: {
  state: ScanState | null;
  waiting: number;
  unsynced: number;
  seating: Seating;
  from: DoorFrom;
}) {
  useCoverStatusBar('light', false);
  const { layout } = useShell();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const stacked = useAccessibilitySizes();
  const [stackedBottom, setStackedBottom] = useState(0);
  const [phoneRoom, setPhoneRoom] = useState(0);
  const locale = formattingLocale('en', getLocales()[0]?.languageTag);
  const now = useMemo(() => clockOf('door'), []);
  const event = useMemo(() => {
    const base = sampleEvent(WEDDING);
    if (base == null) throw new Error('The sample has the wedding.');
    return shownEvent(base, now);
  }, [now]);
  const offline = isOffline(state);
  const [result, setResult] = useState<ScanResult | null>(() => resultOf(state, unsynced));
  const [last, setLast] = useState<string | null | undefined>(() => scannedOf(state));
  const [count, setCount] = useState<{ arrived: number; expected: number }>(() =>
    state === 'arrivedFromScan' ? { arrived: 42, expected: 98 } : ARRIVALS.onTheDay,
  );
  const [kept, setKept] = useState(waiting);
  const [told, setTold] = useState<Told | null>(() => {
    const first = resultOf(state, unsynced);
    if (first == null) return null;
    const host = first.kind === 'guest' ? first.people[0] : undefined;
    if (state === 'arrivedFromScan' && host != null) return tell(null, say.arrivedName(host.name));
    return tell(null, saidOf(first, locale, seating, offline));
  });
  useReadOut(told?.words ?? null, { answer: told?.tap });
  const closed = isClosed(state);
  const erased = erasedIn(state);
  const back = isRefused(state) ? null : () => leave(from, erased);
  const refusedArrivals = useRefusedArrivals();
  const warning = refusedArrivals > 0 && !isRefused(state) ? <ShownRefusedArrivals /> : null;
  const camera = !closed && state !== 'cameraOff';
  const big = layout === 'phone';

  const change = (key: string, by: 1 | -1) => {
    if (result?.kind !== 'guest') return;
    const p = result.people.find((one) => one.key === key);
    if (p == null) return;
    setResult({
      ...result,
      people: result.people.map((one) =>
        one.key === key
          ? { ...one, arrivedAt: by === 1 ? NOW_AT : null, by: by === 1 ? READER : null }
          : one,
      ),
    });
    setCount(countAfter(count, p.kind, by));
    setTold(tell(told, by === 1 ? say.arrivedName(p.name) : W.arrivalUndone));
    if (offline) setKept(Math.max(0, kept + by));
  };
  const onRead = () => {
    const key = nextRead(last);
    const read = readOf(key, erased);
    setLast(key);
    setResult(read);
    setTold(tell(told, saidOf(read, locale, seating, offline)));
  };
  const onNext = () => setResult(null);

  const panel =
    result == null ? null : (
      <Result
        key={`${result.kind}.${result.kind === 'guest' ? result.people[0]?.key : ''}`}
        result={result}
        locale={locale}
        seating={seating}
        offline={offline}
        big={big}
        onArrive={(key) => change(key, 1)}
        onUndo={(key) => change(key, -1)}
        onNext={onNext}
        onSearch={() => toSearch(from, erased)}
      />
    );
  const strip =
    offline && !closed ? (
      <OfflineStrip waiting={kept} fits={layout === 'portrait' && !stacked} />
    ) : null;
  const showChip = !closed;

  if (layout === 'landscape') {
    const card = !closed && (
      <GuestsCard
        event={event}
        words={{
          tags: [{ word: 'Happening now', mark: 'now' }, { word: 'Day 1 of 3' }],
          says: '',
          count,
          line: W.doorOpenedLine,
          step: null,
        }}
        layout="landscape"
        onStep={() => undefined}
        stepLabel={null}
      />
    );
    return (
      <View style={styles.side}>
        <View
          style={[
            styles.camera,
            styles.grow,
            camera ? null : styles.closed,
            { paddingTop: insets.top },
          ]}
        >
          {stacked ? (
            <StackedTop onBack={back} count={showChip && <CountChip {...count} grows />} />
          ) : (
            <CameraTop landscape onBack={back} />
          )}
          {camera && (
            <View style={styles.room}>
              <Viewfinder side={360} onRead={onRead} open={result == null} />
              {result == null && <Hint grows={stacked} />}
            </View>
          )}
          {result != null && camera && <View style={styles.dim} pointerEvents="none" />}
        </View>
        <ScrollView
          style={styles.sidePanel}
          contentContainerStyle={[styles.sideBody, { paddingTop: insets.top + 22 }]}
        >
          {!stacked && card}
          {strip}
          {warning}
          {panel ?? (
            <Text size={20} weight="bold" style={styles.head}>
              {W.pointAtCode}
            </Text>
          )}
          {stacked && card}
        </ScrollView>
      </View>
    );
  }

  const portrait = layout === 'portrait';
  const phoneStacked = stacked && !portrait;
  const phoneFoot = Math.max(insets.bottom, tokens.spaceMd);
  return (
    <View
      style={[styles.camera, camera ? null : styles.closed, { paddingTop: insets.top }]}
      testID="scan.screen"
    >
      {phoneStacked ? (
        <PhoneStackedTop
          onBack={back}
          count={showChip ? <CountChip {...count} grows /> : null}
          strip={strip}
          warning={panel == null ? warning : null}
          hint={camera && result == null ? <Hint grows /> : null}
          onNamesBottom={setStackedBottom}
        />
      ) : stacked ? (
        <StackedTop
          onBack={back}
          count={showChip && <CountChip {...count} grows />}
          strip={strip}
          warning={panel == null ? warning : null}
          onBottom={setStackedBottom}
        />
      ) : (
        <>
          <CameraTop landscape={false} onBack={back} />
          <View
            style={[
              styles.under,
              portrait && [
                styles.underWide,
                {
                  top: insets.top + UPRIGHT_HEAD_TOP,
                  maxHeight: uprightHeadMost(height, insets.top),
                },
              ],
            ]}
          >
            {showChip && <CountChip {...count} />}
            {strip}
            {panel == null && warning != null && (
              <ScrollView
                style={
                  portrait
                    ? styles.warnWide
                    : [styles.warn, { maxHeight: phoneWarningMost(height) }]
                }
                alwaysBounceVertical={false}
              >
                {warning}
              </ScrollView>
            )}
          </View>
        </>
      )}
      {camera && (
        <View
          style={[
            styles.room,
            stacked && styles.stackedRoom,
            phoneStacked && {
              flexBasis: 0,
              minHeight: PHONE_FINDER_LEAST + tokens.spaceMd + phoneFoot,
              paddingBottom: phoneFoot,
            },
          ]}
          onLayout={({ nativeEvent }) => setPhoneRoom(nativeEvent.layout.height)}
        >
          <Viewfinder
            side={
              phoneStacked
                ? phoneStackedFinder(phoneRoom - tokens.spaceMd - phoneFoot)
                : stacked
                  ? stackedFinder(height)
                  : portrait
                    ? UPRIGHT_FINDER
                    : PHONE_FINDER
            }
            onRead={onRead}
            open={result == null}
          />
          {result == null && !phoneStacked && <Hint grows={stacked} />}
        </View>
      )}
      {result != null && camera && <View style={styles.dim} pointerEvents="none" />}
      {panel != null && (
        <View
          style={[
            styles.panelRoom,
            {
              top: (stacked ? stackedBottom : insets.top + CAMERA_TOP) + tokens.spaceMd,
              paddingBottom: portrait ? Math.max(insets.bottom, 36) : 0,
            },
          ]}
          pointerEvents="box-none"
        >
          <View style={portrait ? styles.float : styles.sheet}>
            {!portrait && <View style={styles.grip} />}
            <ScrollView
              style={styles.panelScroll}
              contentContainerStyle={
                portrait
                  ? styles.floatBody
                  : [styles.sheetBody, { paddingBottom: Math.max(insets.bottom, 34) }]
              }
              alwaysBounceVertical={false}
              testID="scan.panel"
            >
              {warning}
              {panel}
            </ScrollView>
          </View>
        </View>
      )}
    </View>
  );
}

const CORNER = {
  tl: { left: 0, top: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 18 },
  tr: { right: 0, top: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 18 },
  br: {
    right: 0,
    bottom: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 18,
  },
  bl: { left: 0, bottom: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 18 },
} as const;

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  fits: { flexShrink: 1 },
  white: { color: tokens.colorInkOnDark },
  secondary: { color: tokens.colorInkSecondary },
  seat: { lineHeight: 15 * 1.35, marginBottom: 2 },
  figures: { fontVariant: ['tabular-nums'] },
  body: { lineHeight: 15 * 1.45 },
  head: { lineHeight: 25, letterSpacing: 20 * -0.01 },
  camera: { flex: 1, backgroundColor: tokens.colorDark },
  closed: { backgroundColor: tokens.colorDarkInset },
  side: { flex: 1, flexDirection: 'row', backgroundColor: tokens.colorDark },
  top: {
    height: CAMERA_TOP,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tokens.spaceLg,
  },
  topWide: { height: 64, paddingHorizontal: tokens.spaceXxl },
  glassBack: { zIndex: 2 },
  backGlass: { gap: tokens.spaceXxs, paddingLeft: tokens.spaceMd, paddingRight: tokens.spaceXl },
  pressed: { opacity: tokens.opacityPressed },
  title: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  under: {
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceXs,
    paddingHorizontal: tokens.spaceXxl,
    alignItems: 'flex-start',
  },
  underWide: { position: 'absolute', right: tokens.spaceXxl, alignItems: 'flex-end' },
  warn: { alignSelf: 'stretch', flexGrow: 0 },
  warnWide: { width: 380, flexGrow: 0, flexShrink: 1 },
  stacked: {
    flexShrink: 1,
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceXs,
    paddingHorizontal: tokens.spaceXxl,
  },
  stackedRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  stackedTitle: { flexGrow: 1, flexShrink: 0 },
  stackedWarn: { flexGrow: 0, flexShrink: 1 },
  phoneNames: { paddingTop: tokens.spaceXs, paddingHorizontal: tokens.spaceLg },
  phoneCount: {
    flexDirection: 'row',
    paddingTop: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
  },
  phoneUnder: { flexGrow: 0, flexShrink: 1, marginTop: tokens.spaceMd },
  phoneUnderBody: { gap: tokens.spaceMd, paddingHorizontal: tokens.spaceLg },
  phoneHint: { flexDirection: 'row' },
  undoUnder: { alignSelf: 'flex-start' },
  stackedRoom: { flex: 0, flexGrow: 1, paddingVertical: tokens.spaceMd },
  chip: { gap: 7, paddingLeft: tokens.spaceMd, paddingRight: 14 },
  hint: { paddingHorizontal: tokens.spaceLg },
  room: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: FINDER_GAP },
  finder: { alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', width: 42, height: 42, borderColor: tokens.colorInkOnDark },
  held: {
    padding: 7,
    borderRadius: 24,
    backgroundColor: tokens.colorDarkInset,
    transform: [{ rotate: '-7deg' }],
  },
  heldFace: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
  },
  dim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: tokens.colorInk,
    opacity: 0.38,
  },
  panelRoom: { position: 'absolute', right: 0, bottom: 0, left: 0, justifyContent: 'flex-end' },
  panelScroll: { flexGrow: 0 },
  sheet: {
    flexShrink: 1,
    gap: tokens.spaceLg,
    paddingTop: 10,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    backgroundColor: tokens.colorCard,
  },
  sheetBody: { gap: 18, paddingHorizontal: tokens.spaceXxl },
  grip: {
    width: 38,
    height: 5,
    borderRadius: 3,
    alignSelf: 'center',
    backgroundColor: tokens.colorBorder,
  },
  float: {
    flexShrink: 1,
    alignSelf: 'center',
    width: UP_PANEL,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: tokens.colorCard,
  },
  floatBody: {
    gap: 18,
    paddingTop: 22,
    paddingBottom: tokens.spaceXxl,
    paddingHorizontal: tokens.spaceXxl,
  },
  sidePanel: {
    width: SIDE_PANEL,
    flexGrow: 0,
    backgroundColor: tokens.colorCard,
    borderTopLeftRadius: 24,
  },
  sideBody: { gap: 18, paddingHorizontal: tokens.spaceXxl, paddingBottom: tokens.spaceXxl },
  result: { gap: 14 },
  answer: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  answerWords: { lineHeight: 17 * 1.4, paddingTop: 1 },
  disc: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  bigDisc: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  amberDisc: {
    backgroundColor: tokens.colorAttentionTint,
    borderWidth: 1.5,
    borderColor: tokens.colorAttentionBorder,
  },
  hostRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  hostLead: { width: 28, alignItems: 'center', alignSelf: 'flex-start', paddingTop: 2 },
  name: { lineHeight: 25, letterSpacing: 20 * -0.01, marginBottom: 4 },
  compRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  compRowGrown: { alignItems: 'flex-start' },
  compName: { lineHeight: 16 * 1.3, marginBottom: 3 },
  indent: { paddingLeft: 40 },
  info: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  strip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    paddingVertical: 12,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorAttentionTint,
  },
  stripWords: { lineHeight: 14.5 * 1.4, color: tokens.colorInk },
});
