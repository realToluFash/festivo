import { type ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CameraTop,
  CountChip,
  Hint,
  PhoneStackedTop,
  StackedTop,
} from '../../components/ScannerTop.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { useMeasuredAt } from '../../components/Title.tsx';
import { CAMERA_TOP, FINDER_GAP, HINT, UPRIGHT_HEAD_TOP } from '../../kit/scanLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import { eventNamed } from '../overviewStages/eventNamed.ts';
import { Mark, useMarkSize, useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { useLaid } from '../useLaid.ts';
import { WholeLine } from '../WholeLine.tsx';
import { useWholeWindow } from '../writeToGuests/WriteLayer.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { Camera, Opening } from './ScanCodeCamera.tsx';
import {
  DoorCard,
  ErasedNotice,
  OfflineNotice,
  countWords,
  erasedWords,
  offlineWords,
} from './ScanCodeHead.tsx';
import { NextCode, PartyBody, ResultCard, Stop, StopButton } from './ScanCodeResult.tsx';
import type { Door } from './scanCodeFlow.ts';
import { SIDE_COLUMN, UNDER_PLACE, finderIn, headMost, resultMost } from './scanCodeRoom.ts';
import { partyOf } from './scanCodeRows.ts';
import { WEDDING } from './scanCodeSample.ts';
import { scanWords } from './scanCodeWords.ts';

export interface Acts {
  back: () => void;
  leave: () => void;
  search: () => void;
  settings: () => void;
  gotIt: () => void;
  next: (scan: number) => void;
  checkIn: (scan: number, id: string) => void;
  undo: (scan: number, id: string) => void;
}

const SIDES = 20;
const HEAD_GAP = 10;
const UPRIGHT_FOOT = 36;
const COLUMN_GAP = 12;
const NOTICE_SIDES = 2 * 16 + 12 + 4;

export function ScanCodeScreen({
  door,
  code,
  acts,
  control,
}: {
  door: Door;
  /** The code on the phone in the camera's sight. */
  code: string;
  acts: Acts;
  control: ReactNode;
}) {
  const speech = useSpeech();
  const { t, language } = speech;
  const layout = useShellLayout();
  const large = useStacked();
  const scale = useTextScale();
  const tile = useMarkSize(36);
  const { width, height } = useWholeWindow();
  const insets = useSafeAreaInsets();
  const [laid, onLaid] = useLaid<'place' | 'notice' | 'reserve' | 'region' | 'count' | 'hint'>();

  const [namesEnd, setNamesEnd] = useState(0);

  const beside = layout === 'landscape';
  const phone = layout === 'phone';
  /** A phone on its side has no room for a kept place over a result: what stands over the camera scrolls, as at the accessibility sizes. */
  const turned = phone && width > height;
  const stacked = large || turned;
  const upright = layout === 'portrait';
  const ended = door.ended != null;
  const erased = erasedWords(t, Math.max(1, door.erased));
  const offline = offlineWords(t, door);
  const named = eventNamed(WEDDING, language);
  const wide = {
    title: useMeasuredAt(15 * scale, [erased.title], undefined, 'bold'),
    line: useMeasuredAt(15 * scale, [erased.line]),
    offline: useMeasuredAt(15 * scale, [offline ?? '']),
    named: useMeasuredAt(13 * scale, [named]),
  };
  const noticeWide = (parts: readonly (typeof wide)['title'][], most: number) =>
    Math.min(
      most,
      Math.max(...parts.flatMap(({ widths }) => widths.map((one) => one ?? most))) +
        tile +
        NOTICE_SIDES,
    );

  const count = door.camera === 'opening' ? null : countWords(t, door);
  const reads = door.camera === 'ready' && door.list != null;
  const waits = reads && door.open == null;
  const hintWords = t('checkIn.scan.pointAtCode');
  const tells = door.list != null && (door.erased > 0 || offline != null);
  const erasedNotice = (
    <ErasedNotice count={Math.max(1, door.erased)} beside={turned} onGotIt={acts.gotIt} />
  );
  const notice = !tells ? null : door.erased > 0 ? erasedNotice : <OfflineNotice door={door} />;
  const event = ended ? null : (
    <EventNamed
      event={WEDDING}
      language={language}
      style={beside ? styles.named : [styles.named, styles.onDark]}
      testID="scan.event"
    />
  );
  const names = {
    title: t('checkIn.scan.title'),
    back: t('checkIn.title'),
    onBack: ended ? null : acts.back,
  };

  const bar = insets.top + CAMERA_TOP;
  const headTop = phone ? bar + FROM_BAR : insets.top + UPRIGHT_PLACE;
  const placeTop = beside ? (laid.place?.y ?? 0) : headTop + (phone ? (laid.place?.y ?? 0) : 0);
  const noticeTall = laid.notice?.height ?? 0;
  const reserved = door.erased > 0 ? noticeTall : (laid.reserve?.height ?? 0);
  /** What stands in for the scanner opens under no scan, so a tap on Got it cannot land on it: only a notice that is up keeps it down. */
  const kept = door.open != null ? reserved : tells ? noticeTall : 0;
  const regionEnd = insets.top + (laid.region?.height ?? 0);
  const hintTall = stacked ? (phone ? null : (laid.hint?.height ?? HINT)) : HINT;
  const finder = finderIn({
    layout,
    width: beside ? width - SIDE_COLUMN : width,
    height,
    insets,
    hint: hintTall,
    headEnd: stacked ? regionEnd : beside ? 0 : placeTop - HEAD_GAP,
    noticeEnd:
      stacked || beside || !tells
        ? null
        : (upright && door.erased === 0 ? insets.top + OFFLINE_TOP : placeTop) + noticeTall,
  });

  /** The erased-guest notice's place, held for it at its own height while it is not there. */
  const place = (tall: ReactNode) => (
    <View
      style={beside && (!tells ? styles.noPlace : door.open != null && styles.overResult)}
      onLayout={onLaid('place')}
      testID="scan.place"
      pointerEvents="box-none"
    >
      {tall != null && (
        <View onLayout={onLaid('notice')} testID="scan.notice">
          {tall}
        </View>
      )}
      {door.erased === 0 && door.list != null && (
        <View
          style={styles.reserve}
          onLayout={onLaid('reserve')}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID="scan.reserve"
        >
          {erasedNotice}
        </View>
      )}
    </View>
  );

  const stop = ended ? (
    <Stop glyph="info" title={t('eventsScreen.notFound')}>
      {door.ended != null && door.ended.unsynced > 0 && (
        <NoticeCard
          look="topaz"
          title={t('checkIn.unsynced', { count: door.ended.unsynced })}
          line={t('checkIn.unsyncedAsk')}
          testID="scan.unsynced"
        />
      )}
      <StopButton
        label={t('eventsScreen.backToEvents')}
        kind="tint"
        onPress={acts.leave}
        testID="scan.leave"
      />
    </Stop>
  ) : door.list == null ? (
    <Stop
      glyph="noList"
      title={t('checkIn.scan.noListTitle')}
      line={t('checkIn.scan.noListBody')}
    />
  ) : door.camera === 'refused' ? (
    <Stop
      glyph="camera"
      title={t('checkIn.scan.cameraOffTitle')}
      line={t('checkIn.scan.cameraOffBody')}
    >
      <StopButton
        label={t('checkIn.scan.openSettings')}
        kind="main"
        onPress={acts.settings}
        testID="scan.settings"
      />
      <StopButton
        label={t('checkIn.searchByName')}
        kind="tint"
        search
        onPress={acts.search}
        testID="scan.search"
      />
    </Stop>
  ) : null;
  const { open } = door;
  const party = partyOf(door, speech);
  const result = (most: number) =>
    open == null ? (
      stop != null && (
        <ResultCard
          key={`${layout}.${turned}`}
          stop
          most={most}
          noticed={tells}
          footScrolls={stacked}
        >
          {stop}
        </ResultCard>
      )
    ) : (
      <ResultCard
        key={`${layout}.${turned}.${open.scan}`}
        most={most}
        noticed={tells}
        footScrolls={stacked}
        stop={party == null}
        foot={
          <>
            {party == null && (
              <StopButton
                label={t('checkIn.searchByName')}
                kind="main"
                search
                onPress={acts.search}
                testID="scan.search"
              />
            )}
            <NextCode onNext={() => acts.next(open.scan)} />
          </>
        }
      >
        {party == null ? (
          <Stop glyph="slash" sentence title={t('checkIn.scan.notOnList')} />
        ) : (
          <PartyBody
            party={party}
            onCheckIn={(id) => acts.checkIn(open.scan, id)}
            onUndo={(id) => acts.undo(open.scan, id)}
          />
        )}
      </ResultCard>
    );

  const stackedCount = count != null && (
    <View style={styles.fits} onLayout={onLaid('count')}>
      <CountChip words={count} grows />
    </View>
  );
  const top = !stacked ? (
    <View style={[styles.top, { top: insets.top }]} pointerEvents="box-none">
      <CameraTop {...names} landscape={beside} />
    </View>
  ) : (
    <View
      style={[
        styles.top,
        {
          top: insets.top,
          paddingLeft: phone ? insets.left : 0,
          paddingRight: phone ? insets.right : 0,
          maxHeight: Math.min(
            headMost(height, insets, hintTall),
            phone && tells
              ? namesEnd +
                  (turned ? STACK_GAP : (laid.count?.height ?? 0) + 2 * STACK_GAP) +
                  noticeTall
              : Infinity,
          ),
        },
      ]}
      onLayout={onLaid('region')}
      pointerEvents="box-none"
      testID="scan.region"
    >
      {phone ? (
        <PhoneStackedTop
          {...names}
          count={turned || stackedCount === false ? null : stackedCount}
          strip={
            notice != null && (
              <View onLayout={onLaid('notice')} testID="scan.notice">
                {notice}
              </View>
            )
          }
          warning={
            <>
              {turned && stackedCount !== false && <View style={styles.chip}>{stackedCount}</View>}
              {event}
            </>
          }
          hint={waits ? <Hint words={hintWords} grows /> : null}
          onNamesBottom={setNamesEnd}
        />
      ) : (
        <StackedTop
          {...names}
          count={count != null && !beside && <CountChip words={count} grows />}
          strip={beside ? null : event}
          warning={beside ? null : notice}
        />
      )}
    </View>
  );

  const pane = (
    <>
      {reads && !ended && <Camera finder={finder} code={code} dimmed={open != null} />}
      {door.camera === 'opening' && stop == null && (
        <Opening finder={finder} words={scanWords(speech).opening} grows={stacked} />
      )}
      {top}
      {!beside && waits && hintTall != null && (
        <View
          style={[styles.hint, { top: finder.top + finder.side + FINDER_GAP }]}
          pointerEvents="none"
        >
          <View onLayout={onLaid('hint')}>
            <Hint words={hintWords} grows={stacked} />
          </View>
        </View>
      )}
      <View
        style={
          phone ? [styles.barEnd, { top: insets.top, right: 12 + insets.right }] : styles.cameraFoot
        }
        pointerEvents="box-none"
      >
        {control}
      </View>
    </>
  );
  const measured = (
    <>
      {wide.title.measure}
      {wide.line.measure}
      {wide.offline.measure}
      {wide.named.measure}
    </>
  );

  if (beside) {
    const shown = door.camera !== 'opening' && !ended;
    const room = height - SIDES;
    const pointHere = waits && <PointHere words={hintWords} />;

    return (
      <View style={styles.side} testID="scan.screen">
        <View style={styles.pane}>{pane}</View>
        <View style={[styles.column, { paddingTop: insets.top + COLUMN_TOP }]}>
          {stacked ? (
            <ScrollView
              style={styles.columnScroll}
              contentContainerStyle={styles.columnBody}
              alwaysBounceVertical={false}
              testID="scan.stackedUnder"
            >
              {notice}
              {event}
              {pointHere}
              {shown && <DoorCard door={door} />}
            </ScrollView>
          ) : (
            <>
              {event}
              {shown && <DoorCard door={door} />}
              {place(notice)}
              {pointHere}
            </>
          )}
          <View style={open != null && styles.atFoot}>
            {result(
              stacked && !ended
                ? Math.round((room - insets.top - COLUMN_TOP) * STACKED_RESULT)
                : open == null
                  ? room - Math.max(placeTop, insets.top + COLUMN_TOP)
                  : resultMost(layout, height, placeTop + reserved, SIDES),
            )}
          </View>
        </View>
      </View>
    );
  }

  const foot = phone ? 0 : UPRIGHT_FOOT;

  return (
    <View style={styles.screen} testID="scan.screen">
      {pane}
      {!stacked && phone && (
        <View style={[styles.head, { top: headTop }]} pointerEvents="box-none">
          {event}
          {count != null && (
            <View style={styles.chip}>
              <CountChip words={count} />
            </View>
          )}
          {!ended && place(notice)}
        </View>
      )}
      {!stacked && upright && !ended && (
        <>
          <View style={[styles.eventAt, { top: bar + EVENT_UNDER_BAR }]}>{event}</View>
          {count != null && (
            <View style={[styles.countAt, { top: insets.top + UPRIGHT_HEAD_TOP }]}>
              <CountChip words={count} />
            </View>
          )}
          {tells && door.erased === 0 && (
            <View
              style={[
                styles.countAt,
                {
                  top: insets.top + OFFLINE_TOP,
                  width: noticeWide(
                    [wide.offline],
                    width - 2 * SIDES - (wide.named.widths[0] ?? 0) - NAMED_CLEAR,
                  ),
                },
              ]}
              onLayout={onLaid('notice')}
              testID="scan.notice"
            >
              {notice}
            </View>
          )}
          <View
            style={[
              styles.eventAt,
              { top: placeTop, width: noticeWide([wide.title, wide.line], width - 2 * SIDES) },
            ]}
            pointerEvents="box-none"
          >
            {place(door.erased > 0 ? notice : null)}
          </View>
        </>
      )}
      <View
        style={[styles.resultAt, upright && styles.resultUpright]}
        pointerEvents="box-none"
        testID="scan.resultAt"
      >
        {result(
          resultMost(layout, height, ended ? bar : stacked ? regionEnd : placeTop + kept, foot),
        )}
      </View>
      {measured}
    </View>
  );
}

const FROM_BAR = 2;
const EVENT_UNDER_BAR = 4;
const UPRIGHT_PLACE = CAMERA_TOP + 36;
const OFFLINE_TOP = UPRIGHT_HEAD_TOP + HINT + HEAD_GAP;
const NAMED_CLEAR = 24;
const STACK_GAP = tokens.spaceMd;
const COLUMN_TOP = 22;
const STACKED_RESULT = 0.6;

/** What to do next, in the column beside a camera with nothing read yet. */
function PointHere({ words }: { words: string }) {
  const disc = useMarkSize(64);
  const mark = useMarkSize(28);

  return (
    <HeardAsOne said={words} style={styles.pointHere} testID="scan.pointHere">
      <View style={[styles.disc, { width: disc, height: disc, borderRadius: disc / 2 }]}>
        <Mark name="camera" size={mark} ink={tokens.colorAccent} weight={2} />
      </View>
      <WholeLine size={17} centred accessible={false} style={styles.pointWords}>
        {words}
      </WholeLine>
    </HeardAsOne>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.colorDarkInset },
  side: { flex: 1, flexDirection: 'row', backgroundColor: tokens.colorDark },
  pane: { flex: 1, overflow: 'hidden', backgroundColor: tokens.colorDarkInset },
  column: {
    width: SIDE_COLUMN,
    gap: COLUMN_GAP,
    paddingHorizontal: SIDES,
    paddingBottom: SIDES,
    borderTopLeftRadius: 24,
    backgroundColor: LOOK.page,
  },
  columnScroll: { flexGrow: 0, flexShrink: 1 },
  columnBody: { gap: COLUMN_GAP },
  atFoot: { marginTop: 'auto' },
  top: { position: 'absolute', left: 0, right: 0 },
  fits: { flexShrink: 1 },
  named: { paddingHorizontal: 4, fontWeight: '600' },
  onDark: { color: 'rgba(255,255,255,0.92)' },
  head: { position: 'absolute', left: SIDES, right: SIDES, gap: HEAD_GAP },
  chip: { flexDirection: 'row' },
  eventAt: { position: 'absolute', left: SIDES },
  countAt: { position: 'absolute', right: SIDES },
  reserve: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  noPlace: { marginBottom: -COLUMN_GAP },
  overResult: { marginBottom: UNDER_PLACE.landscape - COLUMN_GAP },
  hint: { position: 'absolute', left: SIDES, right: SIDES, alignItems: 'center' },
  barEnd: {
    position: 'absolute',
    height: CAMERA_TOP,
    justifyContent: 'center',
  },
  cameraFoot: { position: 'absolute', left: SIDES, bottom: SIDES },
  resultAt: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  resultUpright: { bottom: UPRIGHT_FOOT, alignItems: 'center', paddingHorizontal: SIDES },
  pointHere: { alignItems: 'center', gap: 16, paddingTop: 56, paddingBottom: 40 },
  pointWords: { maxWidth: 340, alignSelf: 'stretch', marginHorizontal: 'auto' },
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
});
