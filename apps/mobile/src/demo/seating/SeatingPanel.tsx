import { type ReactNode, useContext, useEffect, useRef } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native';

import { Field, TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { OnOffSwitch } from '../../components/OnOffSwitch.tsx';
import { RadioMark } from '../../components/RadioMark.tsx';
import { Avatar, Pill } from '../../components/SettingsParts.tsx';
import { Row, RowList, TextAction } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import { breakableName, linesFor } from '../../kit/nameBreaks.ts';
import { tokens } from '../../theme/tokens.ts';
import { membersOf } from '../assistant/seatProposal.ts';
import type { Action } from './SeatingActs.ts';
import { CHAIR_HIT, filled, free, overlapping, usable } from './SeatingGeometry.ts';
import {
  type Seating,
  chairWord,
  choicesOn,
  editable,
  groupCounts,
  hexOf,
  isTable,
  itemOf,
  length,
  namedOn,
  nobodyComing,
  partySize,
  partyWho,
  requestOf,
  roomLine,
  sectionContents,
  sectionName,
  sectionOf,
  shapeWord,
  titleLine,
  trayCount,
  trayShown,
  withoutCount,
} from './SeatingModel.ts';
import { AccessRequests } from './SeatingRequests.tsx';
import { SeatingLinkHead } from '../../components/seating/SeatingLinkHead.tsx';
import { SelectPair, SnapRow } from '../../components/seating/SeatingPanelFit.tsx';
import { RevealContext, Revealed } from '../../components/seating/SeatingReveal.tsx';
import { SeatingSectionActions } from '../../components/seating/SeatingSectionActions.tsx';
import { SeatingSectionRow } from '../../components/seating/SeatingSectionRow.tsx';
import {
  FieldBox,
  Notice,
  SelectBox,
  StateMark,
  Swatch,
  markOf,
  useSeatingFrameWords,
} from './SeatingParts.tsx';
import {
  COLOURS,
  type ChairState,
  type Item,
  NOT_SURE_OR_NO_REPLY,
  NOT_YET,
  ORG,
  type Party,
  VENUE,
} from './SeatingSample.ts';
import { sectionIn } from './seatingFrameWords.ts';
import { SECTION_INSET, SECTION_SWATCH } from '../../kit/seatingRowRoom.ts';
import { W, say } from './SeatingWords.ts';

type Go = (action: Action) => void;

function Title({ title, line }: { title: string; line?: string }) {
  return (
    <View style={styles.titleBlock}>
      <Text size={20} weight="bold" accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {line != null && (
        <Text size={14} weight="medium" style={[styles.secondary, styles.line]}>
          {line}
        </Text>
      )}
    </View>
  );
}

function Head({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.head}>
      <Text size={17} weight="bold" accessibilityRole="header" style={styles.grow}>
        {title}
      </Text>
      {right}
    </View>
  );
}

function FoldHead({
  title,
  label,
  onPress,
}: {
  title: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: true }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.head, styles.foldHead, pressed && styles.pressed]}
      testID="seating.tray.fold"
    >
      <Text size={17} weight="bold" style={styles.grow}>
        {title}
      </Text>
      <View style={styles.foldMark}>
        <Glyph name="chevron" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
      </View>
    </Pressable>
  );
}

export function BackHead({
  title,
  line,
  onClose,
}: {
  title: string;
  line?: string | undefined;
  onClose: () => void;
}) {
  return (
    <View style={styles.titleBlock}>
      <View style={styles.head}>
        <Text
          size={20}
          weight="bold"
          accessibilityRole="header"
          style={[styles.grow, styles.title]}
        >
          {title}
        </Text>
        <Pressable
          onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={W.close}
          testID="seating.panel.close"
        >
          <Glyph name="x" size={18} ink={tokens.colorInk} weight={2.4} />
        </Pressable>
      </View>
      {line != null && (
        <Text size={14} weight="medium" style={[styles.secondary, styles.line]}>
          {line}
        </Text>
      )}
    </View>
  );
}

function Two({ children }: { children: ReactNode }) {
  return <View style={styles.two}>{children}</View>;
}

function Half({ children }: { children: ReactNode }) {
  return <View style={styles.half}>{children}</View>;
}

function Small({ text }: { text: string }) {
  return (
    <Text size={13} weight="medium" style={[styles.secondary, styles.small]}>
      {text}
    </Text>
  );
}

const LEGEND: readonly ChairState[] = ['taken', 'held', 'empty', 'unusable'];
const STATE_WORD: Record<ChairState, string> = {
  taken: W.taken,
  held: W.held,
  empty: W.empty,
  unusable: W.unusable,
};

export function Legend() {
  return (
    <View style={styles.legend}>
      {LEGEND.map((state) => (
        <View key={state} style={styles.legendItem}>
          <StateMark state={state} side={16} />
          <Text size={13} weight="medium" style={styles.secondary}>
            {STATE_WORD[state]}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Sections({ m, go }: { m: Seating; go: Go }) {
  const words = useSeatingFrameWords();
  const write = editable(m);
  const edited = useRef<ViewInstance>(null);
  const rows = [
    ...m.sections.map((s) => {
      const row = (
        <SeatingSectionRow
          name={s.name}
          line={words.sectionLine(s.colour, sectionContents(m, s.key))}
          swatch={<Swatch hex={hexOf(s.colour)} side={SECTION_SWATCH} />}
          edit={
            write
              ? {
                  label: words.edit,
                  said: words.editNamed(s.name),
                  onPress: () => go({ type: 'arrange', shows: 'sectionEdit', key: s.key }),
                  testID: `seating.section.${s.key}.edit`,
                }
              : undefined
          }
        />
      );

      return {
        key: s.key,
        inset: SECTION_INSET,
        row:
          s.key === m.backToSection ? (
            <View ref={edited}>
              <Revealed line={edited}>{row}</Revealed>
            </View>
          ) : (
            row
          ),
      };
    }),
    {
      key: 'none',
      inset: SECTION_INSET,
      row: (
        <SeatingSectionRow
          name={words.noSection}
          line={words.noSectionLine(sectionContents(m, null))}
          swatch={<Swatch hex={null} side={SECTION_SWATCH} />}
        />
      ),
    },
  ];
  return (
    <View>
      <SeatingLinkHead
        title={words.sections(m.sections.length)}
        link={
          write ? (
            <TextAction
              label={words.addASection}
              glyph="plus"
              wraps
              onPress={() => go({ type: 'arrange', shows: 'sectionAdd' })}
              testID="seating.section.add"
            />
          ) : undefined
        }
      />
      {m.sections.length === 0 ? <Small text={words.noSections} /> : <RowList items={rows} />}
    </View>
  );
}

function NothingChosen({ m, go }: { m: Seating; go: Go }) {
  const words = useSeatingFrameWords();
  const write = editable(m);
  return (
    <>
      {m.arrange === 'sectionLimit' && <Notice words={W.sectionLimit} tone="red" />}
      <View>
        <SeatingLinkHead
          title={words.room}
          link={
            write ? (
              <TextAction
                label={words.roomSettings}
                wraps
                onPress={() => go({ type: 'arrange', shows: 'roomSettings' })}
                testID="seating.roomSettings"
              />
            ) : undefined
          }
        />
        <Text size={15} weight="medium" style={styles.secondary}>
          {roomLine(m)}
        </Text>
      </View>
      {m.readOnly ? (
        <Small text={W.readOnly} />
      ) : (
        <SnapRow
          words={words}
          on={m.snap}
          disabled={!write}
          onChange={() => go({ type: 'snap' })}
        />
      )}
      <Sections m={m} go={go} />
      <Legend />
    </>
  );
}

function StartForm({ m, go }: { m: Seating; go: Go }) {
  const s = m.start;
  const off = m.offline;
  return (
    <>
      <Title
        title={W.startPlan}
        line={
          m.units === 'us'
            ? say.startLineFeet(VENUE.name, VENUE.town, ORG)
            : say.startLine(VENUE.name, VENUE.town, ORG)
        }
      />
      <FieldBox
        label={W.roomName}
        optional
        off={off}
        value={s.name}
        onText={(text) => go({ type: 'startDraft', key: 'name', text })}
        onDone={() => undefined}
        testID="seating.start.name"
      />
      <Two>
        <Half>
          <FieldBox
            label={W.width}
            unit={m.units === 'us' ? undefined : 'm'}
            numbers
            off={off}
            value={s.width}
            error={s.errors.width || null}
            onText={(text) => go({ type: 'startDraft', key: 'width', text })}
            onDone={() => undefined}
            testID="seating.start.width"
          />
        </Half>
        <Half>
          <FieldBox
            label={W.length}
            unit={m.units === 'us' ? undefined : 'm'}
            numbers
            off={off}
            value={s.length}
            error={s.errors.length || null}
            focus={s.errors.length != null && s.errors.length !== ''}
            onText={(text) => go({ type: 'startDraft', key: 'length', text })}
            onDone={() => undefined}
            testID="seating.start.length"
          />
        </Half>
      </Two>
      {m.units === 'us' && <Small text={W.usHint} />}
      <Pill
        label={W.startPlan}
        kind={off ? 'off' : 'primary'}
        height={tokens.sizeHit}
        onPress={() => go({ type: 'startPlan' })}
        testID="seating.start.go"
      />
    </>
  );
}

function RoomSettings({ m, go }: { m: Seating; go: Go }) {
  const d = m.roomDraft;
  const apply = () => go({ type: 'roomApply' });
  const off = m.offline;
  return (
    <>
      <BackHead
        title={W.roomSettings}
        line={W.appliesOnLeave}
        onClose={() => go({ type: 'arrange', shows: 'room' })}
      />
      {m.fields.changedBy != null && <Notice words={m.fields.changedBy} tone="amber" />}
      <FieldBox
        label={W.roomName}
        optional
        off={off}
        value={d.name}
        onText={(text) => go({ type: 'roomDraft', key: 'name', text })}
        onDone={apply}
        testID="seating.room.name"
      />
      <Two>
        <Half>
          <FieldBox
            label={W.width}
            unit={m.units === 'us' ? undefined : 'm'}
            numbers
            off={off}
            value={d.width}
            onText={(text) => go({ type: 'roomDraft', key: 'width', text })}
            onDone={apply}
            testID="seating.room.width"
          />
        </Half>
        <Half>
          <FieldBox
            label={W.length}
            unit={m.units === 'us' ? undefined : 'm'}
            numbers
            off={off}
            value={d.length}
            onText={(text) => go({ type: 'roomDraft', key: 'length', text })}
            onDone={apply}
            testID="seating.room.length"
          />
        </Half>
      </Two>
      {m.units === 'us' && <Small text={W.usHint} />}
      {d.error != null && <Notice words={d.error} tone="red" />}
      <TextAction
        label={W.deletePlan}
        removes
        off={off}
        consequence={W.deletePlanLine}
        onPress={() => go({ type: 'ask', ask: { kind: 'deletePlan' } })}
        testID="seating.deletePlan"
      />
    </>
  );
}

function ColourGrid({
  on,
  off,
  onPick,
}: {
  on: string;
  off: boolean;
  onPick: (colour: (typeof COLOURS)[number][0]) => void;
}) {
  const { colours } = useSeatingFrameWords();
  const { fontScale } = useWindowDimensions();
  const alone = fontScale > 1;

  return (
    <View style={styles.colours} accessibilityRole="radiogroup">
      {COLOURS.map(([name, hex]) => (
        <Pressable
          key={name}
          onPress={off ? undefined : () => onPick(name)}
          disabled={off}
          style={[styles.colour, alone && styles.colourAlone]}
          accessibilityRole="radio"
          accessibilityState={{ checked: name === on, disabled: off }}
          accessibilityLabel={colours[name]}
          testID={`seating.colour.${name}`}
        >
          <RadioMark on={name === on} />
          <Swatch hex={hex} side={16} />
          <Text
            size={15}
            weight={name === on ? 'semibold' : 'medium'}
            accessible={false}
            {...(!alone && {
              numberOfLines: linesFor(colours[name]),
              adjustsFontSizeToFit: true,
              minimumFontScale: 0.75,
            })}
            style={[styles.grow, off && styles.offInk]}
          >
            {breakableName(colours[name])}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function SectionButtons({ m, go }: { m: Seating; go: Go }) {
  const words = useSeatingFrameWords();

  return (
    <SeatingSectionActions
      cancelLabel={words.cancel}
      addLabel={words.addSection}
      disabled={m.offline}
      onCancel={() => go({ type: 'arrange', shows: 'room' })}
      onAdd={() => go({ type: 'sectionAdd' })}
      addTestID="seating.section.submit"
    />
  );
}

/** A section's Colour; on its side with the keys up it scrolls on its own under a pinned Name (#190126). */
export function SectionColour({ m, go }: { m: Seating; go: Go }) {
  return (
    <>
      <Text size={tokens.typeButton.size} weight="medium">
        {W.colour}
      </Text>
      <ColourGrid
        on={m.sectionForm.colour}
        off={m.offline}
        onPick={(colour) => go({ type: 'sectionColour', colour })}
      />
    </>
  );
}

/** Close can refuse a name with the error below the panel's foot, where the tap seems to do nothing. */
function RefusalInSight({ error, children }: { error: string | null; children: ReactNode }) {
  const reveal = useContext(RevealContext);
  const field = useRef<ViewInstance>(null);
  useEffect(() => {
    if (error == null) return undefined;
    const frame = requestAnimationFrame(() => reveal(field.current, field.current));
    return () => cancelAnimationFrame(frame);
  }, [error, reveal]);
  return <View ref={field}>{children}</View>;
}

function SectionForm({ m, go, docked }: { m: Seating; go: Go; docked: boolean }) {
  const f = m.sectionForm;
  const adding = m.arrange === 'sectionAdd';
  const section = sectionOf(m, m.sectionKey);
  const off = m.offline;
  // As the product: an Android tablet on its side opens the form with the keys down.
  const waits = Platform.OS === 'android' && m.layout === 'landscape' && f.keysUp !== true;
  return (
    <>
      <BackHead
        title={adding ? W.addSection : (section?.name ?? W.addSection)}
        line={adding ? undefined : W.appliesOnLeaveOrColour}
        onClose={() => go({ type: 'arrange', shows: 'room' })}
      />
      <RefusalInSight error={f.error}>
        <FieldBox
          label={W.name}
          value={f.name}
          error={f.error}
          focus={adding && !off && !waits}
          off={off}
          onText={(name) => go({ type: 'sectionName', name })}
          onDone={() => (adding ? undefined : go({ type: 'sectionApply' }))}
          onSubmit={adding ? () => go({ type: 'sectionAdd' }) : undefined}
          testID="seating.section.name"
        />
      </RefusalInSight>
      {!docked && <SectionColour m={m} go={go} />}
      {adding ? (
        !docked && <SectionButtons m={m} go={go} />
      ) : (
        <TextAction
          label={W.deleteSectionOpener}
          removes
          off={off}
          consequence={W.sectionStays}
          onPress={() =>
            go({ type: 'ask', ask: { kind: 'deleteSection', key: m.sectionKey ?? '' } })
          }
          testID="seating.section.delete"
        />
      )}
    </>
  );
}

function Facts({ m, it }: { m: Seating; it: Item }) {
  const facts: [string, string][] = [
    [W.section, sectionName(m, it)],
    [W.shape, shapeWord(it)],
    [W.seats, String(it.chairs.length)],
    ...(it.kind === 'round' || it.kind === 'cocktail'
      ? ([[W.diameter, m.units === 'us' ? length(m, it.d) : `${it.d} cm`]] as [string, string][])
      : []),
    [W.across, length(m, it.x)],
    [W.down, length(m, it.y)],
  ];
  return (
    <View>
      {facts.map(([key, value]) => (
        <View key={key} style={styles.fact} accessible accessibilityLabel={`${key}, ${value}`}>
          <Text
            size={14.5}
            weight="medium"
            accessible={false}
            style={[styles.grow, styles.secondary]}
          >
            {key}
          </Text>
          <Text size={15} weight="semibold" accessible={false}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

function fieldsOf(m: Seating, go: Go, it: Item) {
  const us = m.units === 'us';
  const off = !editable(m);
  return function field(key: string, label: string, value: string, unit?: string) {
    return (
      <FieldBox
        label={label}
        value={m.fields.drafts[key] ?? value}
        unit={us ? undefined : unit}
        numbers={key !== 'Name' && key !== 'Label'}
        error={m.fields.errors[key]}
        focus={m.fields.focus === key}
        off={off}
        onText={(text) => go({ type: 'draft', key, text })}
        onDone={() => go({ type: 'apply', key })}
        testID={`seating.field.${key}.${it.id}`}
      />
    );
  };
}

function Notes({ m, it }: { m: Seating; it: Item }) {
  const names = namedOn(choicesOn(m, it.id));
  return (
    <>
      {m.fields.added != null && <Notice words={m.fields.added} tone="green" />}
      {m.fields.changedBy != null && <Notice words={m.fields.changedBy} tone="amber" />}
      {m.fields.changedBy == null &&
        names.map((name) => <Notice key={name} words={say.bothChose(name)} tone="note" />)}
      {m.fields.note != null && <Notice words={m.fields.note} tone="note" />}
      {m.fields.warn != null && <Notice words={m.fields.warn} tone="amber" />}
    </>
  );
}

function sizeOf(m: Seating, cm: number): string {
  return m.units === 'us' ? length(m, cm) : String(cm);
}

function SectionSelect({ m, go, it }: { m: Seating; go: Go; it: Item }) {
  const words = useSeatingFrameWords();

  return (
    <SelectBox
      label={words.section}
      value={sectionIn(m, it, words)}
      off={!editable(m)}
      onOpen={() => go({ type: 'pop', pop: { kind: 'select', field: 'Section' } })}
      testID="seating.select.section"
    />
  );
}

function TableFields({ m, go, it }: { m: Seating; go: Go; it: Item }) {
  const words = useSeatingFrameWords();
  const section = sectionIn(m, it, words);
  const field = fieldsOf(m, go, it);
  const off = !editable(m);
  const round = it.kind === 'round' || it.kind === 'cocktail';
  return (
    <>
      <Title
        title={it.name}
        line={say.titleLine(words.shape(it), section, words.of(filled(it), usable(it)))}
      />
      <Notes m={m} it={it} />
      {field('Name', W.name, it.name)}
      <SelectPair
        values={[section, words.shapeValue(it.kind)]}
        first={<SectionSelect m={m} go={go} it={it} />}
        second={
          <SelectBox
            label={words.shapeLabel}
            value={words.shapeValue(it.kind)}
            off={off}
            onOpen={() => go({ type: 'pop', pop: { kind: 'select', field: 'Shape' } })}
            testID="seating.select.shape"
          />
        }
      />
      {round ? (
        <Two>
          <Half>
            {field('Seats', it.kind === 'cocktail' ? W.places : W.seats, String(it.chairs.length))}
          </Half>
          <Half>{field('Diameter', W.diameter, sizeOf(m, it.d), 'cm')}</Half>
        </Two>
      ) : (
        <>
          <Two>
            <Half>{field('Width', W.width, sizeOf(m, it.w), 'cm')}</Half>
            <Half>{field('Length', W.length, sizeOf(m, it.l), 'cm')}</Half>
          </Two>
          <Two>
            <Half>{field('Seats', W.seats, String(it.chairs.length))}</Half>
            <Half>{field('Ends', W.ends, String(it.ends))}</Half>
          </Two>
          <Small text={endsLine(it)} />
        </>
      )}
      <Two>
        <Half>{field('Across', W.across, length(m, it.x))}</Half>
        <Half>{field('Down', W.down, length(m, it.y))}</Half>
      </Two>
      {m.units === 'us' && <Small text={W.usHint} />}
      {(it.kind === 'rect' || it.kind === 'head') && (
        <SelectBox
          label={W.rotation}
          value={`${it.rot}°`}
          off={off}
          onOpen={() => go({ type: 'pop', pop: { kind: 'select', field: 'Rotation' } })}
          testID="seating.select.rotation"
        />
      )}
      <Refused m={m} keys={['Shape', 'Rotation']} />
      <Overlap m={m} it={it} />
      {!off && <ItemActions go={go} it={it} remove={W.deleteTable} />}
    </>
  );
}

function Refused({ m, keys }: { m: Seating; keys: readonly string[] }) {
  const words = keys.map((key) => m.fields.errors[key]).find((w) => w != null);
  return words == null ? null : <Notice words={words} tone="red" />;
}

function Overlap({ m, it }: { m: Seating; it: Item }) {
  const over = overlapping(
    it,
    m.items.filter((o) => o.id !== m.ghost?.id),
  )[0];
  return over == null ? null : <Notice words={say.overlaps(over.name)} tone="amber" />;
}

function ItemActions({ go, it, remove }: { go: Go; it: Item; remove: string }) {
  return (
    <View style={styles.actions}>
      <TextAction
        label={W.duplicate}
        onPress={() => go({ type: 'duplicate' })}
        testID="seating.duplicate"
      />
      <TextAction
        label={remove}
        removes
        onPress={() => go({ type: 'ask', ask: { kind: 'deleteItem', id: it.id } })}
        testID="seating.delete"
      />
    </View>
  );
}

export function endsLine(it: Item): string {
  const n = it.chairs.length;
  const e = it.ends;
  const left = Math.ceil(e / 2);
  const right = Math.floor(e / 2);
  if (it.kind === 'head')
    return `${n - e} along the side facing the room${e > 0 ? `, ${left} on the left end, ${right} on the right.` : '.'}`;
  const side = n - e;
  return `${left} on the left end, ${right} on the right, ${Math.ceil(side / 2)} and ${Math.floor(side / 2)} down the sides.`;
}

function SeatStrip({ m, go, it }: { m: Seating; go: Go; it: Item }) {
  const shown = it.chairs.slice(0, 5);
  return (
    <View style={styles.strip}>
      {shown.map((chair, i) => (
        <Pressable
          key={i}
          onPress={() => go({ type: 'tapChair', id: it.id, chair: i })}
          style={[styles.stripSeat, m.chair === i && styles.lit]}
          accessibilityRole="button"
          accessibilityState={{ selected: m.chair === i }}
          accessibilityLabel={say.chairName(i + 1, chairWord(it, i))}
          testID={`seating.strip.${i}`}
        >
          <StateMark state={markOf(chair)} side={26} />
          <Text
            size={12}
            weight="semibold"
            accessible={false}
            style={[styles.secondary, styles.figures]}
          >
            {String(i + 1)}
          </Text>
        </Pressable>
      ))}
      {it.chairs.length > 5 && (
        <Text size={13} weight="medium" style={styles.secondary}>
          {say.moreRight(it.chairs.length - 5)}
        </Text>
      )}
    </View>
  );
}

function RowFields({ m, go, it }: { m: Seating; go: Go; it: Item }) {
  const words = useSeatingFrameWords();
  const field = fieldsOf(m, go, it);
  const off = !editable(m);
  const chair = m.chair == null ? null : it.chairs[m.chair];
  return (
    <>
      <Title title={it.name} line={titleLine(m, it)} />
      <Notes m={m} it={it} />
      <Small text={W.facesFront} />
      <SeatStrip m={m} go={go} it={it} />
      {chair != null && m.chair != null && (
        <View>
          <Text size={15} weight="semibold">
            {say.rowSeat(
              it.label,
              m.chair + 1,
              chair.state === 'taken' && chair.who != null
                ? say.takenBy(chair.who)
                : chairWord(it, m.chair),
            )}
          </Text>
          {!off && (
            <TextAction
              label={chair.state === 'unusable' ? W.markUsable : W.markUnusable}
              onPress={() => go({ type: 'mark', id: it.id, chair: m.chair ?? 0 })}
              testID="seating.row.mark"
            />
          )}
          {m.fields.errors.chair != null && <Notice words={m.fields.errors.chair} tone="red" />}
        </View>
      )}
      <SelectPair
        values={[sectionIn(m, it, words)]}
        first={field('Label', W.label, it.label)}
        second={<SectionSelect m={m} go={go} it={it} />}
      />
      <Two>
        <Half>{field('Seats', W.seats, String(it.chairs.length))}</Half>
        <Half>{field('Spacing', W.spacing, sizeOf(m, it.spacing), 'cm')}</Half>
      </Two>
      <Two>
        <Half>{field('Across', W.across, length(m, it.x))}</Half>
        <Half>{field('Down', W.down, length(m, it.y))}</Half>
      </Two>
      <SelectBox
        label={W.rotation}
        value={`${it.rot}°`}
        off={off}
        onOpen={() => go({ type: 'pop', pop: { kind: 'select', field: 'Rotation' } })}
        testID="seating.select.rotation"
      />
      <Refused m={m} keys={['Rotation']} />
      {!off && <ItemActions go={go} it={it} remove={W.deleteRow} />}
    </>
  );
}

function SingleFields({ m, go, it }: { m: Seating; go: Go; it: Item }) {
  const field = fieldsOf(m, go, it);
  const off = !editable(m);
  const state = it.chairs[0]?.state ?? 'empty';
  return (
    <>
      <Title title={it.name} line={say.singleLine(sectionName(m, it))} />
      <Notes m={m} it={it} />
      {field('Name', W.name, it.name)}
      <SectionSelect m={m} go={go} it={it} />
      <View style={styles.stateRow}>
        <StateMark state={state} />
        <Text size={15} weight="semibold" style={styles.grow}>
          {STATE_WORD[state]}
        </Text>
      </View>
      {!off && (
        <TextAction
          label={state === 'unusable' ? W.markUsable : W.markUnusable}
          onPress={() => go({ type: 'mark', id: it.id, chair: 0 })}
          testID="seating.single.mark"
        />
      )}
      {m.fields.errors.chair != null && <Notice words={m.fields.errors.chair} tone="red" />}
      <Two>
        <Half>{field('Across', W.across, length(m, it.x))}</Half>
        <Half>{field('Down', W.down, length(m, it.y))}</Half>
      </Two>
      {!off && (
        <TextAction
          label={W.deleteSeat}
          removes
          onPress={() => go({ type: 'ask', ask: { kind: 'deleteItem', id: it.id } })}
          testID="seating.delete"
        />
      )}
    </>
  );
}

function ChairPanel({ m, go, it, chair }: { m: Seating; go: Go; it: Item; chair: number }) {
  const state = it.chairs[chair]?.state ?? 'empty';
  return (
    <>
      <Title
        title={say.chairTitle(it.name, chair + 1)}
        line={`${shapeWord(it)} · ${sectionName(m, it)}`}
      />
      <View style={styles.stateRow}>
        <StateMark state={markOf(it.chairs[chair])} />
        <Text size={16} weight="semibold" style={styles.grow}>
          {chairWord(it, chair)}
        </Text>
      </View>
      {editable(m) && (
        <TextAction
          label={state === 'unusable' ? W.markUsable : W.markUnusable}
          onPress={() => go({ type: 'mark', id: it.id, chair })}
          testID="seating.chair.mark"
        />
      )}
      {m.fields.errors.chair != null && <Notice words={m.fields.errors.chair} tone="red" />}
      <Legend />
    </>
  );
}

/** Which of its forms Arrange shows, or the chosen item; the tablet docks Add a section's buttons from this (sc-184323). */
export function arrangeShows(
  m: Seating,
): 'start' | 'roomSettings' | 'sectionAdd' | 'sectionEdit' | 'item' {
  if (m.load === 'start') return 'start';
  if (m.arrange === 'roomSettings' || m.arrange === 'sectionAdd' || m.arrange === 'sectionEdit')
    return m.arrange;
  return 'item';
}

/** Arrange: the chosen item's fields, each applying as it is entered; with nothing chosen, the room, Snap to grid, Sections and the legend. */
export function ArrangePanel({ m, go, docked = false }: { m: Seating; go: Go; docked?: boolean }) {
  const shows = arrangeShows(m);
  if (shows === 'start') return <StartForm m={m} go={go} />;
  if (shows === 'roomSettings') return <RoomSettings m={m} go={go} />;
  if (shows === 'sectionAdd' || shows === 'sectionEdit')
    return <SectionForm m={m} go={go} docked={docked && shows === 'sectionAdd'} />;
  const it = itemOf(m, m.chosen);
  if (it == null) return <NothingChosen m={m} go={go} />;
  if (m.chair != null && isTable(it)) return <ChairPanel m={m} go={go} it={it} chair={m.chair} />;
  if (m.readOnly)
    return (
      <>
        <Title title={it.name} line={titleLine(m, it)} />
        <Facts m={m} it={it} />
        <Small text={W.readOnly} />
      </>
    );
  if (it.kind === 'row') return <RowFields m={m} go={go} it={it} />;
  if (it.kind === 'single') return <SingleFields m={m} go={go} it={it} />;
  return <TableFields m={m} go={go} it={it} />;
}

export function ChairRow({
  it,
  index,
  selected = false,
  onPress,
  trail,
}: {
  it: Item;
  index: number;
  selected?: boolean;
  onPress?: (() => void) | undefined;
  trail?: ReactNode;
}) {
  const chair = it.chairs[index];
  const press =
    onPress == null
      ? {}
      : { onPress, accessibilityLabel: say.chairName(index + 1, chairWord(it, index)) };
  return (
    <Row
      title={say.seatNumber(index + 1)}
      line={chairWord(it, index)}
      lead={<StateMark state={markOf(chair)} />}
      selected={selected}
      trail={trail}
      pad={6}
      {...press}
      testID={`seating.chairRow.${it.id}.${index}`}
    />
  );
}

function PartyRow({
  m,
  go,
  party,
  pickable,
}: {
  m: Seating;
  go: Go;
  party: Party;
  pickable: boolean;
}) {
  const who = say.party(partyWho(party), party.plus);
  const line = [party.group, party.reply].filter((w) => w != null && w !== '').join(' · ');
  return (
    <Row
      title={who}
      line={line === '' ? undefined : line}
      lead={<Avatar initials={initialsOf(partyWho(party))} side={36} />}
      selected={m.picked === party.id}
      pad={8}
      {...(pickable
        ? {
            onPress: () => go({ type: 'pick', id: party.id }),
            accessibilityLabel: [who, line].filter(Boolean).join(', '),
          }
        : {})}
      testID={`seating.party.${party.id}`}
    />
  );
}

/** A party's row; picked, what each of them wrote in Access, Other opens under it, scrolled into view. On the phone the pinned bar carries it instead, as it covers the row (sc-202198). */
function TrayRow({ phone, ...row }: Parameters<typeof PartyRow>[0] & { phone: boolean }) {
  const line = useRef<ViewInstance>(null);
  const { m, party } = row;
  const people = membersOf(party);
  const asked = !phone && m.picked === party.id && people.some((who) => requestOf(m, who) != null);
  return (
    <View ref={line}>
      <PartyRow {...row} />
      {asked && (
        <Revealed line={line}>
          <AccessRequests m={m} people={people} style={styles.asked} testID="seating.asked" />
        </Revealed>
      )}
    </View>
  );
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/u)
    .filter((w) => w !== '' && w !== 'of')
    .slice(-2)
    .map((w) => w[0]?.toLocaleUpperCase() ?? '')
    .join('');
}

/** Without a seat (sc-4016): its switch while anyone undecided is without a seat (sc-5033, 12 Dec), its count, a search by name, a chip per group, each party with its group or reply; a pick lights it. With nobody coming left, the empty line shows only while the switch is off, as the web's demo does, and the phone's head does not fold, since there is nothing to fold to. */
export function Tray({
  m,
  go,
  chips = true,
  phone = false,
}: {
  m: Seating;
  go: Go;
  chips?: boolean;
  phone?: boolean;
}) {
  const pickable = editable(m);
  const shown = trayShown(m);
  const count = withoutCount(m);
  const undecided = NOT_SURE_OR_NO_REPLY - (trayCount(NOT_YET) - trayCount(m.notYet));
  const notYet = m.notYet.length > 0 && (
    <View style={styles.switchRow}>
      <Text size={14.5} weight="semibold" style={styles.grow}>
        {W.showNotYet}
      </Text>
      <OnOffSwitch
        on={m.showNotYet}
        words={{ on: W.on, off: W.off }}
        label={W.showNotYet}
        onChange={() => go({ type: 'notYet' })}
        testID="seating.notYet"
      />
    </View>
  );
  const moreNotYet = m.showNotYet && m.notYet.length > 0 && (
    <Small text={say.moreNotYet(undecided)} />
  );
  if (m.tray.length === 0 && !moreNotYet)
    return (
      <View style={styles.trayGap}>
        {notYet}
        <Head
          title={phone ? say.tab(W.withoutSeat, 0) : W.withoutSeat}
          right={phone ? undefined : <Count n={0} />}
        />
        <Small text={nobodyComing(m) ? W.nobodyComing : W.everyoneSeated} />
      </View>
    );
  return (
    <View style={styles.trayGap}>
      {notYet}
      {phone && m.tray.length > 0 ? (
        <FoldHead
          title={say.tab(W.withoutSeat, count)}
          label={`${W.withoutSeat}, ${count}`}
          onPress={() => go({ type: 'trayOpen' })}
        />
      ) : (
        <Head
          title={phone ? say.tab(W.withoutSeat, count) : W.withoutSeat}
          right={phone ? undefined : <Count n={count} />}
        />
      )}
      {moreNotYet}
      <Field label={W.searchByName}>
        <TextField
          value={m.search}
          autoFocus={m.search !== '' && m.held}
          placeholder={W.searchByName}
          returnKeyType="search"
          onChangeText={(text) => go({ type: 'search', text })}
          accessibilityLabel={W.searchByName}
          testID="seating.search"
        />
      </Field>
      {chips && (
        <View style={styles.chips}>
          {groupCounts(m).map(({ group, n }) => (
            <Pressable
              key={group}
              onPress={() => go({ type: 'group', group })}
              style={[styles.chip, m.group === group && styles.chipOn]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: m.group === group }}
              accessibilityLabel={say.groupChip(group, n)}
              testID={`seating.group.${group}`}
            >
              <Text
                size={13}
                weight="semibold"
                accessible={false}
                style={m.group === group ? styles.accent : styles.secondary}
              >
                {say.groupChip(group, n)}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      {shown.length === 0 ? (
        <View>
          <Text size={15} weight="semibold">
            {W.noMatch}
          </Text>
          <TextAction
            label={W.clearSearch}
            onPress={() => go({ type: 'clearSearch' })}
            testID="seating.clearSearch"
          />
        </View>
      ) : (
        <RowList
          items={shown.map((party) => ({
            key: party.id,
            inset: 48,
            selected: m.picked === party.id,
            row: <TrayRow m={m} go={go} party={party} pickable={pickable} phone={phone} />,
          }))}
        />
      )}
    </View>
  );
}

function Count({ n }: { n: number }) {
  return (
    <Text size={18} weight="bold" style={styles.figures}>
      {String(n)}
    </Text>
  );
}

/** Seat: Without a seat; a table tapped here opens its sheet (sc-5033, 6 Dec). */
export function SeatPanel({ m, go }: { m: Seating; go: Go }) {
  return <Tray m={m} go={go} />;
}

export function roomFor(m: Seating, n: number): Item[] {
  return m.items.filter((it) => it.id !== m.chosen && isTable(it) && free(it) >= n);
}

export { partySize };

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  offInk: { color: tokens.colorInkTertiary },
  accent: { color: tokens.colorAccentText },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  titleBlock: { gap: 2 },
  title: { letterSpacing: 20 * -0.015, lineHeight: 24 },
  line: { lineHeight: 14 * 1.4 },
  small: { lineHeight: 13 * 1.4 },
  head: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  foldHead: { minHeight: tokens.sizeHitPhonePrimary },
  foldMark: { transform: [{ rotate: '-90deg' }] },
  close: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  two: { flexDirection: 'row', gap: tokens.spaceMd, alignItems: 'flex-start' },
  half: { flex: 1, minWidth: 0 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: tokens.spaceSm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  switchRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  colours: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceLg },
  colour: {
    width: '46%',
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  colourAlone: { width: '100%' },
  fact: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 },
  strip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceXxs },
  stripSeat: {
    width: CHAIR_HIT,
    minHeight: 52,
    borderRadius: tokens.spaceLg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  lit: { backgroundColor: tokens.colorAccentTint },
  stateRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  trayGap: { gap: tokens.spaceLg },
  asked: { paddingLeft: 48, paddingTop: tokens.spaceXs, paddingBottom: tokens.spaceLg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceXs },
  chip: {
    minHeight: tokens.sizeHit,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: tokens.colorAccentTint, borderColor: tokens.colorAccentTint },
});
