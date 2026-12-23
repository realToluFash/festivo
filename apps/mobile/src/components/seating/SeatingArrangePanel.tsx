import {
  type ColleagueRing,
  type OrganisationEvent,
  SECTION_COLOURS,
  SEATING_LIMITS,
  type Seating,
  type SeatingPlan,
  type SectionColour,
  TABLE_SHAPES,
  type TableShape,
} from '@soirely/api-client';
import {
  type ChairState,
  type FloorItem,
  footprintOf,
  isRoundShape,
  leastUsedColour,
  overlapping,
  sidesOf,
} from '@soirely/domain';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Keyboard,
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { api } from '../../api.ts';
import { dateLocale } from '../../i18n/index.ts';
import { SETTLED_MS } from '../../kit/keyboard.ts';
import { breakableName, linesFor } from '../../kit/nameBreaks.ts';
import {
  type FieldKind,
  fieldText,
  metricUnit,
  readField,
  readWhole,
} from '../../kit/seatingArrange.ts';
import { type ListRow, listRows } from '../../kit/seatingList.ts';
import { namedOn } from '../../kit/seatingPresence.ts';
import { kindWords, sectionWords, sideWords } from '../../kit/seatingWords.ts';
import { newestOf } from '../../kit/seatingWrites.ts';
import { tokens } from '../../theme/tokens.ts';
import { Field, TextField, UnitField } from '../Field.tsx';
import { Glyph } from '../Glyph.tsx';
import { onceKeysDownThen, putKeysDownThen } from '../keyboardWatch.ts';
import { OnOffSwitch } from '../OnOffSwitch.tsx';
import { RadioMark } from '../RadioMark.tsx';
import { ReadOut } from '../ReadOut.tsx';
import { focusScreenReaderWithFallback, moveKeys } from '../screenReaderFocus.ts';
import { screenReaderNow } from '../screenReaderNow.ts';
import { Sheet, SheetScrollView } from '../Sheet.tsx';
import { Pill } from '../SettingsParts.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { ChairPanel, RowSeats, SingleSeatState } from './SeatingChairPanel.tsx';
import { ChairMark, SECTION_INK } from './SeatingMarks.tsx';
import { ColleagueNote } from './SeatingPresence.tsx';
import { OfflineNote } from './SeatingSheets.tsx';
import type { SeatingArrange } from './useSeatingArrange.ts';

const SHAPE_KEY: Record<TableShape, string> = {
  round: 'seating.shapeRound',
  rectangular: 'seating.shapeRectangular',
  head: 'seating.shapeHead',
  cocktail: 'seating.shapeCocktail',
};
const ROTATIONS = Array.from({ length: 360 / SEATING_LIMITS.rotationStep }, (_, i) => i * 15);
const SWATCH = 16;

type Select = 'section' | 'shape' | 'rotation';

/** The Arrange tab (seating-a-spec §2): with nothing chosen the room and its sections, with an item chosen its fields, each applying as it is entered. */
export function SeatingArrangePanel({
  event,
  seating,
  plan,
  arrange,
  editable,
  refused,
  colleagues,
  onMark,
  onDeletePlan,
  layoutSection,
  manageSectionFocus,
}: {
  event: OrganisationEvent;
  seating: Seating;
  plan: SeatingPlan;
  arrange: SeatingArrange;
  editable: boolean;
  refused: string | null;
  colleagues: Readonly<Record<string, readonly ColleagueRing[]>>;
  onMark: (row: ListRow, seat: number) => void;
  onDeletePlan: () => void;
  layoutSection?:
    ((headAndName: ReactNode, colourField: ReactNode, buttons: ReactNode) => ReactNode) | undefined;
  manageSectionFocus: boolean;
}) {
  const { t } = useTranslation();
  const { shows } = arrange;
  const addSectionOpener = useRef<ViewInstance>(null);
  const sectionClosed = useRef(false);

  useEffect(() => {
    if (shows.kind !== 'room' || !sectionClosed.current) return;
    sectionClosed.current = false;
    const opener = addSectionOpener.current;
    if (!manageSectionFocus || opener == null || screenReaderNow() === false) return;

    let cancelled = false;
    moveKeys(opener);
    const stopWaiting = onceKeysDownThen(() => {
      if (screenReaderNow() === false) return;
      void focusScreenReaderWithFallback(opener, () =>
        cancelled ? null : addSectionOpener.current,
      );
    }, SETTLED_MS);
    return () => {
      cancelled = true;
      stopWaiting();
    };
  }, [shows.kind, manageSectionFocus]);

  if (shows.kind === 'roomSettings')
    return (
      <RoomSettings
        event={event}
        seating={seating}
        plan={plan}
        arrange={arrange}
        off={!editable}
        onDeletePlan={onDeletePlan}
      />
    );
  if (shows.kind === 'sectionAdd' || shows.kind === 'sectionEdit')
    return (
      <SectionForm
        event={event}
        plan={plan}
        arrange={arrange}
        off={!editable}
        layout={shows.kind === 'sectionAdd' ? layoutSection : undefined}
        manageAddSectionFocus={manageSectionFocus && shows.kind === 'sectionAdd'}
        onClose={() => {
          sectionClosed.current = true;
        }}
      />
    );
  const row = arrange.chosenRow;
  if (row != null && arrange.chair != null && row.item.kind === 'table')
    return (
      <ChairPanel
        plan={plan}
        row={row}
        seat={arrange.chair}
        editable={editable}
        refused={refused}
        onMark={onMark}
        legend={<Legend />}
      />
    );
  if (row != null)
    return (
      <ItemFields
        event={event}
        seating={seating}
        plan={plan}
        row={row}
        arrange={arrange}
        editable={editable}
        refused={refused}
        named={namedOn(colleagues[row.id])}
        onMark={onMark}
      />
    );
  const side = (cm: number) => sideWords(t, dateLocale(), cm, seating.measurementSystem);
  const sectionLine = (section: SeatingPlan['sections'][number]) =>
    t('seating.sectionLine', {
      colour: t(`seating.colours.${section.colour}`),
      tables: t('seating.summaryTables', { count: section.tables }),
      seats: t('seating.seatsCount', { count: section.seats }),
    });

  return (
    <View style={styles.gap}>
      <View>
        <View style={styles.head}>
          <Text size={17} weight="bold" accessibilityRole="header" style={styles.grow}>
            {t('seating.room')}
          </Text>
          {editable && (
            <TextAction
              label={t('seating.roomSettings')}
              onPress={() => arrange.setShows({ kind: 'roomSettings' })}
              testID="seating.roomSettings"
            />
          )}
        </View>
        <Text size={15} weight="medium" style={styles.secondary}>
          {plan.roomName == null
            ? t('seating.roomLineUnnamed', {
                width: side(plan.widthCm),
                roomLength: side(plan.lengthCm),
              })
            : t('seating.roomLine', {
                name: plan.roomName,
                width: side(plan.widthCm),
                roomLength: side(plan.lengthCm),
              })}
        </Text>
      </View>
      <View style={styles.switchRow}>
        <Text size={15} weight="semibold" style={styles.grow}>
          {t('seating.snap')}
        </Text>
        <OnOffSwitch
          on={arrange.snapOn}
          words={{ on: t('seating.on'), off: t('seating.off') }}
          label={t('seating.snap')}
          disabled={!editable}
          onChange={arrange.setSnapOn}
          testID="seating.snap"
        />
      </View>
      <View style={styles.gapSmall}>
        <View style={styles.head}>
          <Text size={17} weight="bold" accessibilityRole="header" style={styles.grow}>
            {t('seating.sectionsCount', { count: plan.sections.length })}
          </Text>
          {editable && plan.sections.length < SEATING_LIMITS.sectionsMaximum && (
            <TextAction
              ref={addSectionOpener}
              label={t('seating.addASection')}
              glyph="plus"
              onPress={() => arrange.setShows({ kind: 'sectionAdd' })}
              testID="seating.addSection"
            />
          )}
        </View>
        {plan.sections.length === 0 ? (
          <Text size={14} weight="medium" style={styles.secondary}>
            {t('seating.noSections')}
          </Text>
        ) : (
          plan.sections.map((section) => (
            <Pressable
              key={section.id}
              disabled={!editable}
              onPress={() => arrange.setShows({ kind: 'sectionEdit', id: section.id })}
              style={({ pressed }) => [styles.sectionRow, pressed && styles.pressed]}
              accessibilityRole={editable ? 'button' : undefined}
              accessibilityLabel={`${section.name}, ${sectionLine(section)}`}
              testID={`seating.section.${section.id}`}
            >
              <View style={[styles.swatch, { backgroundColor: SECTION_INK[section.colour] }]} />
              <View style={styles.grow}>
                <Text size={15} weight="semibold" accessible={false}>
                  {section.name}
                </Text>
                <Text size={13} weight="medium" accessible={false} style={styles.secondary}>
                  {sectionLine(section)}
                </Text>
              </View>
            </Pressable>
          ))
        )}
      </View>
      {plan.tables.length + plan.rows.length + plan.singleSeats.length === 0 && editable && (
        <Text size={14} weight="medium" style={styles.secondary}>
          {t('seating.firstTable')}
        </Text>
      )}
      <Legend />
    </View>
  );
}

function Legend() {
  const { t } = useTranslation();
  const states: [ChairState, string][] = [
    ['taken', t('seating.taken')],
    ['held', t('seating.held')],
    ['empty', t('seating.empty')],
    ['unusable', t('seating.unusable')],
  ];

  return (
    <View style={styles.legend}>
      {states.map(([state, words]) => (
        <View key={state} style={styles.legendItem}>
          <ChairMark state={state} side={16} />
          <Text size={13} weight="medium" style={styles.secondary}>
            {words}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A field that applies on Enter or on leaving, and says its refusal beside it. */
function ApplyField({
  label,
  value,
  unit,
  refusal,
  off,
  numeric = false,
  onApply,
  testID,
}: {
  label: string;
  value: string;
  unit?: string | undefined;
  refusal: { words: string } | undefined;
  off: boolean;
  numeric?: boolean;
  onApply: (text: string) => void;
  testID: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const apply = () => {
    if (draft == null || off) return;
    if (draft !== value) onApply(draft);
    setDraft(null);
  };

  return (
    <Field label={label} error={refusal?.words} errorAttempt={refusal}>
      <UnitField
        value={draft ?? value}
        unit={unit}
        editable={!off}
        style={off && styles.offInk}
        wrong={refusal != null}
        keyboardType={numeric ? 'numbers-and-punctuation' : 'default'}
        returnKeyType="done"
        onChangeText={setDraft}
        onSubmitEditing={apply}
        onBlur={apply}
        accessibilityLabel={label}
        testID={testID}
      />
    </Field>
  );
}

function SelectBox({
  label,
  value,
  off,
  onOpen,
  testID,
}: {
  label: string;
  value: string;
  off: boolean;
  onOpen: () => void;
  testID: string;
}) {
  return (
    <Field label={label}>
      <Pressable
        onPress={onOpen}
        disabled={off}
        style={({ pressed }) => [styles.select, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityState={{ disabled: off }}
        accessibilityLabel={label}
        accessibilityValue={{ text: value }}
        testID={testID}
      >
        <Text
          size={16}
          weight="medium"
          accessible={false}
          style={[styles.grow, off && styles.offInk]}
        >
          {value}
        </Text>
        {!off && <Glyph name="down" size={16} ink={tokens.colorInkSecondary} weight={2.2} />}
      </Pressable>
    </Field>
  );
}

function Two({ children }: { children: ReactNode }) {
  return <View style={styles.two}>{children}</View>;
}

function Half({ children }: { children: ReactNode }) {
  return <View style={styles.half}>{children}</View>;
}

function ItemFields({
  event,
  seating,
  plan,
  row,
  arrange,
  editable,
  refused,
  named,
  onMark,
}: {
  event: OrganisationEvent;
  seating: Seating;
  plan: SeatingPlan;
  row: ListRow;
  arrange: SeatingArrange;
  editable: boolean;
  refused: string | null;
  named: readonly ColleagueRing[];
  onMark: (row: ListRow, seat: number) => void;
}) {
  const { t } = useTranslation();
  const [select, setSelect] = useState<Select | null>(null);
  const opener = useRef<ViewInstance>(null);
  const locale = dateLocale();
  const system = seating.measurementSystem;
  const { item } = row;
  const off = !editable;
  const text = (kind: FieldKind, cm: number) => fieldText(t, locale, kind, cm, system);
  const cmUnit = system === 'us' ? undefined : metricUnit(locale, 'centimeter');
  const refusal = (key: string) => arrange.refusals[key];
  const lengthSaid = (key: string, kind: 'size' | 'position', typed: string): number | null => {
    const reading = readField(kind, typed, system, locale);

    if (reading.kind === 'cm') return reading.cm;
    if (reading.kind === 'outOfRange' && kind === 'size')
      arrange.refuse(
        key,
        t('seating.tableSizeRange', {
          min: text('size', SEATING_LIMITS.tableSizeMinimumCm),
          max: text('size', SEATING_LIMITS.tableSizeMaximumCm),
        }),
      );
    else if (reading.kind === 'outOfRange')
      arrange.refuse(key, t('seating.outside', { name: arrange.name(row) }));
    else arrange.refuse(key, t(system === 'us' ? 'seating.usHint' : 'seating.lengthLikeMetric'));
    return null;
  };
  const change = (key: string, changes: Record<string, unknown>) => {
    if (item.kind === 'table')
      arrange.write(
        (latest) =>
          api
            .changeSeatingTable(event.id, item.one.id, changes, newestOf(latest, item).one.version)
            .then((one) => one.seating),
        { field: key, item },
      );
    else if (item.kind === 'row')
      arrange.write(
        (latest) =>
          api
            .changeSeatingRow(event.id, item.one.id, changes, newestOf(latest, item).one.version)
            .then((one) => one.seating),
        { field: key, item },
      );
    else
      arrange.write(
        (latest) =>
          api
            .changeSingleSeat(event.id, item.one.id, changes, newestOf(latest, item).one.version)
            .then((one) => one.seating),
        { field: key, item },
      );
  };
  const whole = (key: string, typed: string, range: [number, number], refused: string) => {
    const n = readWhole(typed);
    if (n == null || n < range[0] || n > range[1]) {
      arrange.refuse(key, refused);
      return null;
    }
    return n;
  };
  const section = plan.sections.find((one) => one.id === item.one.sectionId);
  const rotation = item.kind === 'seat' ? 0 : item.one.rotation;
  const turns = item.kind === 'row' || (item.kind === 'table' && !isRoundShape(item.one.shape));
  const title = [
    kindWords(t, row),
    sectionWords(t, plan, row),
    t('seating.listCount', { taken: row.taken, seats: row.seats }),
  ].join(' · ');
  const nameKey = item.kind === 'row' ? 'label' : 'name';
  const nameValue = item.kind === 'row' ? item.one.label : item.one.name;
  const over = overlapsWith(plan, row, arrange.name);

  return (
    <View style={styles.gap}>
      <View>
        <Text size={20} weight="bold" accessibilityRole="header">
          {arrange.name(row)}
        </Text>
        <Text size={14} weight="medium" style={styles.secondary}>
          {title}
        </Text>
      </View>
      {named.map((ring) => (
        <ColleagueNote key={ring.userId} ring={ring} />
      ))}
      {item.kind === 'row' && (
        <RowSeats
          plan={plan}
          row={row}
          chosen={arrange.chair}
          editable={editable}
          refused={refused}
          onChoose={(seat) => arrange.chooseChair(row.id, seat)}
          onMark={onMark}
        />
      )}
      <ApplyField
        label={t(item.kind === 'row' ? 'seating.label' : 'seating.name')}
        value={nameValue}
        refusal={refusal(nameKey)}
        off={off}
        onApply={(typed) => {
          if (typed.trim() === '') {
            arrange.refuse(
              nameKey,
              t(item.kind === 'row' ? 'seating.notSaved' : 'seating.tableBlank'),
            );
            return;
          }
          change(nameKey, { [nameKey]: typed.trim() });
        }}
        testID="seating.field.name"
      />
      <Two>
        <Half>
          <SelectBox
            label={t('seating.section')}
            value={section?.name ?? t('seating.noSection')}
            off={off}
            onOpen={() => setSelect('section')}
            testID="seating.select.section"
          />
        </Half>
        {item.kind === 'table' && (
          <Half>
            <SelectBox
              label={t('seating.shape')}
              value={t(SHAPE_KEY[item.one.shape])}
              off={off}
              onOpen={() => setSelect('shape')}
              testID="seating.select.shape"
            />
          </Half>
        )}
      </Two>
      {item.kind === 'seat' && (
        <SingleSeatState
          plan={plan}
          row={row}
          editable={editable}
          refused={refused}
          onMark={onMark}
        />
      )}
      {item.kind === 'table' && (
        <>
          <Two>
            <Half>
              <ApplyField
                label={t(item.one.shape === 'cocktail' ? 'seating.places' : 'seating.seats')}
                value={String(item.one.seats)}
                refusal={refusal('seats')}
                off={off}
                numeric
                onApply={(typed) => {
                  const seats = whole(
                    'seats',
                    typed,
                    [SEATING_LIMITS.tableSeatsMinimum, SEATING_LIMITS.tableSeatsMaximum],
                    t(
                      item.one.shape === 'cocktail' ? 'seating.placesRange' : 'seating.seatsRange',
                      {
                        min: SEATING_LIMITS.tableSeatsMinimum,
                        max: SEATING_LIMITS.tableSeatsMaximum,
                      },
                    ),
                  );
                  if (seats != null) change('seats', { seats });
                }}
                testID="seating.field.seats"
              />
            </Half>
            {isRoundShape(item.one.shape) ? (
              <Half>
                <ApplyField
                  label={t('seating.diameter')}
                  value={text('size', item.one.widthCm)}
                  unit={cmUnit}
                  refusal={refusal('widthCm')}
                  off={off}
                  numeric
                  onApply={(typed) => {
                    const cm = lengthSaid('widthCm', 'size', typed);
                    if (cm != null) arrange.step(item, { widthCm: cm, lengthCm: cm }, 'widthCm');
                  }}
                  testID="seating.field.diameter"
                />
              </Half>
            ) : (
              <Half>
                <ApplyField
                  label={t('seating.ends')}
                  value={String(item.one.endSeats)}
                  refusal={refusal('endSeats')}
                  off={off}
                  numeric
                  onApply={(typed) => {
                    const ends = whole(
                      'endSeats',
                      typed,
                      [0, item.one.seats],
                      t('seating.endsRange', { max: item.one.seats }),
                    );
                    if (ends != null) change('endSeats', { endSeats: ends });
                  }}
                  testID="seating.field.ends"
                />
              </Half>
            )}
          </Two>
          {!isRoundShape(item.one.shape) && (
            <>
              <Two>
                <Half>
                  <ApplyField
                    label={t('seating.width')}
                    value={text('size', item.one.widthCm)}
                    unit={cmUnit}
                    refusal={refusal('widthCm')}
                    off={off}
                    numeric
                    onApply={(typed) => {
                      const cm = lengthSaid('widthCm', 'size', typed);
                      if (cm != null) arrange.step(item, { widthCm: cm }, 'widthCm');
                    }}
                    testID="seating.field.width"
                  />
                </Half>
                <Half>
                  <ApplyField
                    label={t('seating.length')}
                    value={text('size', item.one.lengthCm)}
                    unit={cmUnit}
                    refusal={refusal('lengthCm')}
                    off={off}
                    numeric
                    onApply={(typed) => {
                      const cm = lengthSaid('lengthCm', 'size', typed);
                      if (cm != null) arrange.step(item, { lengthCm: cm }, 'lengthCm');
                    }}
                    testID="seating.field.length"
                  />
                </Half>
              </Two>
              <Text size={13} weight="medium" style={styles.secondary}>
                {t('seating.endsLine', sidesOf(item.one))}
              </Text>
            </>
          )}
        </>
      )}
      {item.kind === 'row' && (
        <Two>
          <Half>
            <ApplyField
              label={t('seating.seats')}
              value={String(item.one.seats)}
              refusal={refusal('seats')}
              off={off}
              numeric
              onApply={(typed) => {
                const seats = whole(
                  'seats',
                  typed,
                  [SEATING_LIMITS.rowSeatsMinimum, SEATING_LIMITS.rowSeatsMaximum],
                  t('seating.seatsRange', {
                    min: SEATING_LIMITS.rowSeatsMinimum,
                    max: SEATING_LIMITS.rowSeatsMaximum,
                  }),
                );
                if (seats != null) change('seats', { seats });
              }}
              testID="seating.field.seats"
            />
          </Half>
          <Half>
            <ApplyField
              label={t('seating.spacing')}
              value={text('size', item.one.spacingCm)}
              unit={cmUnit}
              refusal={refusal('spacingCm')}
              off={off}
              numeric
              onApply={(typed) => {
                const reading = readField('size', typed, system, locale);
                if (
                  reading.kind !== 'cm' ||
                  reading.cm < SEATING_LIMITS.rowSpacingMinimumCm ||
                  reading.cm > SEATING_LIMITS.rowSpacingMaximumCm
                ) {
                  arrange.refuse(
                    'spacingCm',
                    t('seating.spacingRange', {
                      min: text('size', SEATING_LIMITS.rowSpacingMinimumCm),
                      max: text('size', SEATING_LIMITS.rowSpacingMaximumCm),
                    }),
                  );
                  return;
                }
                change('spacingCm', { spacingCm: reading.cm });
              }}
              testID="seating.field.spacing"
            />
          </Half>
        </Two>
      )}
      <Two>
        <Half>
          <ApplyField
            label={t('seating.across')}
            value={text('position', item.one.xCm)}
            refusal={refusal('xCm')}
            off={off}
            numeric
            onApply={(typed) => {
              const cm = lengthSaid('xCm', 'position', typed);
              if (cm != null) arrange.step(item, { xCm: cm }, 'xCm');
            }}
            testID="seating.field.across"
          />
        </Half>
        <Half>
          <ApplyField
            label={t('seating.down')}
            value={text('position', item.one.yCm)}
            refusal={refusal('yCm')}
            off={off}
            numeric
            onApply={(typed) => {
              const cm = lengthSaid('yCm', 'position', typed);
              if (cm != null) arrange.step(item, { yCm: cm }, 'yCm');
            }}
            testID="seating.field.down"
          />
        </Half>
      </Two>
      {system === 'us' && (
        <Text size={13} weight="medium" style={styles.secondary}>
          {t('seating.usHint')}
        </Text>
      )}
      {turns && (
        <SelectBox
          label={t('seating.rotation')}
          value={t('seating.degrees', { n: rotation })}
          off={off}
          onOpen={() => setSelect('rotation')}
          testID="seating.select.rotation"
        />
      )}
      {refusal('rotation') != null && <Said words={refusal('rotation')!.words} />}
      {refusal('shape') != null && <Said words={refusal('shape')!.words} />}
      {over != null && <Said words={t('seating.overlaps', { name: over })} tone="amber" />}
      <ItemActions event={event} row={row} arrange={arrange} off={off} />
      <Sheet
        open={select != null}
        onClose={() => setSelect(null)}
        scrimLabel={t('seating.close')}
        opener={opener}
        testID="seating.choices"
      >
        {select != null && (
          <Choices
            title={t(`seating.${select}`)}
            choices={choicesOf(t, plan, select, item)}
            off={off}
            onPick={(value) => {
              setSelect(null);
              if (select === 'section')
                change('sectionId', { sectionId: value === '' ? null : value });
              else if (select === 'shape') change('shape', { shape: value });
              else arrange.step(item, { rotation: Number(value) }, 'rotation');
            }}
          />
        )}
      </Sheet>
    </View>
  );
}

function overlapsWith(
  plan: SeatingPlan,
  row: ListRow,
  name: (row: ListRow) => string,
): string | null {
  const other = listRows(plan).find(
    (one) => one.id !== row.id && overlapping(footprintOf(row.item), footprintOf(one.item)),
  );

  return other == null ? null : name(other);
}

function choicesOf(
  t: ReturnType<typeof useTranslation>['t'],
  plan: SeatingPlan,
  select: Select,
  item: FloorItem,
): { value: string; label: string; ink?: string | null; on: boolean }[] {
  if (select === 'section')
    return [
      ...plan.sections.map((one) => ({
        value: one.id,
        label: one.name,
        ink: SECTION_INK[one.colour],
        on: item.one.sectionId === one.id,
      })),
      { value: '', label: t('seating.noSection'), ink: null, on: item.one.sectionId == null },
    ];
  if (select === 'shape')
    return TABLE_SHAPES.map((shape) => ({
      value: shape,
      label: t(SHAPE_KEY[shape]),
      on: item.kind === 'table' && item.one.shape === shape,
    }));
  const rotation = item.kind === 'seat' ? 0 : item.one.rotation;

  return ROTATIONS.map((n) => ({
    value: String(n),
    label: t('seating.degrees', { n }),
    on: rotation === n,
  }));
}

function Choices({
  title,
  choices,
  off,
  onPick,
}: {
  title: string;
  choices: { value: string; label: string; ink?: string | null; on: boolean }[];
  off: boolean;
  onPick: (value: string) => void;
}) {
  return (
    <>
      <View style={styles.choicesHead}>
        <Text size={22} weight="bold" accessibilityRole="header">
          {title}
        </Text>
        {off && <OfflineNote />}
      </View>
      <SheetScrollView style={styles.choiceList} contentContainerStyle={styles.choices}>
        {choices.map((choice) => (
          <Pressable
            key={choice.value}
            onPress={() => onPick(choice.value)}
            disabled={off}
            style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
            accessibilityRole="radio"
            accessibilityState={{ checked: choice.on, disabled: off }}
            accessibilityLabel={choice.label}
            testID={`seating.choice.${choice.value}`}
          >
            <View style={[styles.radio, choice.on && styles.radioOn]} />
            {choice.ink !== undefined && (
              <View
                style={[
                  styles.swatch,
                  choice.ink == null ? styles.swatchNone : { backgroundColor: choice.ink },
                ]}
              />
            )}
            <Text
              size={16}
              weight={choice.on ? 'semibold' : 'medium'}
              accessible={false}
              style={off && styles.offInk}
            >
              {choice.label}
            </Text>
          </Pressable>
        ))}
      </SheetScrollView>
    </>
  );
}

function Said({ words, tone = 'red' }: { words: string; tone?: 'red' | 'amber' }) {
  return (
    <ReadOut words={words}>
      <Text size={14} weight="semibold" style={tone === 'red' ? styles.refused : styles.warned}>
        {words}
      </Text>
    </ReadOut>
  );
}

function ItemActions({
  event,
  row,
  arrange,
  off,
}: {
  event: OrganisationEvent;
  row: ListRow;
  arrange: SeatingArrange;
  off: boolean;
}) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const opener = useRef<ViewInstance>(null);
  const { item } = row;
  const remove =
    item.kind === 'table'
      ? 'seating.deleteTable'
      : item.kind === 'row'
        ? 'seating.deleteRow'
        : 'seating.deleteSeat';
  const duplicate = () =>
    arrange.write(
      async (latest) => {
        const version = newestOf(latest, item).one.version;
        if (item.kind === 'table') {
          const made = await api.duplicateSeatingTable(event.id, item.one.id, version);
          arrange.choose(made.tableId);
          return made.seating;
        }
        if (item.kind === 'row') {
          const made = await api.duplicateSeatingRow(event.id, item.one.id, version);
          arrange.choose(made.rowId);
          return made.seating;
        }
        const made = await api.duplicateSeatingItems(event.id, [
          { kind: 'seat', id: item.one.id, version },
        ]);
        arrange.choose(made.chosen[0] ?? null);
        return made.seating;
      },
      { item },
    );
  const confirm = () => {
    setAsking(false);
    arrange.write(
      (latest) => {
        const { version } = newestOf(latest, item).one;
        return item.kind === 'table'
          ? api.deleteSeatingTable(event.id, item.one.id, version)
          : item.kind === 'row'
            ? api.deleteSeatingRow(event.id, item.one.id, version)
            : api.deleteSingleSeat(event.id, item.one.id, version);
      },
      { item, done: () => arrange.choose(null) },
    );
  };

  return (
    <>
      {!off && (
        <View style={styles.actions}>
          <TextAction
            label={t('seating.duplicate')}
            onPress={duplicate}
            testID="seating.duplicate"
          />
          <TextAction
            label={t(remove)}
            removes
            onPress={() => setAsking(true)}
            testID="seating.delete"
          />
        </View>
      )}
      <Sheet
        open={asking}
        onClose={() => setAsking(false)}
        scrimLabel={t('seating.close')}
        opener={opener}
        testID="seating.ask"
      >
        <View style={styles.ask}>
          <Text size={22} weight="bold" accessibilityRole="header">
            {t('seating.deleteNamed', { name: arrange.name(row) })}
          </Text>
          <Text size={15} weight="medium">
            {row.taken === 0
              ? t('seating.nobodySeated')
              : t('seating.seatedHereGoBack', { count: row.taken })}
          </Text>
          {off && <OfflineNote />}
          <View style={styles.actions}>
            <TextAction
              label={t('seating.keepIt')}
              onPress={() => setAsking(false)}
              testID="seating.ask.keep"
            />
            {!off && (
              <TextAction
                label={t('seating.deleteNamedGo', { name: arrange.name(row) })}
                removes
                onPress={confirm}
                testID="seating.ask.confirm"
              />
            )}
          </View>
        </View>
      </Sheet>
    </>
  );
}

function RoomSettings({
  event,
  seating,
  plan,
  arrange,
  off,
  onDeletePlan,
}: {
  event: OrganisationEvent;
  seating: Seating;
  plan: SeatingPlan;
  arrange: SeatingArrange;
  off: boolean;
  onDeletePlan: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const system = seating.measurementSystem;
  const room = (key: 'widthCm' | 'lengthCm', typed: string) => {
    const reading = readField('room', typed, system, locale);
    if (reading.kind !== 'cm') {
      arrange.refuse(
        key,
        reading.kind === 'outOfRange'
          ? t('seating.roomRange', {
              min: fieldText(t, locale, 'room', 200, system),
              max: fieldText(t, locale, 'room', 50_000, system),
            })
          : t(system === 'us' ? 'seating.usHint' : 'seating.lengthLikeMetric'),
      );
      return;
    }
    arrange.write(
      (latest) =>
        api.changeSeatingRoom(
          event.id,
          { [key]: reading.cm },
          latest?.plan?.version ?? plan.version,
        ),
      {
        field: key,
      },
    );
  };

  return (
    <View style={styles.gap}>
      <BackHead
        title={t('seating.roomSettings')}
        onBack={() => arrange.setShows({ kind: 'room' })}
      />
      <ApplyField
        label={t('seating.roomName')}
        value={plan.roomName ?? ''}
        refusal={arrange.refusals.roomName}
        off={off}
        onApply={(typed) =>
          arrange.write(
            (latest) =>
              api.changeSeatingRoom(
                event.id,
                { roomName: typed.trim() === '' ? null : typed.trim() },
                latest?.plan?.version ?? plan.version,
              ),
            { field: 'roomName' },
          )
        }
        testID="seating.field.roomName"
      />
      <Two>
        <Half>
          <ApplyField
            label={t('seating.width')}
            value={fieldText(t, locale, 'room', plan.widthCm, system)}
            unit={system === 'us' ? undefined : metricUnit(locale, 'meter')}
            refusal={arrange.refusals.widthCm}
            off={off}
            numeric
            onApply={(typed) => room('widthCm', typed)}
            testID="seating.field.roomWidth"
          />
        </Half>
        <Half>
          <ApplyField
            label={t('seating.length')}
            value={fieldText(t, locale, 'room', plan.lengthCm, system)}
            unit={system === 'us' ? undefined : metricUnit(locale, 'meter')}
            refusal={arrange.refusals.lengthCm}
            off={off}
            numeric
            onApply={(typed) => room('lengthCm', typed)}
            testID="seating.field.roomLength"
          />
        </Half>
      </Two>
      {system === 'us' && (
        <Text size={13} weight="medium" style={styles.secondary}>
          {t('seating.usHint')}
        </Text>
      )}
      <Text size={13} weight="medium" style={styles.secondary}>
        {t('seating.appliesOnLeave')}
      </Text>
      <TextAction
        label={t('seating.deletePlan')}
        removes
        off={off}
        onPress={onDeletePlan}
        testID="seating.deletePlan"
      />
    </View>
  );
}

function BackHead({ title, onBack }: { title: string; onBack: () => void }) {
  const { t } = useTranslation();

  return (
    <View style={styles.head}>
      <Pressable
        onPress={onBack}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('seating.back')}
        testID="seating.back"
      >
        <View style={styles.backMark}>
          <Glyph name="chevron" size={18} ink={tokens.colorInk} weight={2.4} />
        </View>
      </Pressable>
      <Text size={17} weight="bold" accessibilityRole="header" style={styles.grow}>
        {title}
      </Text>
    </View>
  );
}

function CloseHead({
  title,
  onClose,
  focusOnOpen,
}: {
  title: string;
  onClose: () => void;
  focusOnOpen: boolean;
}) {
  const { t } = useTranslation();
  const heading = useRef<TextHandle>(null);
  const laidOut = useRef(false);
  const closing = useRef(false);

  const focusHeading = () => {
    const target = heading.current;
    if (laidOut.current || target == null) return;
    laidOut.current = true;
    if (screenReaderNow() === false) return;
    void focusScreenReaderWithFallback(target, () => (closing.current ? null : heading.current));
  };

  return (
    <View style={styles.head}>
      <Text
        ref={heading}
        onLayout={focusOnOpen ? focusHeading : undefined}
        size={20}
        weight="bold"
        accessibilityRole="header"
        style={[styles.grow, styles.title]}
      >
        {title}
      </Text>
      <Pressable
        onPress={() => {
          closing.current = true;
          onClose();
        }}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('seating.close')}
        testID="seating.section.close"
      >
        <Glyph name="x" size={18} ink={tokens.colorInk} weight={2.4} />
      </Pressable>
    </View>
  );
}

function SectionForm({
  event,
  plan,
  arrange,
  off,
  layout,
  manageAddSectionFocus,
  onClose,
}: {
  event: OrganisationEvent;
  plan: SeatingPlan;
  arrange: SeatingArrange;
  off: boolean;
  layout:
    ((headAndName: ReactNode, colourField: ReactNode, buttons: ReactNode) => ReactNode) | undefined;
  manageAddSectionFocus: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const editing =
    arrange.shows.kind === 'sectionEdit'
      ? (plan.sections.find((one) =>
          arrange.shows.kind === 'sectionEdit' ? one.id === arrange.shows.id : false,
        ) ?? null)
      : null;
  const [name, setName] = useState(editing?.name ?? '');
  const [colour, setColour] = useState<SectionColour>(
    editing?.colour ??
      leastUsedColour(
        SECTION_COLOURS,
        plan.sections.map((one) => one.colour),
      ),
  );
  const [asking, setAsking] = useState(false);
  const opener = useRef<ViewInstance>(null);
  const nameField = useRef<TextInputInstance>(null);
  const cancelClose = useRef<(() => void) | null>(null);
  const adding = useRef(false);

  useLayoutEffect(() => () => cancelClose.current?.(), []);

  const checked = (typed: string): string | null => {
    const trimmed = typed.trim();
    if (trimmed === '') return t('seating.sectionBlank');
    if (trimmed.length > SEATING_LIMITS.sectionNameMaximum) return t('seating.sectionLong');
    if (
      plan.sections.some(
        (one) =>
          one.id !== editing?.id && one.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
      )
    )
      return t('seating.sectionTaken', { name: trimmed });
    return null;
  };
  const back = () => {
    arrange.clearRefusal('section');
    arrange.setShows({ kind: 'room' });
  };
  const close = () => {
    if (cancelClose.current != null) return;
    const finishClose = () => {
      onClose();
      back();
    };
    if (manageAddSectionFocus && screenReaderNow() !== false && Keyboard.isVisible()) {
      cancelClose.current = putKeysDownThen(finishClose, SETTLED_MS, nameField.current);
      return;
    }
    finishClose();
  };
  const addSection = () => {
    if (off || adding.current || cancelClose.current != null) return;
    const refused = checked(name);
    if (refused != null) {
      arrange.refuse('section', refused);
      return;
    }
    adding.current = true;
    void arrange
      .write(() => api.addSeatingSection(event.id, { name: name.trim(), colour }), {
        field: 'section',
        done: back,
      })
      .finally(() => {
        adding.current = false;
      });
  };
  const changeSection = (changes: { name?: string; colour?: SectionColour }) => {
    if (editing == null) return;
    arrange.write(
      (latest) =>
        api.changeSeatingSection(
          event.id,
          editing.id,
          changes,
          latest?.plan?.sections.find((one) => one.id === editing.id)?.version ?? editing.version,
        ),
      {
        field: 'section',
      },
    );
  };

  const headAndName = (
    <>
      {editing == null ? (
        <CloseHead
          title={t('seating.addASection')}
          focusOnOpen={manageAddSectionFocus}
          onClose={close}
        />
      ) : (
        <BackHead title={editing.name} onBack={back} />
      )}
      <Field
        label={t('seating.name')}
        error={arrange.refusals.section?.words}
        errorAttempt={arrange.refusals.section}
      >
        <TextField
          ref={nameField}
          value={name}
          editable={!off}
          style={off && styles.offInk}
          wrong={arrange.refusals.section != null}
          onChangeText={(typed) => {
            setName(typed);
            arrange.clearRefusal('section');
          }}
          onBlur={() => {
            if (off || editing == null || name.trim() === editing.name) return;
            const refused = checked(name);
            if (refused != null) arrange.refuse('section', refused);
            else changeSection({ name: name.trim() });
          }}
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
          onSubmitEditing={editing == null ? addSection : undefined}
          accessibilityLabel={t('seating.name')}
          testID="seating.field.section"
        />
      </Field>
    </>
  );
  const colourField = (
    <>
      <Text size={15} weight="semibold">
        {t('seating.colour')}
      </Text>
      <View style={styles.colours} accessibilityRole="radiogroup">
        {SECTION_COLOURS.map((one) => (
          <Pressable
            key={one}
            onPress={() => {
              setColour(one);
              if (editing != null) changeSection({ colour: one });
            }}
            disabled={off}
            style={styles.colour}
            accessibilityRole="radio"
            accessibilityState={{ checked: colour === one, disabled: off }}
            accessibilityLabel={t(`seating.colours.${one}`)}
            testID={`seating.colour.${one}`}
          >
            <RadioMark on={colour === one} />
            <View style={[styles.colourFill, { backgroundColor: SECTION_INK[one] }]} />
            <Text
              size={15}
              weight={colour === one ? 'semibold' : 'medium'}
              accessible={false}
              numberOfLines={linesFor(t(`seating.colours.${one}`))}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              style={[styles.grow, off && styles.offInk]}
            >
              {breakableName(t(`seating.colours.${one}`))}
            </Text>
          </Pressable>
        ))}
      </View>
    </>
  );
  const buttons = (
    <View style={styles.pair}>
      <Pill
        label={t('seating.cancel')}
        kind="secondary"
        full={false}
        height={tokens.sizeHit}
        onPress={back}
        testID="seating.section.cancel"
      />
      <Pill
        label={t('seating.addSection')}
        kind={off ? 'off' : 'primary'}
        full={false}
        height={tokens.sizeHit}
        onPress={addSection}
        testID="seating.section.add"
      />
    </View>
  );

  if (layout != null) return layout(headAndName, colourField, buttons);

  return (
    <View style={styles.gap}>
      {headAndName}
      {colourField}
      {editing == null ? (
        buttons
      ) : (
        <>
          <Text size={13} weight="medium" style={styles.secondary}>
            {t('seating.appliesOnLeaveOrPick')}
          </Text>
          <TextAction
            label={t('seating.deleteSectionDots')}
            removes
            off={off}
            onPress={() => setAsking(true)}
            testID="seating.section.delete"
          />
          <Sheet
            open={asking}
            onClose={() => setAsking(false)}
            scrimLabel={t('seating.close')}
            opener={opener}
            testID="seating.ask"
          >
            <View style={styles.ask}>
              <Text size={22} weight="bold" accessibilityRole="header">
                {t('seating.deleteNamed', { name: editing.name })}
              </Text>
              <Text size={15} weight="medium">
                {t('seating.sectionStays')}
              </Text>
              {off && <OfflineNote />}
              <View style={styles.actions}>
                <TextAction
                  label={t('seating.keepIt')}
                  onPress={() => setAsking(false)}
                  testID="seating.ask.keep"
                />
                {!off && (
                  <TextAction
                    label={t('seating.deleteSection')}
                    removes
                    onPress={() => {
                      setAsking(false);
                      arrange.write(() => api.deleteSeatingSection(event.id, editing.id), {
                        done: back,
                      });
                    }}
                    testID="seating.ask.confirm"
                  />
                )}
              </View>
            </View>
          </Sheet>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  gap: { gap: 14 },
  gapSmall: { gap: tokens.spaceSm },
  secondary: { color: tokens.colorInkSecondary },
  offInk: { color: tokens.colorInkTertiary },
  pressed: { opacity: tokens.opacityPressed },
  head: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  switchRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  sectionRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  swatch: { width: SWATCH, height: SWATCH, borderRadius: 4 },
  swatchNone: { borderWidth: 1.5, borderColor: tokens.seatEdge },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: tokens.spaceSm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  two: { flexDirection: 'row', gap: tokens.spaceMd },
  half: { flex: 1, minWidth: 0 },
  select: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.spaceMd,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorCard,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceXl },
  refused: { color: tokens.colorAttention },
  warned: { color: tokens.colorAttention },
  choicesHead: {
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceXl,
    paddingBottom: tokens.spaceXxs,
  },
  choiceList: { flexGrow: 0, flexShrink: 1 },
  choices: {
    gap: tokens.spaceXxs,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.space3xl,
  },
  choice: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: tokens.colorFieldBorder,
  },
  radioOn: { borderWidth: 7, borderColor: tokens.colorAccent },
  ask: { gap: tokens.spaceLg, padding: tokens.spaceXxl },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  backMark: { transform: [{ rotate: '180deg' }] },
  title: { letterSpacing: 20 * -0.015, lineHeight: 24 },
  close: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  colours: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceLg },
  colour: {
    width: '46%',
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  colourFill: { width: 16, height: 16, borderRadius: 8 },
  pair: { flexDirection: 'row', gap: tokens.spaceMd },
});
