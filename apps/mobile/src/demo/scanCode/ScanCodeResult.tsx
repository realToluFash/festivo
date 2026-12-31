import { type ReactNode, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DoorGlyph, MarkSlot } from '../../components/ReplyMark.tsx';
import { breakableName } from '../../kit/nameBreaks.ts';
import type { CoverLayout } from '../../components/TodayCover.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { WideButton } from '../addingGuests/AddingGuestsParts.tsx';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { LOOK, type Sizes, useBarFlash } from '../coverEditor/CoverEditorKit.tsx';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { HeardAsOne } from '../HeardAsOne.tsx';
import {
  Hairline,
  JewelDisc,
  Mark,
  type StageGlyph,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { WholeLine, Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import type { Party, PartyRow } from './scanCodeRows.ts';
import { crowdsName } from './scanCodeRoom.ts';
import { scanWords } from './scanCodeWords.ts';

const CARD_WIDE = 540;
/** A card shorter than this scrolls whole: its foot would leave the party a line or two. */
const FOOT_STAYS_FROM = 240;
const FROM_TOP = 2;

/** The white card a scan opens, or what stands in for the scanner: all of it over its foot scrolls, in the height it is given. Made shorter for a notice it stays so, or its actions would come up where Got it stood. */
export function ResultCard({
  most,
  noticed,
  foot,
  footScrolls,
  stop = false,
  children,
}: {
  most: number;
  /** A notice is up over the camera. */
  noticed: boolean;
  foot?: ReactNode;
  /** Where a foot that stays would leave no room for what it is about. */
  footScrolls: boolean;
  stop?: boolean;
  children: ReactNode;
}) {
  const layout = useShellLayout();
  const { bottom, left, right } = useSafeAreaInsets();
  const [least, setLeast] = useState(most);
  const [held, setHeld] = useState(noticed);
  if (noticed && !held) setHeld(true);
  if (most < least || (!held && most > least)) setLeast(most);
  const whole = footScrolls || least < FOOT_STAYS_FROM;
  const [body, setBody] = useState({ room: 0, tall: 0, at: 0 });
  const scroll = useRef<ScrollViewInstance>(null);
  const { measured } = useBarFlash(scroll, useRef<Sizes>({ box: 0, content: 0 }));
  const more = body.tall - body.room - body.at > FROM_TOP;
  const end =
    layout === 'phone'
      ? { paddingBottom: Math.max(bottom, 20), paddingLeft: 20 + left, paddingRight: 20 + right }
      : null;

  return (
    <View
      style={[
        styles.card,
        CARD[layout],
        end,
        stop && layout === 'landscape' && styles.stopBeside,
        { maxHeight: least },
      ]}
      testID="scan.result"
    >
      <View style={styles.scrollRoom}>
        <ScrollView
          ref={scroll}
          style={styles.scroll}
          contentContainerStyle={styles.body}
          alwaysBounceVertical={false}
          scrollEventThrottle={16}
          onLayout={({ nativeEvent: { layout: at } }) => {
            setBody((was) => ({ ...was, room: at.height }));
            measured({ box: at.height });
          }}
          onContentSizeChange={(_, tall) => {
            setBody((was) => ({ ...was, tall }));
            measured({ content: tall });
          }}
          onScroll={({ nativeEvent: { contentOffset } }) =>
            setBody((was) => ({ ...was, at: contentOffset.y }))
          }
          testID="scan.result.body"
        >
          {children}
          {whole && foot}
        </ScrollView>
        <MoreFade on="card" shown={more} />
      </View>
      {!whole && foot}
    </View>
  );
}

/** The next code takes a press of its own, whatever else the result offers. */
export function NextCode({ onNext }: { onNext: () => void }) {
  const { t } = useSpeech();
  const wide = useWideButton();

  return (
    <WideButton
      label={t('checkIn.scan.next')}
      kind="tint"
      style={wide}
      onPress={onNext}
      testID="scan.next"
    />
  );
}

function useWideButton() {
  return useShellLayout() === 'phone' ? styles.wideOnPhone : null;
}

export function PartyBody({
  party,
  onCheckIn,
  onUndo,
}: {
  party: Party;
  onCheckIn: (id: string) => void;
  onUndo: (id: string) => void;
}) {
  const speech = useSpeech();
  const words = scanWords(speech);
  const stacked = useStacked();
  const scale = useTextScale();
  const [wide, setWide] = useState({ row: 0, action: 0 });

  return (
    <>
      <View
        onLayout={({ nativeEvent: { layout } }) =>
          setWide((was) => (was.row === layout.width ? was : { ...was, row: layout.width }))
        }
      >
        {party.rows.map((row, at) => (
          <View key={row.id} testID={`scan.person.${row.id}`}>
            {at > 0 && <Hairline inset={ROW_IN + NAME_IN} />}
            <PersonRow
              row={row}
              room={Math.max(0, wide.row - NAME_IN - (row.companion ? ROW_IN : 0))}
              under={
                stacked || crowdsName(wide, NAME_IN + GAP + (row.companion ? ROW_IN : 0), scale)
              }
              onCheckIn={() => onCheckIn(row.id)}
              onUndo={() => onUndo(row.id)}
              onActionWide={(action) =>
                setWide((was) => (was.action === action ? was : { ...was, action }))
              }
            />
          </View>
        ))}
      </View>
      {party.nothingNew && (
        <NoticeCard look="sapphire" title={words.nothingNew} testID="scan.nothingNew" />
      )}
      {party.refused && (
        <NoticeCard
          look="topaz"
          title={words.refused}
          line={words.closedThen}
          testID="scan.refused"
        />
      )}
    </>
  );
}

const ROW_IN = 24;
const SLOT = 28;
const GAP = 12;
const NAME_IN = SLOT + GAP;

const HOST = { name: 20, weight: 'bold', seat: 15, line: 15, mark: 24 } as const;
const COMPANION = { name: 17, weight: 'regular', seat: 14, line: 14, mark: 22 } as const;

function PersonRow({
  row,
  room,
  under,
  onCheckIn,
  onUndo,
  onActionWide,
}: {
  row: PartyRow;
  room: number;
  /** Check in on a line of its own, where the name would have too little room beside it. */
  under: boolean;
  onCheckIn: () => void;
  onUndo: () => void;
  onActionWide: (width: number) => void;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const look = row.companion ? COMPANION : HOST;
  const acts = row.checksIn || row.arrivedAt != null;
  const action = acts && (
    <RowAction
      row={row}
      room={room}
      under={under}
      onCheckIn={onCheckIn}
      onWide={onActionWide}
      testID={`scan.act.${row.id}`}
    />
  );

  return (
    <View style={[styles.row, row.companion && styles.companion]}>
      <View style={styles.across}>
        <View style={styles.markAndName}>
          <View style={styles.slot}>
            {row.mark === 'arrived' && <ArrivedMark side={look.mark} />}
            {row.mark != null && row.mark !== 'arrived' && (
              <MarkSlot kind={row.mark} side={look.mark} />
            )}
          </View>
          <HeardAsOne
            said={[row.name, row.seat, row.line].filter(Boolean).join(', ')}
            place={styles.name}
            style={styles.nameLines}
          >
            <Wording size={look.name} weight={look.weight}>
              {breakableName(row.name)}
            </Wording>
            {row.seat != null && (
              <Wording size={look.seat} line={1.4} weight="semibold" figures>
                {row.seat}
              </Wording>
            )}
          </HeardAsOne>
        </View>
        {!under && action}
      </View>
      <View style={styles.lines}>
        {under && acts && <View style={styles.actionUnder}>{action}</View>}
        <View importantForAccessibility="no-hide-descendants">
          <Wording size={look.line} line={1.4} ink={tokens.colorInkSecondary} figures>
            {row.line}
          </Wording>
        </View>
        {acts && (
          <View style={styles.undoLine}>
            {row.arrivedAt != null && (
              <Pressable
                onPress={onUndo}
                hitSlop={{ top: 7, bottom: 7, right: 12 }}
                style={({ pressed }) => [styles.undo, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={t('checkIn.undoFor', { name: row.name })}
                testID={`scan.undo.${row.id}`}
              >
                <Words size={15} line={1.2} weight="semibold">
                  {t('checkIn.undo')}
                </Words>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

/** Green in every scheme, as the tick beside Arrived is. */
function ArrivedMark({ side }: { side: number }) {
  const box = { width: side, height: side, borderRadius: Math.round(side * 0.25) };

  return (
    <View
      style={[styles.door, box]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="scan.mark.arrived"
    >
      <DoorGlyph side={Math.round(side * 0.67)} ink={tokens.colorInkOnDark} />
    </View>
  );
}

/** Check in, and once pressed the arrival in the button's own box, taller only where its two lines are: it takes no press, so a second tap finds nothing. */
function RowAction({
  row,
  room,
  under,
  onCheckIn,
  onWide,
  testID,
}: {
  row: PartyRow;
  /** The width the button may take. Unseen, it is measured in it and not in the arrival's, where its words would wrap. */
  room: number;
  under: boolean;
  onCheckIn: () => void;
  onWide: (width: number) => void;
  testID: string;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const words = scanWords(speech);
  const phone = useShellLayout() === 'phone';
  const tick = useMarkSize(16);
  const arrived = row.arrivedAt != null;
  const [box, setBox] = useState({ minWidth: 0, minHeight: 0 });

  return (
    <View style={[styles.action, arrived && box]} testID={testID}>
      <View
        style={arrived && [styles.unseen, room > 0 && { width: room }]}
        pointerEvents={arrived ? 'none' : 'auto'}
        accessibilityElementsHidden={arrived}
        importantForAccessibility={arrived ? 'no-hide-descendants' : 'auto'}
      >
        <View
          style={styles.hugs}
          onLayout={({ nativeEvent: { layout } }) => {
            setBox({ minWidth: layout.width, minHeight: layout.height });
            onWide(layout.width);
          }}
        >
          <WideButton
            label={words.checkIn}
            spoken={words.checkInFor(row.name)}
            kind={row.companion ? 'tint' : 'main'}
            glyph="door"
            hugs
            disabled={arrived}
            style={phone ? styles.checkOnPhone : styles.checkOnPad}
            onPress={onCheckIn}
            testID={`scan.checkIn.${row.id}`}
          />
        </View>
      </View>
      {arrived && (
        <HeardAsOne
          said={t('checkIn.arrivedAt', { time: row.arrivedAt })}
          place={styles.fills}
          style={[styles.arrived, under && styles.arrivedUnder]}
          testID={`scan.arrived.${row.id}`}
        >
          <View style={styles.arrivedWord}>
            <Mark name="tick" size={tick} ink={BOARD.colorDone} weight={3} />
            <Words size={15} line={1.2} weight="semibold">
              {t('checkIn.arrived')}
            </Words>
          </View>
          <Words size={13} line={1.2} weight="medium" ink={tokens.colorInkSecondary} figures>
            {row.arrivedAt ?? ''}
          </Words>
        </HeardAsOne>
      )}
    </View>
  );
}

export function Stop({
  glyph,
  title,
  sentence = false,
  line,
  children,
}: {
  glyph: StageGlyph | 'noList';
  title: string;
  sentence?: boolean;
  line?: string;
  children?: ReactNode;
}) {
  const disc = useMarkSize(64);
  const mark = useMarkSize(28);

  return (
    <View style={styles.stop}>
      {glyph === 'noList' ? (
        <View style={styles.centred}>
          <JewelDisc jewel="topaz" glyph="failed" size={64} glyphSize={28} weight={2.2} />
        </View>
      ) : (
        <View style={[styles.disc, { width: disc, height: disc, borderRadius: disc / 2 }]}>
          <Mark name={glyph} size={mark} ink={tokens.colorAccent} weight={2} />
        </View>
      )}
      {sentence ? (
        <WholeLine size={17} line={1.45} weight="semibold" centred>
          {title}
        </WholeLine>
      ) : (
        <WholeLine size={20} line={1.25} weight="bold" centred heading>
          {title}
        </WholeLine>
      )}
      {line != null && (
        <WholeLine size={15} line={1.45} ink={tokens.colorInkSecondary} centred>
          {line}
        </WholeLine>
      )}
      {children}
    </View>
  );
}

export function StopButton({
  label,
  kind,
  search = false,
  onPress,
  testID,
}: {
  label: string;
  kind: 'main' | 'tint';
  search?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const wide = useWideButton();

  return (
    <WideButton
      label={label}
      kind={kind}
      {...(search && { glyph: 'search' as const })}
      style={wide}
      onPress={onPress}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  card: { flexShrink: 1, gap: 14, backgroundColor: tokens.colorCard },
  scrollRoom: { flexShrink: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { gap: 14 },
  stopBeside: { paddingTop: 18, paddingBottom: 18 },
  wideOnPhone: { minHeight: 52, borderRadius: 26 },
  row: { minHeight: 64, paddingVertical: 10 },
  companion: { paddingLeft: ROW_IN },
  across: { flexDirection: 'row', alignItems: 'center', gap: GAP },
  markAndName: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: GAP },
  slot: { width: SLOT, paddingTop: 1 },
  name: { flex: 1, minWidth: 0 },
  nameLines: { gap: 2 },
  lines: { paddingLeft: NAME_IN, marginTop: 2, gap: 2 },
  action: { flexShrink: 0 },
  actionUnder: { flexDirection: 'row', marginTop: 8, marginBottom: 6 },
  hugs: { alignSelf: 'flex-start' },
  unseen: { position: 'absolute', left: 0, top: 0, opacity: 0 },
  checkOnPhone: { minHeight: 52, borderRadius: 26, paddingHorizontal: 14, gap: 6 },
  checkOnPad: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, gap: 6 },
  fills: { flexGrow: 1 },
  arrived: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  arrivedUnder: { alignItems: 'flex-start' },
  arrivedWord: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  undoLine: { minHeight: 30, justifyContent: 'center' },
  undo: { alignSelf: 'flex-start', minHeight: 30, justifyContent: 'center' },
  pressed: { opacity: tokens.opacityPressed },
  door: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BOARD.colorDone,
  },
  stop: { gap: 14 },
  centred: { alignSelf: 'center' },
  disc: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
});

const CARD: Record<CoverLayout, object> = StyleSheet.create({
  phone: {
    paddingTop: 22,
    paddingHorizontal: 20,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    boxShadow: '0 -12px 40px rgba(20,22,28,0.2)',
  },
  portrait: {
    width: CARD_WIDE,
    maxWidth: '100%',
    paddingTop: 22,
    paddingHorizontal: 20,
    paddingBottom: 20,
    borderRadius: 28,
    boxShadow: BOARD.shadowToast,
  },
  landscape: {
    paddingTop: 6,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: LOOK.radiusCard,
    boxShadow: LOOK.raised,
  },
});
