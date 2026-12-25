import { Fragment, type RefObject, useContext, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Circle } from 'react-native-svg';

import { Initials } from '../../components/Initials.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { Pill } from '../../components/SettingsParts.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { Sheet } from '../../components/Sheet.tsx';
import { TextAction, TurningMark } from '../../components/SummaryRows.tsx';
import { RadioMark } from '../../components/RadioMark.tsx';
import { Text, TitleCap } from '../../components/Text.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import { countryName } from '../../kit/createWalk.ts';
import { breakableName } from '../../kit/nameBreaks.ts';
import { LIST_GAP, onePerLine } from '../../kit/seatingListColumns.ts';
import { capUnderTitle } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { type Action, LIST_EMPTY } from './SeatingActs.ts';
import {
  CARD_DRAWING_H,
  CARD_DRAWING_W,
  CARD_GAP,
  CARD_RING_STEP,
  CARD_ROOM,
  CARD_ROOM_TOP,
  CARD_W,
  CHAIR_R,
  PILL_H,
  PILL_STEP,
  PILL_W,
  cardPillLeft,
  cardPillTop,
  cardRingReach,
  cardScale,
  chairPillAt,
  chairPoints,
  chairTarget,
  detailOf,
  filled,
  free,
  turn,
  usable,
} from './SeatingGeometry.ts';
import {
  type Choice,
  DOCS,
  type Doc,
  FILES,
  type FileKind,
  type ListTab,
  type Seating,
  accName,
  cardMarks,
  cardChairTargets,
  chairMarks,
  chairChosenWords,
  chairWord,
  choicesOn,
  editable,
  hexOf,
  isPickedChair,
  litNow,
  listed,
  seatedWords,
  ofWords,
  onChair,
  partyOf,
  partySize,
  partyWho,
  seatable,
  sectionName,
  sectionOf,
  sheetPaper,
} from './SeatingModel.ts';
import {
  Notice,
  SeatIcon,
  Segments,
  ShapeTile,
  SheetTitle,
  StateMark,
  markOf,
  Swatch,
  useSeatingFrameWords,
} from './SeatingParts.tsx';
import { AccessRequests } from './SeatingRequests.tsx';
import {
  LIST_TILE,
  ListCells,
  useListColumns,
} from '../../components/seating/SeatingListColumns.tsx';
import { RevealContext, Revealed, useReveal } from '../../components/seating/SeatingReveal.tsx';
import { RoomDrawing } from './SeatingRoom.tsx';
import { type SeatingFrameWords, sectionIn } from './seatingFrameWords.ts';
import { useAssistant } from '../assistant/AssistantState.tsx';
import { formOf } from '../assistant/assistantModel.ts';
import { SP, proposedIn, proposedLine, proposedName } from '../assistant/seatProposal.ts';
import { type Item, ORG } from './SeatingSample.ts';
import { VIEWS_HEIGHT } from './SeatingTokens.ts';
import { CHAIR_ROW, type ChairWidths, SEAT_LABEL, chairLayout } from './seatingValueRoom.ts';
import { W, say } from './SeatingWords.ts';

type Go = (action: Action) => void;

function sectionOrder(m: Seating, it: Item): number {
  const i = m.sections.findIndex((s) => s.key === it.sec);
  return i < 0 ? m.sections.length : i;
}

/** The Tables view (sc-4013): a card per table by section then name, each its chairs in order, not to scale; a tap chooses or seats. */
export function TablesView({ m, go, top }: { m: Seating; go: Go; top: number }) {
  const lit = litNow(m);
  const its = m.items
    .filter((it) => m.tableFilter == null || it.sec === m.tableFilter)
    .sort(
      (a, b) =>
        sectionOrder(m, a) - sectionOrder(m, b) ||
        a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
  return (
    <ScrollView nestedScrollEnabled contentContainerStyle={[styles.views, { paddingTop: top }]}>
      <View style={styles.chips}>
        <SectionChip
          label={W.allSections}
          on={m.tableFilter == null}
          onPress={() => go({ type: 'tableFilter', key: null })}
        />
        {m.sections.map((s) => (
          <SectionChip
            key={s.key}
            label={s.name}
            hex={hexOf(s.colour)}
            on={m.tableFilter === s.key}
            onPress={() => go({ type: 'tableFilter', key: s.key })}
          />
        ))}
      </View>
      <View style={styles.cards}>
        {its.map((it) => (
          <TableCard
            key={it.id}
            m={m}
            it={it}
            lit={lit.includes(it.id) || m.chosen === it.id}
            onPress={() => go({ type: 'tapItem', id: it.id })}
            onChair={(chair) => go({ type: 'tapChair', id: it.id, chair })}
          />
        ))}
      </View>
    </ScrollView>
  );
}

function SectionChip({
  label,
  hex,
  on,
  onPress,
}: {
  label: string;
  hex?: string;
  on: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
      testID={`seating.tables.${label}`}
    >
      {hex != null && <Swatch hex={hex} side={12} />}
      <Text size={13} weight="semibold" accessible={false} style={on ? styles.onDark : undefined}>
        {label}
      </Text>
    </Pressable>
  );
}

function TableCard({
  m,
  it,
  lit,
  onPress,
  onChair,
}: {
  m: Seating;
  it: Item;
  lit: boolean;
  onPress: () => void;
  onChair: (chair: number) => void;
}) {
  const w = CARD_DRAWING_W;
  const h = CARD_DRAWING_H;
  const s = cardScale(it);
  const sec = sectionOf(m, it.sec);
  const choices = choicesOn(m, it.id);
  const marks = cardMarks(choices);
  const [drawnAt, setDrawnAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <View style={styles.cardRoom}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.card, lit && styles.cardLit, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityState={{ selected: lit }}
        accessibilityLabel={[
          accName(m, it),
          ...it.chairs.flatMap((chair, i) =>
            chair.state === 'empty' && chair.proposed != null
              ? [proposedName(i + 1, chair.proposed, it.name)]
              : [],
          ),
        ].join('. ')}
        testID={`seating.card.${it.id}`}
      >
        <View style={styles.cardHead}>
          <Text size={16} weight="bold" accessible={false} style={styles.grow}>
            {it.name}
          </Text>
          <Text size={14} weight="semibold" accessible={false} style={styles.figures}>
            {ofWords(it)}
          </Text>
        </View>
        <View style={styles.cardSection}>
          <Swatch hex={sec == null ? null : hexOf(sec.colour)} side={12} />
          <Text size={13} weight="semibold" accessible={false}>
            {sectionName(m, it)}
          </Text>
        </View>
        <ProposedLine it={it} />
        <View
          style={{ width: w, height: h }}
          onLayout={(e) => setDrawnAt({ x: e.nativeEvent.layout.x, y: e.nativeEvent.layout.y })}
        >
          <RoomDrawing
            m={{ ...m, wallAt: null }}
            v={{ s, ox: w / 2 - it.x * s, oy: h / 2 - it.y * s }}
            width={w}
            height={h}
            items={[{ ...it, name: '' }]}
            looks={{}}
            grid={false}
            floor={false}
          />
          {detailOf(s) !== 'out' && <SeatRings it={it} s={s} w={w} h={h} choices={choices} />}
        </View>
      </Pressable>
      {drawnAt != null &&
        cardChairTargets(m, it).map(({ chair, mine }) => {
          const target = chairTarget(it, chair, s);
          return (
            <Pressable
              key={chair}
              onPress={() => onChair(chair)}
              accessibilityElementsHidden={mine}
              importantForAccessibility={mine ? 'no-hide-descendants' : 'yes'}
              accessibilityRole={mine ? undefined : 'button'}
              accessibilityLabel={
                mine ? undefined : `${it.name}, ${say.chairName(chair + 1, chairWord(it, chair))}`
              }
              style={{
                position: 'absolute',
                left: drawnAt.x + w / 2 + target.x - target.side / 2,
                top: drawnAt.y + h / 2 + target.y - target.side / 2,
                width: target.side,
                height: target.side,
              }}
              testID={`seating.card.${it.id}.chair.${chair}`}
            />
          );
        })}
      {marks.rings.map((one, k) => (
        <CardRing
          key={k}
          k={k}
          who={one.who}
          more={k === marks.rings.length - 1 ? marks.more : 0}
        />
      ))}
    </View>
  );
}

const CARD_RADIUS = tokens.spaceXxl;

/** A colleague's ring about a card (sc-60717): 2 px of the card's white, then 3 px of their colour, each later chooser 5 px further out, their initials on a pill at the ring's top left, stepped right so no pill covers another. */
function CardRing({ k, who, more }: { k: number; who: Choice['who']; more: number }) {
  const out = cardRingReach(k);
  return (
    <>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.ring,
          {
            top: -out,
            left: -out,
            right: -out,
            bottom: -out,
            borderRadius: CARD_RADIUS + out,
            borderColor: who.colour,
          },
        ]}
      />
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.gap,
          {
            top: 3 - out,
            left: 3 - out,
            right: 3 - out,
            bottom: 3 - out,
            borderRadius: CARD_RADIUS + out - 3,
          },
        ]}
      />
      <WhoPill
        who={who}
        at={{
          position: 'absolute',
          top: cardPillTop(k),
          left: cardPillLeft(k),
        }}
      />
      {more > 0 && (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.initials,
            styles.more,
            {
              position: 'absolute',
              top: cardPillTop(k),
              left: cardPillLeft(k) + PILL_STEP,
            },
          ]}
        >
          <Text size={12} weight="bold" accessible={false}>
            {`+${more}`}
          </Text>
        </View>
      )}
    </>
  );
}

/** A colleague's initials on their colour, the pill every ring carries. */
function WhoPill({ who, at }: { who: Choice['who']; at?: ViewStyle }) {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.initials, { backgroundColor: who.colour }, at]}
    >
      <Initials name={who.name} size={12} weight="bold" style={styles.onDark} />
    </View>
  );
}

/** A colleague's chosen seat on the card's drawing: the chair ringed as the room rings it, with their pill. */
function SeatRings({
  it,
  s,
  w,
  h,
  choices,
}: {
  it: Item;
  s: number;
  w: number;
  h: number;
  choices: readonly Choice[];
}) {
  const points = chairPoints(it);
  const seated = choices.filter((one) => one.seat != null && points[one.seat] != null);
  if (seated.length === 0) return null;
  const r = CHAIR_R * s;
  const seats = [...new Set(seated.map((one) => one.seat ?? 0))];
  const at = seats.flatMap((seat) => {
    const p = turn(points[seat] ?? { x: 0, y: 0 }, it.rot);
    const { rings, more } = chairMarks(seated, seat);
    return rings.map((one, k) => ({
      one,
      seat,
      x: w / 2 + p.x * s,
      y: h / 2 + p.y * s,
      rr: r + 2 + CARD_RING_STEP * k,
      k,
      more: k === rings.length - 1 ? more : 0,
    }));
  });
  return (
    <>
      <Svg
        width={w}
        height={h}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {at.map(({ x, y, rr }, i) => (
          <Circle
            key={`gap${i}`}
            cx={x}
            cy={y}
            r={rr}
            fill="none"
            stroke={tokens.colorCard}
            strokeWidth={4}
          />
        ))}
        {at.map(({ one, x, y, rr }, i) => (
          <Circle
            key={`ring${i}`}
            cx={x}
            cy={y}
            r={rr + 1.5}
            fill="none"
            stroke={one.who.colour}
            strokeWidth={3}
          />
        ))}
      </Svg>
      {at.map(({ one, seat, k, more }, i) => {
        const { x: left, y: top } = chairPillAt(it, s, w, h, seat, k);
        const plus = chairPillAt(it, s, w, h, seat, k + 1);
        return (
          <Fragment key={i}>
            <WhoPill who={one.who} at={{ position: 'absolute', left, top }} />
            {more > 0 && (
              <View
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                testID="seating.chairMore"
                style={[
                  styles.initials,
                  styles.more,
                  { position: 'absolute', left: plus.x, top: plus.y },
                ]}
              >
                <Text size={12} weight="bold" accessible={false}>
                  {`+${more}`}
                </Text>
              </View>
            )}
          </Fragment>
        );
      })}
    </>
  );
}

const SEAT_LABEL_SIZE = 14;
const CHAIR_SAYS_SIZE = 14.5;
/** Where a chair's label starts: the row's inset, the chair's mark and the gap after it. */
const CHAIR_LEFT = CHAIR_ROW.left + CHAIR_ROW.mark + CHAIR_ROW.gap;

const LIST_TABS: readonly ListTab[] = ['With space', 'Full', 'All'];

/** sc-4016's List: With space, Full and All with counts; every fact the room shows as text, a row opening to its chairs. Beside the assistant's panel on its side each row is one column (sc-147449); elsewhere the columns take what their widest words need, Name on a line of its own where the four do not fit (sc-204943). */
export function ListView({ m, go, top }: { m: Seating; go: Go; top: number }) {
  const { layout } = useShell();
  const assistant = useAssistant();
  const beside = formOf(layout) === 'panel' && assistant?.open === true;
  const party = partyOf(m, m.picked);
  const shown = listed(m.items, m.listTab);
  const words = useSeatingFrameWords();
  const pilled = party != null && seatable(m);
  const columns = useListColumns({
    headings: words.columns,
    names: shown.map((it) => it.name),
    shapes: shown.map(words.shape),
    sections: shown.map((it) => sectionIn(m, it, words)),
    counts: shown.map((it) => words.of(filled(it), usable(it))),
    seated: shown.map((it) => seatedIn(it, words)),
    pill: pilled ? words.seatHere : null,
  });
  const { cell, measure, onRoom } = columns;
  const under = !beside && columns.under;
  const targets = useRef<Record<string, ViewInstance | null>>({});
  const shortRow = useRef<ViewInstance>(null);
  const { scroller, onScroll, reveal } = useReveal(top);
  useEffect(() => {
    if (m.listFocus == null) return;
    const { to } = m.listFocus;
    const timer = setTimeout(() => moveScreenReaderFocus(targets.current[to] ?? null), SETTLED_MS);
    return () => clearTimeout(timer);
  }, [m.listFocus]);
  return (
    <RevealContext.Provider value={reveal}>
      <ScrollView
        nestedScrollEnabled
        ref={scroller}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[styles.views, styles.list, { paddingTop: top }]}
      >
        <Segments
          items={LIST_TABS.map((tab) => ({
            key: tab,
            label: say.tab(tab, listed(m.items, tab).length),
          }))}
          on={m.listTab}
          onPick={(tab) => go({ type: 'listTab', tab })}
          height={VIEWS_HEIGHT}
          fit
          testID="seating.listTab"
        />
        {shown.length === 0 && m.items.length > 0 && m.listTab !== 'All' && (
          <View
            ref={(view) => {
              targets.current[LIST_EMPTY] = view;
            }}
            accessible
            testID="seating.list.empty"
          >
            <Text size={14.5} weight="medium" style={styles.secondary}>
              {m.listTab === 'Full' ? W.nothingFull : W.everyFull}
            </Text>
          </View>
        )}
        {!beside && (
          <View style={[styles.header, under && styles.headerUnder]} onLayout={onRoom}>
            {measure}
            {under && (
              <Text size={12.5} weight="semibold" style={styles.secondary}>
                {words.columns[0]}
              </Text>
            )}
            <ListCells under={under}>
              {words.columns.map(
                (word, i) =>
                  (i > 0 || !under) && (
                    <Text
                      key={word}
                      size={12.5}
                      weight="semibold"
                      style={[styles.secondary, cell(i)]}
                    >
                      {word}
                    </Text>
                  ),
              )}
            </ListCells>
          </View>
        )}
        {shown.map((it) => {
          const open = m.listOpen === it.id;
          const short = m.pop?.kind === 'short' && m.pop.id === it.id && party != null;
          return (
            <View key={it.id}>
              <View
                ref={short ? shortRow : undefined}
                style={[styles.listRow, under && styles.rowUnder, open && styles.rowOpen]}
              >
                <Pressable
                  ref={(view) => {
                    targets.current[it.id] = view;
                  }}
                  onPress={() => go({ type: 'listOpen', id: it.id })}
                  style={under ? styles.mainUnder : styles.listMain}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  accessibilityLabel={[
                    accName(m, it) + (proposedIn(it) === 0 ? '' : SP.tableProposed(proposedIn(it))),
                    seatedWords(it),
                  ]
                    .filter(Boolean)
                    .join('. ')}
                  testID={`seating.list.${it.id}`}
                >
                  <View style={[styles.nameCell, beside ? styles.side : !under && cell(0)]}>
                    <ShapeTile
                      kind={it.kind}
                      hex={
                        sectionOf(m, it.sec) == null
                          ? null
                          : hexOf(sectionOf(m, it.sec)?.colour ?? 'Blue')
                      }
                      side={LIST_TILE}
                    />
                    <View style={styles.grow}>
                      <Text size={15} weight="semibold" accessible={false}>
                        {breakableName(it.name)}
                      </Text>
                      <View style={styles.whosLine}>
                        <Text
                          size={12.5}
                          weight="medium"
                          accessible={false}
                          style={styles.secondary}
                        >
                          {breakableName(words.shape(it))}
                        </Text>
                        {choicesOn(m, it.id).length > 0 && (
                          <View style={styles.whos} testID={`seating.list.whos.${it.id}`}>
                            {choicesOn(m, it.id).map((one, k) => (
                              <WhoPill key={k} who={one.who} />
                            ))}
                          </View>
                        )}
                      </View>
                      {beside && (
                        <Text
                          size={14}
                          weight="semibold"
                          accessible={false}
                          style={styles.figures}
                          testID={`seating.list.line.${it.id}`}
                        >
                          {say.listLine(ofWords(it), sectionName(m, it))}
                        </Text>
                      )}
                      {beside && seatedWords(it) !== '' && (
                        <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
                          {seatedWords(it)}
                        </Text>
                      )}
                      <ProposedLine it={it} />
                    </View>
                  </View>
                  {!beside && (
                    <ListCells under={under}>
                      <Text size={14} weight="medium" accessible={false} style={cell(1)}>
                        {breakableName(sectionIn(m, it, words))}
                      </Text>
                      <Text
                        size={14.5}
                        weight="semibold"
                        accessible={false}
                        style={[styles.figures, cell(2)]}
                      >
                        {words.of(filled(it), usable(it))}
                      </Text>
                      <Text
                        size={14}
                        weight="medium"
                        accessible={false}
                        style={[styles.secondary, cell(3)]}
                      >
                        {breakableName(seatedIn(it, words))}
                      </Text>
                    </ListCells>
                  )}
                </Pressable>
                {pilled && (
                  <Pill
                    label={words.seatHere}
                    kind={m.offline ? 'off' : 'primary'}
                    full={false}
                    height={tokens.sizeHit}
                    accessibilityLabel={`${words.seatHere}, ${it.name}`}
                    onPress={() => go({ type: 'seatAt', id: it.id })}
                    testID={`seating.list.seatHere.${it.id}`}
                  />
                )}
              </View>
              {short && <ShortChoice m={m} go={go} it={it} line={shortRow} />}
              {open && <ListChairs m={m} go={go} it={it} />}
            </View>
          );
        })}
      </ScrollView>
    </RevealContext.Provider>
  );
}

/** A too-small row's party choice, in place under the row rather than over the room (sc-4013, sc-138425). */
function ShortChoice({
  m,
  go,
  it,
  line,
}: {
  m: Seating;
  go: Go;
  it: Item;
  line: RefObject<ViewInstance | null>;
}) {
  const party = partyOf(m, m.picked);
  if (party == null) return null;
  const lead = partyWho(party);
  return (
    <Revealed line={line}>
      <View style={[styles.chairRow, styles.shortRow]} testID={`seating.list.short.${it.id}`}>
        <Text size={14.5} weight="semibold" style={styles.grow}>
          {`${say.short(it.name, free(it))}. ${say.partyIs(lead, partySize(party))}`}
        </Text>
        <Pill
          label={W.cancel}
          kind="secondary"
          full={false}
          height={tokens.sizeHit}
          onPress={() => go({ type: 'cancelPick' })}
          testID="seating.list.short.cancel"
        />
        <Pill
          label={say.seatJust(lead)}
          kind={m.offline ? 'off' : 'primary'}
          full={false}
          height={tokens.sizeHit}
          onPress={() => go({ type: 'seatJust' })}
          testID="seating.list.short.just"
        />
      </View>
    </Revealed>
  );
}

/** A table's dashed seats in words, under its name on a Tables card and a List row (sc-147449). */
export function ProposedLine({ it }: { it: Item }) {
  const line = proposedLine(
    it.chairs.flatMap((c) => (c.state === 'empty' && c.proposed != null ? [c.proposed] : [])),
  );
  if (line == null) return null;
  return (
    <View style={styles.cardSection} testID={`seating.proposed.${it.id}`}>
      <StateMark state="proposed" side={16} />
      <Text size={13} weight="semibold" accessible={false} style={styles.grow}>
        {line}
      </Text>
    </View>
  );
}

/** What a chair says beside its label: who sits there, or its state. */
function chairSays(it: Item, index: number, words: SeatingFrameWords): string {
  const chair = it.chairs[index];
  if (chair == null) return '';
  return chair.state === 'taken' || (chair.state === 'empty' && chair.proposed != null)
    ? chairWord(it, index)
    : words.chairStates[chair.state];
}

function ListChairs({ m, go, it }: { m: Seating; go: Go; it: Item }) {
  const words = useSeatingFrameWords();
  const cap = useContext(TitleCap);
  const [drawn, setDrawn] = useState<ChairWidths>({
    room: 0,
    label: 0,
    word: 0,
    name: 0,
    action: 0,
  });
  const keep = (key: keyof ChairWidths, width: number) =>
    setDrawn((now) =>
      width <= now[key] && now[key] - width <= 1 ? now : { ...now, [key]: width },
    );
  const party = partyOf(m, m.picked);
  const offers = party != null && seatable(m);
  const labels = it.chairs.map((_, i) => words.seatNumber(i + 1));
  const says = it.chairs.map((_, i) => chairSays(it, i, words));
  const measured = [
    { key: 'label', size: SEAT_LABEL_SIZE, text: labels.join('\n') },
    { key: 'word', size: SEAT_LABEL_SIZE, text: onePerLine(labels) },
    { key: 'name', size: CHAIR_SAYS_SIZE, text: onePerLine(says) },
  ] as const;
  const layout = chairLayout({ ...drawn, action: party == null ? 0 : drawn.action });

  return (
    <View onLayout={(event) => keep('room', event.nativeEvent.layout.width)}>
      {measured.map(({ key, size, text }) => (
        <MeasuredWords
          key={key}
          words={[text]}
          size={size}
          weight="semibold"
          style={key === 'name' ? undefined : styles.figures}
          maxFontSizeMultiplier={cap == null ? undefined : capUnderTitle(cap, size)}
          onWidth={(_, width) => keep(key, width)}
        />
      ))}
      {party != null && (
        <View
          style={styles.measured}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <View onLayout={(event) => keep('action', event.nativeEvent.layout.width)}>
            {offers && it.chairs.some((chair) => chair.state === 'empty') && (
              <Pill label={words.seatHere} full={false} height={tokens.sizeHit} />
            )}
            {offers && it.chairs.some((chair) => chair.state === 'taken') && (
              <Pill label={words.swap} kind="secondary" full={false} height={tokens.sizeHit} />
            )}
            {it.chairs.some((_, i) => isPickedChair(m, it.id, i)) && (
              <Text size={14} weight="medium" accessible={false}>
                {words.beingMoved}
              </Text>
            )}
          </View>
        </View>
      )}
      {it.chairs.map((_, i) => (
        <ListChair key={i} m={m} go={go} it={it} index={i} layout={layout} />
      ))}
    </View>
  );
}

/** An open row's chair: Seat here or Swap with a guest picked; with nobody picked a tap chooses it for the Seats sheet's actions (sc-4027). */
function ListChair({
  m,
  go,
  it,
  index,
  layout,
}: {
  m: Seating;
  go: Go;
  it: Item;
  index: number;
  layout: { label: number; under: boolean } | null;
}) {
  const words = useSeatingFrameWords();
  const row = useRef<ViewInstance>(null);
  const chair = it.chairs[index];
  if (chair == null) return null;
  const manage = editable(m);
  const party = partyOf(m, m.picked);
  const own = party != null && isPickedChair(m, it.id, index);
  const word = chairSays(it, index, words);
  const named = words.chairSaid(index + 1, word);
  const chosen = manage && party == null && m.chair === index;
  const pills = onChair(choicesOn(m, it.id), index).map((one, k) => (
    <WhoPill key={k} who={one.who} />
  ));
  const inside = (
    <>
      <StateMark state={markOf(chair)} side={CHAIR_ROW.mark} />
      <Text
        size={SEAT_LABEL_SIZE}
        weight="semibold"
        accessible={false}
        style={[
          styles.secondary,
          styles.figures,
          styles.seatNo,
          layout != null && { width: layout.label },
        ]}
      >
        {words.seatNumber(index + 1)}
      </Text>
      <View style={[styles.whosLine, styles.chairWord]}>
        <Text
          size={CHAIR_SAYS_SIZE}
          weight="semibold"
          accessible={false}
          style={[styles.chairWord, chosen && styles.accent]}
        >
          {breakableName(word)}
        </Text>
        {pills.length > 0 && (
          <View style={styles.whos} testID={`seating.list.chairWhos.${it.id}.${index}`}>
            {pills}
          </View>
        )}
      </View>
    </>
  );
  const label = named + chairChosenWords(choicesOn(m, it.id), index);
  const testID = `seating.list.chair.${it.id}.${index}`;
  const offered =
    party != null && seatable(m) && !own && (chair.state === 'empty' || chair.state === 'taken');
  const under = layout?.under === true && (own || offered);
  const asked = {
    ...styles.chairAsked,
    paddingLeft: CHAIR_LEFT + (layout?.label ?? SEAT_LABEL) + tokens.spaceMd,
  };
  return (
    <>
      <View ref={row} style={[styles.chairRow, under && styles.chairUnder]}>
        {manage && party == null ? (
          <Pressable
            onPress={() => go({ type: 'sheetChair', chair: index })}
            style={[styles.chairWords, chosen && styles.chairChosen, under && styles.chairAbove]}
            accessibilityRole="button"
            accessibilityState={{ selected: chosen }}
            accessibilityLabel={label}
            testID={testID}
          >
            {inside}
          </Pressable>
        ) : (
          <View
            style={[styles.chairWords, under && styles.chairAbove]}
            accessible
            accessibilityLabel={label}
            testID={testID}
          >
            {inside}
          </View>
        )}
        {(own || offered) && (
          <View style={under && styles.actionUnder}>
            {own && (
              <Text size={14} weight="medium" style={styles.secondary}>
                {words.beingMoved}
              </Text>
            )}
            {offered && chair.state === 'empty' && (
              <Pill
                label={words.seatHere}
                kind={m.offline ? 'off' : 'primary'}
                full={false}
                height={tokens.sizeHit}
                accessibilityLabel={`${words.seatHere}, ${named}`}
                onPress={() => go({ type: 'seatAt', id: it.id, chair: index })}
                testID={`seating.chair.seatHere.${index}`}
              />
            )}
            {offered && chair.state === 'taken' && (
              <Pill
                label={words.swap}
                kind={m.offline ? 'off' : 'secondary'}
                full={false}
                height={tokens.sizeHit}
                accessibilityLabel={`${words.swap}, ${named}`}
                onPress={() => go({ type: 'ask', ask: { kind: 'swap', id: it.id, chair: index } })}
                testID={`seating.chair.swap.${index}`}
              />
            )}
          </View>
        )}
      </View>
      {chair.state === 'taken' && chair.who != null && (
        <AccessRequests
          m={m}
          people={[chair.who]}
          style={chosen ? { ...asked, ...styles.chairAskedChosen } : asked}
          testID={`seating.list.asked.${it.id}.${index}`}
        />
      )}
      {chosen && (
        <Revealed line={row}>
          <View style={[styles.chairRow, styles.chairActions]}>
            {chair.state === 'taken' && (
              <TextAction
                label={words.unseat}
                accessibilityLabel={`${words.unseat}, ${named}`}
                onPress={() => go({ type: 'unseat', id: it.id, chair: index })}
                testID="seating.list.unseat"
              />
            )}
            {chair.state === 'taken' && (
              <TextAction
                label={words.moveTo}
                accessibilityLabel={`${words.moveTo}, ${named}`}
                onPress={() =>
                  go({ type: 'sheet', sheet: { kind: 'move', id: it.id, chair: index } })
                }
                testID="seating.list.moveTo"
              />
            )}
            <TextAction
              label={chair.state === 'unusable' ? words.markUsable : words.markUnusable}
              accessibilityLabel={`${chair.state === 'unusable' ? words.markUsable : words.markUnusable}, ${named}`}
              onPress={() => go({ type: 'mark', id: it.id, chair: index })}
              testID="seating.list.mark"
            />
          </View>
        </Revealed>
      )}
      {chosen && m.fields.errors.chair != null && (
        <Revealed line={row} testID="seating.list.refusal">
          <View style={[styles.chairRow, styles.chairActions]}>
            <Notice words={m.fields.errors.chair} tone="red" />
          </View>
        </Revealed>
      )}
    </>
  );
}

const seatedIn = (it: Item, words: SeatingFrameWords): string =>
  filled(it) === 0 ? words.nobodyYet : seatedWords(it);

/** Print (sc-4024, sc-5032, sc-5034): Paper size on the organisation's country's usual size, then each document, each file made on the server and opened in the share sheet. */
export function PrintSheet({ m, go }: { m: Seating; go: Go }) {
  const { i18n } = useTranslation();
  const opener = useRef<ViewInstance>(null);
  const close = () => go({ type: 'sheet', sheet: null });
  const lines: Record<Doc, string> = {
    'Table lists': W.tableListsLine,
    'Table cards': W.tableCardsLine,
    'Floor plan': W.floorPlanLine,
    'Who sits where': W.whoSitsWhereLine,
  };
  const sizeWord = (paper: 'A4' | 'Letter') => (paper === 'A4' ? W.a4 : W.letter);
  const kindWord = (kind: FileKind) => (kind === 'pdf' ? W.pdf : W.png);
  return (
    <Sheet
      open={m.sheet?.kind === 'print'}
      onClose={close}
      scrimLabel={W.close}
      opener={opener}
      testID="seating.print"
    >
      <View style={styles.print}>
        <SheetTitle title={W.print} onClose={close} />
        {m.offline && <Notice words={W.printOffline} tone="note" />}
        {m.readOnly && (
          <Text size={14} weight="medium" style={styles.secondary}>
            {W.readOnly}
          </Text>
        )}
        <Text size={13.5} weight="semibold">
          {W.paperSize}
        </Text>
        <View style={styles.paper} accessibilityRole="radiogroup">
          {(['A4', 'Letter'] as const).map((paper) => (
            <Pressable
              key={paper}
              onPress={() => go({ type: 'paper', paper })}
              style={styles.radio}
              accessibilityRole="radio"
              accessibilityState={{ checked: m.paper === paper }}
              accessibilityLabel={sizeWord(paper)}
              testID={`seating.paper.${paper}`}
            >
              <RadioMark on={m.paper === paper} />
              <Text size={15} weight={m.paper === paper ? 'semibold' : 'medium'} accessible={false}>
                {sizeWord(paper)}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text size={14} weight="medium" style={styles.secondary} testID="seating.paper.usual">
          {say.usualPaper(
            sizeWord(sheetPaper(m.country)),
            ORG,
            countryName(m.country, i18n.language) ?? m.country,
          )}
        </Text>
        {DOCS.map((doc) => (
          <View key={doc} style={styles.doc}>
            <View style={styles.docRow}>
              <View style={styles.grow}>
                <Text size={16} weight="semibold">
                  {doc}
                </Text>
                <Text size={14} weight="medium" style={styles.secondary}>
                  {lines[doc]}
                </Text>
              </View>
              {m.preparing === doc ? (
                <View style={styles.preparing}>
                  <TurningMark side={15} />
                  <Text size={13.5} weight="semibold" style={styles.secondary}>
                    {say.preparing(doc)}
                  </Text>
                </View>
              ) : (
                <View style={styles.files}>
                  {FILES[doc].map((kind) => (
                    <Pressable
                      key={kind}
                      onPress={() => go({ type: 'printDoc', doc, as: kind })}
                      disabled={m.offline}
                      style={({ pressed }) => [styles.open, pressed && styles.pressed]}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: m.offline }}
                      accessibilityLabel={say.openFile(doc, kindWord(kind))}
                      testID={
                        kind === 'pdf' ? `seating.print.${doc}` : `seating.print.${doc}.${kind}`
                      }
                    >
                      <Text
                        size={14}
                        weight="semibold"
                        accessible={false}
                        style={m.offline ? styles.off : undefined}
                      >
                        {kindWord(kind)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
            {m.printFailed === doc && (
              <View>
                <Notice words={say.printFailed(doc)} tone="red" />
                <TextAction
                  label={W.tryAgain}
                  onPress={() => go({ type: 'printDoc', doc, as: m.printAs })}
                  testID="seating.print.tryAgain"
                />
              </View>
            )}
          </View>
        ))}
      </View>
    </Sheet>
  );
}

export function FailedView({ onTry }: { onTry: () => void }) {
  return (
    <View style={styles.failed}>
      <SeatIcon name="cloudoff" size={32} ink={tokens.colorInkSecondary} weight={1.9} />
      <Text size={20} weight="bold" accessibilityRole="header" style={styles.centre}>
        {W.failed}
      </Text>
      <Text size={15} weight="medium" style={[styles.secondary, styles.centre]}>
        {W.failedLine}
      </Text>
      <Pill
        label={W.tryAgain}
        kind="secondary"
        full={false}
        height={tokens.sizeHit}
        onPress={onTry}
        testID="seating.failed.tryAgain"
      />
    </View>
  );
}

export function OfflinePill({ at }: { at: string }) {
  return (
    <View style={styles.offline}>
      <SeatIcon name="cloudoff" size={16} ink={tokens.colorInkSecondary} />
      <Text size={13.5} weight="semibold">
        {say.offline(at)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  chairWord: { flexShrink: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  onDark: { color: tokens.colorInkOnDark },
  off: { color: tokens.colorInkTertiary },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  centre: { textAlign: 'center' },
  views: { paddingHorizontal: tokens.spaceXl, paddingBottom: tokens.space6xl, gap: tokens.spaceLg },
  list: { backgroundColor: tokens.colorCard },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceXs },
  chip: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  chipOn: { backgroundColor: tokens.colorInk, borderColor: tokens.colorInk },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: CARD_GAP },
  cardRoom: { margin: CARD_ROOM, marginTop: CARD_ROOM_TOP },
  card: {
    width: CARD_W,
    padding: tokens.spaceLg,
    gap: tokens.spaceXs,
    borderRadius: tokens.spaceXxl,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  cardLit: { backgroundColor: tokens.colorAccentTint },
  ring: { position: 'absolute', borderWidth: 3 },
  gap: { position: 'absolute', borderWidth: 2, borderColor: tokens.colorCard },
  more: { backgroundColor: tokens.colorInset },
  initials: {
    width: PILL_W,
    height: PILL_H,
    borderRadius: PILL_H / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chairWords: {
    flex: 1,
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  chairChosen: {
    backgroundColor: tokens.colorCard,
    borderRadius: tokens.spaceMd,
    paddingHorizontal: CHAIR_ROW.chosen,
    marginLeft: -CHAIR_ROW.chosen,
  },
  accent: { color: tokens.colorAccent },
  chairActions: { columnGap: 20, flexWrap: 'wrap', paddingLeft: CHAIR_LEFT },
  chairAsked: {
    marginHorizontal: -10,
    paddingRight: 10,
    paddingBottom: tokens.spaceMd,
    backgroundColor: tokens.colorAccentTint,
  },
  chairUnder: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: tokens.spaceXs,
    paddingBottom: tokens.spaceSm,
  },
  chairAbove: { flex: 0 },
  actionUnder: { alignItems: 'flex-start', paddingLeft: CHAIR_ROW.mark + CHAIR_ROW.gap },
  chairAskedChosen: { paddingTop: tokens.spaceSm, paddingBottom: tokens.spaceXs },
  shortRow: { paddingVertical: tokens.spaceSm },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  cardSection: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  header: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: LIST_GAP },
  headerUnder: {
    flexDirection: 'column',
    alignItems: 'stretch',
    justifyContent: 'center',
    gap: tokens.spaceXxs,
  },
  side: { flex: 1 },
  listRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  rowUnder: {
    flexDirection: 'column',
    alignItems: 'stretch',
    paddingBottom: tokens.spaceSm,
  },
  mainUnder: { minHeight: 56, gap: tokens.spaceXs, paddingTop: tokens.spaceSm },
  rowOpen: {
    backgroundColor: tokens.colorAccentTint,
    borderRadius: tokens.spaceLg,
    marginHorizontal: -10,
    paddingHorizontal: 10,
  },
  listMain: {
    flex: 1,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: LIST_GAP,
  },
  nameCell: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  whosLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  whos: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  chairRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingLeft: CHAIR_ROW.left,
    paddingRight: CHAIR_ROW.right,
    marginHorizontal: -CHAIR_ROW.reach,
    backgroundColor: tokens.colorAccentTint,
  },
  seatNo: { minWidth: SEAT_LABEL, flexShrink: 0 },
  measured: { position: 'absolute', left: 0, right: 0, opacity: 0, alignItems: 'flex-start' },
  print: {
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceXl,
    paddingBottom: tokens.space3xl,
  },
  paper: { flexDirection: 'row', gap: tokens.space3xl },
  radio: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  doc: {
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    paddingVertical: tokens.spaceSm,
    gap: tokens.spaceXxs,
  },
  docRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  preparing: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  files: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: tokens.spaceSm,
    flexShrink: 1,
  },
  open: {
    minHeight: tokens.sizeHit,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: tokens.colorInset,
    justifyContent: 'center',
  },
  failed: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.space5xl,
  },
  offline: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 18,
    backgroundColor: tokens.colorNeutralFill,
  },
});
