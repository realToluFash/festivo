import {
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useContext,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  type LayoutChangeEvent,
  StyleSheet,
  type TextLayoutEvent,
  View,
  type ViewInstance,
} from 'react-native';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { type LayoutKind } from '../layout/classify.ts';
import { titleSize } from '../layout/textSize.ts';
import {
  actionsUnder,
  brokeOn,
  statusFits,
  titleRoomBeside,
  titleRowKey,
} from '../layout/titleFit.ts';
import { tokens } from '../theme/tokens.ts';
import { BellInPane, PaneBell, usePaneAssistant } from './BellButton.tsx';
import { ExportButton } from './GuestExport.tsx';
import { HeaderRow } from './HeaderRow.tsx';
import { type TextHandle, TitleCap } from './Text.tsx';
import { BodyTitle, MeasuredWords, PageTitleDrawn, usePageTitleDrawn } from './Title.tsx';
import { TopPrimary, usePrimaryLabel } from './TopPrimary.tsx';
import { COLUMN_TITLE, PAGE_TITLE, columnTitle, pageTitle } from './topTitle.ts';

/** Export's and the +'s room with no list for them: Sunk shapes until it is read, unseen where it is empty or failed. */
export type HeldActions = 'sunk' | 'unseen' | null;

export interface ExportAction {
  onPress: () => void;
  offline: boolean;
  ref?: Ref<ViewInstance>;
}

/** Guests' title row as `/demo/guests` draws it: the title whole, stepping down from its slot's width, then Export, the + and on its side the bell; where the title at its default size has no room beside them, or broke there all the same, Export, the + and Assistant go together to a row under it, the bell staying on the title's row (sc-51444, sc-67659, sc-68417, sc-3983). Refreshing… is placed last, in the room they leave: on a tablet's title row where it fits, else on its own line under the heading (sc-71821). */
export function GuestsHeading({
  kind,
  titleRef,
  refreshing,
  exports: listExports,
  onAdd: listAdd,
  held = null,
  addRef,
}: {
  kind: LayoutKind;
  titleRef: RefObject<TextHandle | null>;
  /** Refreshing… while it shows and is the heading's to place: on a phone, only where it had no room beside Back. */
  refreshing: ReactNode;
  exports: ExportAction | null;
  onAdd: (() => void) | null;
  /** Export and the + hold their room, neither pressed nor read out, while there is no list for them. */
  held?: HeldActions;
  addRef: Ref<ViewInstance>;
}) {
  const { t } = useTranslation();
  const phone = kind === 'phone';
  const title = t('eventNav.guests');
  const size = kind === 'tabletLandscape' ? COLUMN_TITLE : PAGE_TITLE;
  const style = kind === 'tabletLandscape' ? columnTitle : pageTitle;
  const rowStyle = [styles.row, phone && styles.phoneRow];
  const bell = useContext(BellInPane);
  const pane = usePaneAssistant();
  const drawsActions = held !== 'unseen' || pane != null;
  const exports = drawsActions ? listExports : null;
  const onAdd = drawsActions ? listAdd : null;
  const label = usePrimaryLabel({
    title,
    size,
    style,
    label: onAdd != null ? t('guestList.addGuest') : undefined,
    gap: tokens.spaceMd,
    labelled: !phone,
  });
  const [assistantWidth, setAssistantWidth] = useState(0);
  // With the assistant on, Assistant ends the row with the bell and counts in its fit (sc-3983, Decided 13 Dec).
  const ends = !bell
    ? 0
    : pane == null
      ? tokens.sizeHit
      : tokens.sizeHit + tokens.spaceSm + assistantWidth;
  const { fontScale } = useWindowDimensions();
  const [room, setRoom] = useState(0);
  const [slot, setSlot] = useState(0);
  const [titleWidth, setTitleWidth] = useState(0);
  const [exportWidth, setExportWidth] = useState(0);
  const [exportWidest, setExportWidest] = useState(0);
  const [plusWidth, setPlusWidth] = useState(0);
  const [statusWidth, setStatusWidth] = useState(0);
  const [titleDrawn, setTitleDrawn] = useState(0);
  const pageDrawn = usePageTitleDrawn();
  const drawn = useRef(0);
  const [broke, setBroke] = useState<string | null>(null);
  const rowKey = titleRowKey({ room, title, fontScale });
  const under =
    broke === rowKey ||
    actionsUnder({
      room,
      title: titleWidth,
      extra: exports == null ? 0 : exportWidest || exportWidth,
      plus: onAdd == null ? 0 : tokens.sizeHit,
      bell: ends,
      gap: tokens.spaceMd,
    });
  const onRow =
    refreshing != null &&
    !phone &&
    !under &&
    statusFits({
      room,
      lead: titleDrawn,
      ends: [
        ...(exports == null ? [] : [exportWidth]),
        ...(onAdd == null ? [] : [plusWidth]),
        ...(bell ? [ends] : []),
      ],
      status: statusWidth,
      gap: tokens.spaceMd,
    });
  const titleRoom = titleRoomBeside({
    slot,
    extra: exports == null || under ? 0 : exportWidth,
    widest: exportWidest,
  });
  // On its side, with Export and the + under it, the title keeps its default size and so caps the card and the sidebar there (sc-67659).
  const keepsDefault = kind === 'tabletLandscape' && under;
  const onDrawn = useCallback(
    (next: number) => {
      drawn.current = next;
      pageDrawn?.(next);
    },
    [pageDrawn],
  );
  const onTitleLines = (event: TextLayoutEvent) => {
    const start = titleSize(size, fontScale);
    const { lines } = event.nativeEvent;
    setTitleDrawn(Math.ceil(Math.max(0, ...lines.map((line) => line.width))));
    setBroke((was) =>
      brokeOn({
        broke: was,
        row: rowKey,
        under,
        lines,
        drawn: drawn.current || start,
        start,
        size,
        slot: titleRoom,
        title: titleWidth,
      }),
    );
  };
  const widthOf = (set: (width: number) => void) => (event: LayoutChangeEvent) =>
    set(Math.ceil(event.nativeEvent.layout.width));

  const heading = (
    <View
      style={styles.fill}
      onLayout={(event) => {
        label.onSlot(event);
        setSlot(Math.floor(event.nativeEvent.layout.width));
      }}
    >
      {label.measure}
      <PageTitleDrawn.Provider value={onDrawn}>
        <BodyTitle
          size={size}
          accessibilityRole="header"
          ref={titleRef}
          style={style}
          line={phone ? 1.12 : undefined}
          room={titleRoom}
          grows={!keepsDefault}
          onTextLayout={onTitleLines}
        >
          {title}
        </BodyTitle>
      </PageTitleDrawn.Provider>
    </View>
  );
  const measure = refreshing != null && (
    <View
      style={styles.measure}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View onLayout={widthOf(setStatusWidth)}>{refreshing}</View>
    </View>
  );
  const widest = exports != null && (
    <View
      style={styles.measure}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <TitleCap.Provider value={titleSize(size, fontScale)}>
        <View onLayout={widthOf(setExportWidest)}>
          <ExportButton kind={kind} offline={exports.offline} onPress={exports.onPress} measured />
        </View>
      </TitleCap.Provider>
    </View>
  );
  const ownLine = refreshing != null && !onRow && (
    <View style={styles.line} testID="guests.refreshingLine">
      {refreshing}
    </View>
  );
  const actions = (
    <>
      {exports != null && (
        <View
          {...(held != null && waiting)}
          style={[under && styles.shrink, held === 'sunk' && styles.sunk]}
          onLayout={widthOf(setExportWidth)}
        >
          <View style={held != null && styles.unseen}>
            <ExportButton {...exports} kind={kind} focusable={held == null} />
          </View>
        </View>
      )}
      {onAdd != null && (
        <View
          {...(held != null && waiting)}
          style={held === 'sunk' && styles.sunk}
          onLayout={widthOf(setPlusWidth)}
        >
          <View style={held != null && styles.unseen}>
            <TopPrimary
              ref={addRef}
              label={t('guestList.addGuest')}
              onPress={onAdd}
              wide={label.wide && !under}
              focusable={held == null}
              testID="guests.add"
            />
          </View>
        </View>
      )}
    </>
  );

  const assistant = pane != null && (
    <View
      style={under && kind === 'tabletLandscape' && styles.atEnd}
      onLayout={widthOf(setAssistantWidth)}
    >
      {pane.assistant}
    </View>
  );
  const rowEnd =
    pane == null ? (
      <PaneBell />
    ) : (
      <View style={styles.ends}>
        {assistant}
        {pane.bell}
      </View>
    );

  return (
    <HeaderRow
      style={(under || ownLine) && styles.stack}
      onLayout={widthOf(setRoom)}
      testID="guests.titleRow"
    >
      <MeasuredWords
        words={[title]}
        size={size}
        weight="bold"
        style={style}
        maxFontSizeMultiplier={1}
        onWidth={(_, width) => setTitleWidth(Math.ceil(width))}
      />
      {measure}
      {widest}
      {under ? (
        <>
          <View style={rowStyle}>
            {heading}
            {pane == null ? <PaneBell /> : pane.bell}
          </View>
          <View style={[styles.actions, pane != null && styles.wrap]} testID="guests.actionsRow">
            {actions}
            {assistant}
          </View>
        </>
      ) : (
        <View style={rowStyle}>
          {heading}
          {onRow && refreshing}
          {actions}
          {rowEnd}
        </View>
      )}
      {ownLine}
    </HeaderRow>
  );
}

const waiting = {
  pointerEvents: 'none',
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

const styles = StyleSheet.create({
  sunk: { borderRadius: tokens.radiusPill, backgroundColor: tokens.colorNeutralFill },
  unseen: { opacity: 0 },
  atEnd: { marginLeft: 'auto' },
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  phoneRow: { minHeight: tokens.sizeHitPhonePrimary },
  stack: { gap: tokens.spaceSm },
  actions: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  wrap: { flexWrap: 'wrap' },
  ends: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  measure: { position: 'absolute', opacity: 0 },
  line: { flexDirection: 'row' },
});
