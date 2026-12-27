import { type RefObject, useEffect, useEffectEvent, useReducer, useRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, SecondaryButton } from '../../components/Buttons.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { Back } from '../../components/SettingsParts.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { Ask } from '../../components/Summary.tsx';
import { TextAction, TurningMark } from '../../components/SummaryRows.tsx';
import { type TextHandle, Text } from '../../components/Text.tsx';
import { BodyTitle } from '../../components/Title.tsx';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { BellRow, PANE_SIDE } from '../events/EventFrame.tsx';
import { OfflineBand } from '../events/EventsList.tsx';
import type { Shown } from '../events/EventsModel.ts';
import { Card, CardTitle, CourseCard, DownloadMark } from '../menuPicks/MenuPicksParts.tsx';
import { type MenuWorld, MW, header, sampleMenu } from '../menuPicks/menuPicksModel.ts';
import {
  type Copy,
  type Kitchen,
  type KitchenAction,
  type KitchenState,
  canGive,
  copyLine,
  dueDay,
  isUnresolved,
  kitchenOf,
  nothingLine,
  reduceKitchen,
  verbOf,
} from './kitchenSheet.ts';
import { type KitchenLang, kitchenWords } from './kitchenWords.ts';

const MAKING_MS = 1400;
const CHECK_MS = 1800;
const LOAD_MS = 1200;
const DOWNLOAD_MS = 1400;

function useAfter(on: boolean, ms: number, then: () => void) {
  const land = useEffectEvent(then);
  useEffect(() => {
    if (!on) return undefined;
    const timer = setTimeout(() => land(), ms);

    return () => clearTimeout(timer);
  }, [on, ms]);
}

/** The event's kitchen sheet, kept by the event's page: a press, or its check, goes on while another area is open. */
export function useKitchen(state: KitchenState | null, now: Date) {
  const [s, go] = useReducer(reduceKitchen, state, kitchenOf);
  const at = now.toISOString();
  const runs = !s.held;

  useAfter(runs && s.load === 'loading', LOAD_MS, () => go({ type: 'loaded' }));
  useAfter(runs && s.download === 'busy', DOWNLOAD_MS, () => go({ type: 'downloaded' }));
  useAfter(runs && s.copyDownload?.stage === 'busy', DOWNLOAD_MS, () =>
    go({ type: 'copyDownloaded' }),
  );
  useAfter(runs && s.attempt === 'making', MAKING_MS, () => go({ type: 'answered', at }));
  useAfter(runs && s.attempt === 'checking', CHECK_MS, () => go({ type: 'checked', at }));

  return { s, go };
}

interface Here {
  s: Kitchen;
  go: (action: KitchenAction) => void;
  event: Shown;
  lang: KitchenLang;
  locale: string;
}

type ButtonRef = RefObject<ViewInstance | null>;

/** sc-209019: the event, its date, the PDF and the copies. The figures stay in the PDF and on Menu. */
export function KitchenSheetPage({
  s,
  go,
  event,
  lang,
  locale,
  back,
  give,
}: Here & { back: { label: string; onPress: () => void }; give: ButtonRef }) {
  const { layout } = useShell();
  const w = kitchenWords(lang);
  const title = useRef<TextHandle>(null);
  const ready = s.load === 'ready';
  const landscape = layout === 'landscape';

  useEffect(() => {
    if (s.asking || s.sharing) return undefined;
    const timer = setTimeout(() => moveScreenReaderFocus(title.current), SETTLED_MS);

    return () => clearTimeout(timer);
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const heading = (
    <View style={layout === 'phone' && styles.underBack}>
      <Text size={15} style={styles.secondary}>
        {event.name}
      </Text>
      <View style={styles.titleRow}>
        <View style={styles.titleWords}>
          <BodyTitle
            ref={title}
            size={layout === 'phone' ? 26 : 30}
            accessibilityRole="header"
            testID="kitchen.title"
          >
            {w.title}
          </BodyTitle>
        </View>
        {ready && (
          <DownloadPill
            label={w.download}
            busyLabel={w.downloading}
            busy={s.download === 'busy'}
            onPress={() => go({ type: 'download' })}
          />
        )}
      </View>
    </View>
  );

  return (
    <>
      {landscape && (
        <BellRow>
          <Back label={back.label} onPress={back.onPress} testID="kitchen.back" />
        </BellRow>
      )}
      {s.offline && (
        <View style={BAND_EDGES[layout]}>
          <OfflineBand onRetry={() => go({ type: 'reconnect' })} />
        </View>
      )}
      {heading}
      {s.load === 'loading' && <LoadingSheet words={w.loading} />}
      {s.load === 'failed' && (
        <Failed
          words={w.loadFailed}
          again={w.tryAgain}
          onAgain={() => go({ type: 'reload' })}
          testID="kitchen.loadFailed"
        />
      )}
      {ready && s.download === 'busy' && (
        <Said words={w.downloadingLine} testID="kitchen.downloading" />
      )}
      {ready && s.download === 'failed' && (
        <Failed
          words={w.downloadFailed}
          again={w.tryAgain}
          onAgain={() => go({ type: 'download' })}
          testID="kitchen.downloadFailed"
        />
      )}
      {ready && <FinalNumbers {...{ s, go, event, lang, locale, give }} />}
    </>
  );
}

function FinalNumbers({ s, go, event, lang, locale, give }: Here & { give: ButtonRef }) {
  const { layout } = useShell();
  const large = atAccessibilitySizes(useWindowDimensions().fontScale);
  const w = kitchenWords(lang);
  const beside = layout === 'landscape' && !large;
  const unknown = s.attempt === 'unknown' && !s.asking;
  const status = s.asking ? null : statusWords(s, lang, locale, event.timeZone);
  // Read out here, as the status is drawn only once the question closes, which a recording does by itself.
  useReadOut(status, { quietAtMount: true });

  return (
    <View style={[styles.card, layout !== 'phone' && styles.cardWide]} testID="kitchen.numbers">
      <Text size={19} weight="bold" accessibilityRole="header">
        {w.finalNumbers}
      </Text>
      <View style={beside ? styles.beside : styles.stack}>
        <View style={beside ? styles.side : styles.stack}>
          {s.due != null && (
            <View style={styles.due} accessible testID="kitchen.due">
              <View style={styles.dueMark}>
                <Glyph name="calendar" size={18} ink={tokens.colorAccentText} weight={2.2} />
              </View>
              <View style={styles.grow}>
                <Text size={17} weight="semibold" style={styles.figures}>
                  {dueDay(s.due, locale)}
                </Text>
                <Text size={14} style={styles.secondary}>
                  {w.due}
                </Text>
              </View>
            </View>
          )}
          {status != null && <Status {...{ s, go, lang }} words={status} />}
          {s.manages && (
            <View style={styles.give}>
              <View style={layout === 'portrait' && !large ? styles.giveFit : null}>
                <PrimaryButton
                  ref={give}
                  label={w.give}
                  off={!canGive(s) && s.attempt !== 'making'}
                  onPress={() => go({ type: 'ask' })}
                  {...(unknown ? { accessibilityHint: w.why } : {})}
                  testID="kitchen.give"
                />
              </View>
              {unknown && (
                <Text size={14} style={styles.secondary} testID="kitchen.why">
                  {w.why}
                </Text>
              )}
            </View>
          )}
        </View>
        {s.copies.length > 0 && (
          <View style={beside ? styles.grow : null} testID="kitchen.copies">
            {s.copies.map((copy) => (
              <CopyRow key={copy.id} {...{ copy, s, go, event, lang, locale }} />
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

/** What the last press came to, once its question is closed. */
function Status({ s, go, lang, words }: Pick<Here, 's' | 'go' | 'lang'> & { words: string }) {
  const w = kitchenWords(lang);

  if (s.attempt === 'given')
    return (
      <View style={styles.line} testID="kitchen.status">
        <View style={styles.lineMark}>
          <Glyph name="tick" size={18} ink={tokens.colorAccentText} weight={2.6} />
        </View>
        <Text size={15} weight="semibold" style={[styles.grow, styles.accent]}>
          {words}
        </Text>
      </View>
    );

  return (
    <View style={styles.status}>
      <Line words={words} turns={s.attempt === 'checking'} testID="kitchen.status" />
      {s.attempt === 'unknown' && (
        <View style={styles.start}>
          <SecondaryButton
            label={w.checkAgain}
            onPress={() => go({ type: 'check' })}
            testID="kitchen.checkAgain"
          />
        </View>
      )}
    </View>
  );
}

function statusWords(
  s: Kitchen,
  lang: KitchenLang,
  locale: string,
  timeZone: string,
): string | null {
  const w = kitchenWords(lang);
  switch (s.attempt) {
    case 'given':
      return w.given;
    case 'checking':
      return w.checking;
    case 'unknown':
      return w.checkFailed;
    case 'nothing':
      return nothingLine(s, lang, locale, timeZone);
    default:
      return null;
  }
}

function Line({ words, turns, testID }: { words: string; turns: boolean; testID?: string }) {
  return (
    <View style={styles.line} testID={testID}>
      <View style={styles.lineMark}>
        {turns ? (
          <TurningMark side={18} />
        ) : (
          <Glyph name="alert" size={18} ink={tokens.colorAttentionText} weight={2.2} />
        )}
      </View>
      <Text size={15} weight="medium" style={styles.grow}>
        {words}
      </Text>
    </View>
  );
}

function CopyRow({ copy, s, go, event, lang, locale }: Here & { copy: Copy }) {
  const w = kitchenWords(lang);
  const line = copyLine(copy, lang, locale, event.timeZone);
  const stage = s.copyDownload?.id === copy.id ? s.copyDownload.stage : null;
  const failed = stage === 'failed';
  useReadOut(failed ? w.copyFailed : null, { quietAtMount: true });

  return (
    <View style={styles.copy} testID={`kitchen.copy.${copy.id}`}>
      <Text size={16} weight="medium" style={styles.figures}>
        {line}
      </Text>
      {stage === 'busy' ? (
        <View
          style={styles.copyBusy}
          accessible
          accessibilityRole="button"
          accessibilityState={{ busy: true, disabled: true }}
          accessibilityLabel={`${w.downloading}, ${line}`}
        >
          <TurningMark side={16} />
          <Text size={15} weight="semibold" style={styles.secondary}>
            {w.downloading}
          </Text>
        </View>
      ) : (
        <View style={styles.start}>
          <TextAction
            label={w.copyDownload}
            accessibilityLabel={`${w.copyDownload}, ${line}`}
            renderMark={(ink) => <DownloadMark ink={ink} />}
            onPress={() => go({ type: 'downloadCopy', id: copy.id })}
            testID={`kitchen.copy.${copy.id}.download`}
          />
        </View>
      )}
      {failed && <Line words={w.copyFailed} turns={false} testID="kitchen.copyFailed" />}
    </View>
  );
}

function DownloadPill({
  label,
  busyLabel,
  busy,
  onPress,
}: {
  label: string;
  busyLabel: string;
  busy: boolean;
  onPress: () => void;
}) {
  const ink = busy ? tokens.colorInkSecondary : tokens.colorInk;

  return (
    <Pressable
      onPress={busy ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={busy ? busyLabel : label}
      accessibilityState={{ busy, disabled: busy }}
      style={({ pressed }) => [styles.pill, busy && styles.pillBusy, pressed && styles.pressed]}
      testID="kitchen.download"
    >
      {busy ? <TurningMark side={16} /> : <DownloadMark ink={ink} />}
      <Text size={15} weight="semibold" style={[styles.shrink, { color: ink }]}>
        {busy ? busyLabel : label}
      </Text>
    </Pressable>
  );
}

function Said({ words, testID }: { words: string; testID: string }) {
  useReadOut(words);

  return (
    <Text size={15} style={styles.secondary} testID={testID}>
      {words}
    </Text>
  );
}

function Failed({
  words,
  again,
  onAgain,
  testID,
}: {
  words: string;
  again: string;
  onAgain: () => void;
  testID: string;
}) {
  useReadOut(words);

  return (
    <View style={styles.failed} testID={testID}>
      <View style={styles.line}>
        <View style={styles.lineMark}>
          <Glyph name="alert" size={18} ink={tokens.colorBrokenText} weight={2.2} />
        </View>
        <Text size={15} weight="medium" style={styles.grow}>
          {words}
        </Text>
      </View>
      <View style={styles.start}>
        <SecondaryButton label={again} onPress={onAgain} testID={`${testID}.again`} />
      </View>
    </View>
  );
}

const BARS = ['38%', '56%', '92%', '74%'] as const;

function LoadingSheet({ words }: { words: string }) {
  useReadOut(words);

  return (
    <View style={styles.loading} testID="kitchen.loading">
      <Text size={15} style={styles.secondary}>
        {words}
      </Text>
      <View
        style={styles.card}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {BARS.map((width) => (
          <View key={width} style={[styles.bar, { width }]} />
        ))}
      </View>
    </View>
  );
}

/** sc-30812's question in the app's own dialog, and the stand-in for the device's share sheet. */
export function KitchenOverlays({
  s,
  go,
  event,
  lang,
  locale,
  give,
}: Here & { give: RefObject<ScreenReaderTarget | null> }) {
  const w = kitchenWords(lang);
  const making = s.attempt === 'making';
  const verb = verbOf(s);
  const words = statusWords(s, lang, locale, event.timeZone);
  const checking = s.attempt === 'checking';

  return (
    <>
      <Ask
        open={s.asking}
        opener={give}
        title={w.giveTitle}
        line={w.giveBody}
        body={checking ? <Checking words={w.checking} /> : undefined}
        failed={s.attempt === 'failed' ? w.failed : checking ? null : words}
        keep={{
          label: isUnresolved(s) ? w.close : w.cancel,
          off: making,
          testID: 'kitchen.ask.keep',
        }}
        confirm={
          verb == null
            ? null
            : {
                label: { download: w.download, tryAgain: w.tryAgain, checkAgain: w.checkAgain }[
                  verb
                ],
                busy: making ? w.making : undefined,
                busyWords: w.making,
                testID: 'kitchen.ask.confirm',
              }
        }
        onKeep={() => go({ type: 'keep' })}
        onConfirm={() => go({ type: verb === 'checkAgain' ? 'check' : 'press' })}
        testID="kitchen.ask"
      />
      {s.sharing && <SystemSharing onClose={() => go({ type: 'closeSharing' })} />}
    </>
  );
}

function Checking({ words }: { words: string }) {
  useReadOut(words);

  return <Line words={words} turns testID="kitchen.ask.checking" />;
}

function SystemSharing({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const heading = useRef<TextHandle>(null);
  useEffect(() => {
    const timer = setTimeout(() => moveScreenReaderFocus(heading.current), SETTLED_MS);

    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={styles.sharing} accessibilityViewIsModal testID="kitchen.sharing">
      <View style={[styles.sharingCard, { marginBottom: Math.max(insets.bottom, tokens.spaceMd) }]}>
        <Text ref={heading} size={17} weight="bold" accessibilityRole="header">
          Placeholder · system sharing
        </Text>
        <Text size={15}>
          The device’s own share sheet opens here with the PDF. It is not Soirely’s to draw, and
          Soirely is not told whether anything was sent.
        </Text>
        <View style={styles.start}>
          <SecondaryButton
            label="Close system sharing"
            onPress={onClose}
            testID="kitchen.sharing.close"
          />
        </View>
      </View>
    </View>
  );
}

const PICKS_CLOSED = '2026-10-30';

function eventMenu(hasMenu: boolean, today: string): MenuWorld {
  const world = sampleMenu();

  return {
    ...world,
    today,
    courses: hasMenu ? world.courses.map((one) => ({ ...one, closes: PICKS_CLOSED })) : [],
  };
}

/** sc-3914's Menu inside the event, for the way in alone: its counts, and the pill that now opens the page. */
export function KitchenMenu({
  s,
  event,
  lang,
  today,
  title,
  pill,
  onOpen,
}: Pick<Here, 's' | 'event' | 'lang'> & {
  today: string;
  title: string;
  pill: ButtonRef;
  onOpen: () => void;
}) {
  const { layout } = useShell();
  const world = eventMenu(s.hasMenu, today);

  return (
    <>
      <View style={layout === 'phone' && styles.underBack}>
        <Text size={15} style={styles.secondary}>
          {event.name}
        </Text>
        <BellRow>
          <View style={styles.titleRow}>
            <View style={styles.titleWords}>
              <BodyTitle size={layout === 'phone' ? 26 : 30} accessibilityRole="header">
                {title}
              </BodyTitle>
            </View>
            {s.hasMenu && (
              <Pressable
                ref={pill}
                onPress={onOpen}
                accessibilityRole="button"
                style={({ pressed }) => [styles.pill, styles.wayIn, pressed && styles.pressed]}
                testID="menu.kitchenSheet"
              >
                <Text size={15} weight="semibold" style={[styles.shrink, styles.accent]}>
                  {kitchenWords(lang).title}
                </Text>
                <Glyph name="chevron" size={16} ink={tokens.colorAccentText} weight={2.4} />
              </Pressable>
            )}
          </View>
        </BellRow>
      </View>
      {s.hasMenu ? (
        <>
          <Text size={17} weight="semibold" testID="menu.header">
            {header(world)}
          </Text>
          <View style={layout === 'phone' ? styles.courses : styles.coursesTwo}>
            {world.courses.map((course) => (
              <View key={course.id} style={layout === 'phone' ? null : styles.half}>
                <CourseCard world={world} course={course} access="read" onChooseWho={() => {}} />
              </View>
            ))}
          </View>
        </>
      ) : (
        <Card testID="menu.noMenu">
          <CardTitle words={MW.noMenuTitle} />
          <Text size={16} style={styles.secondary}>
            {MW.noMenuBody}
          </Text>
        </Card>
      )}
    </>
  );
}

const BAND_EDGES = {
  phone: { marginHorizontal: -tokens.spaceXxl },
  portrait: { marginHorizontal: -tokens.space5xl },
  landscape: { marginHorizontal: -PANE_SIDE },
};

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  start: { alignItems: 'flex-start' },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  underBack: { paddingTop: tokens.spaceSm },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceSm,
  },
  titleWords: { flexShrink: 1 },
  pill: {
    minHeight: tokens.sizeHit,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingLeft: tokens.spaceMd,
    paddingRight: tokens.spaceLg,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  pillBusy: { borderColor: tokens.colorBorder, backgroundColor: tokens.colorInset },
  wayIn: {
    paddingLeft: tokens.spaceLg,
    paddingRight: tokens.spaceMd,
    borderColor: tokens.colorAccentTintBorder,
    backgroundColor: tokens.colorAccentTint,
  },
  card: {
    gap: tokens.spaceLg,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  cardWide: { padding: tokens.spaceXxl },
  stack: { gap: tokens.spaceLg },
  beside: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space4xl },
  side: { width: 330, gap: tokens.spaceLg },
  due: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  dueMark: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  status: { gap: tokens.spaceSm },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  lineMark: { marginTop: tokens.spaceHair },
  give: { gap: tokens.spaceXs },
  giveFit: { alignSelf: 'flex-start', minWidth: 280 },
  copy: {
    paddingTop: tokens.spaceLg,
    paddingBottom: tokens.spaceXs,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  copyBusy: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
  },
  failed: {
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBroken,
    backgroundColor: tokens.colorCard,
  },
  loading: { gap: tokens.spaceMd },
  bar: { height: 14, borderRadius: 7, backgroundColor: tokens.colorInset },
  courses: { gap: tokens.spaceMd },
  coursesTwo: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceMd },
  half: { flexBasis: '48%', flexGrow: 0 },
  sharing: {
    ...StyleSheet.absoluteFill,
    zIndex: 50,
    elevation: 50,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: tokens.spaceMd,
    backgroundColor: tokens.scrimDialog,
  },
  sharingCard: {
    width: '100%',
    maxWidth: 560,
    gap: tokens.spaceSm,
    padding: tokens.spaceXxl,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkTertiary,
    backgroundColor: tokens.colorInset,
  },
});
