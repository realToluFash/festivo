import { weekdayNames } from '@soirely/domain';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EventSquare, MeetingShape } from '../../components/CalendarWeeks.tsx';
import { eventColour } from '../../components/EventMesh.tsx';
import { Text } from '../../components/Text.tsx';
import { PHONE_WEEK, WIDE_WEEK, type WeekLook, rowsTop } from '../../kit/calendar.ts';
import { tokens } from '../../theme/tokens.ts';

export interface MonthLine {
  date: number;
  day: string;
  kind: 'event' | 'milestone' | 'consultation';
  time: string;
  title: string;
}

const TODAY = 18;
const LEAD = 6;
const WEEKS = 6;
const MONDAY = 1;
const MESHES = ['rose', 'teal', 'amber'] as const;

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

export function ConsultationMonth({
  lines,
  wide,
  locale,
  onOpen,
}: {
  lines: readonly MonthLine[];
  wide: boolean;
  locale: string;
  onOpen: (line: MonthLine) => void;
}) {
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState<number | null>(19);
  const look = wide ? WIDE_WEEK : PHONE_WEEK;
  const cw = width / 7;
  const names = weekdayNames(locale, MONDAY, wide ? 'short' : 'narrow');
  const kinds = (['event', 'milestone', 'consultation'] as const).filter((kind) =>
    lines.some((line) => line.kind === kind),
  );
  const opened = lines.filter((line) => line.date === open);

  return (
    <View style={styles.month} testID="consultations.month">
      <Text size={22} weight="bold">
        November 2026
      </Text>
      <View style={styles.bleed} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {width > 0 && (
          <>
            <View {...hidden} style={styles.heads}>
              {names.map((name, index) => (
                <Text
                  accessible={false}
                  key={index}
                  size={12}
                  weight="semibold"
                  numberOfLines={1}
                  style={[styles.secondary, styles.head, { width: cw }, !wide && styles.centred]}
                >
                  {name}
                </Text>
              ))}
            </View>
            {Array.from({ length: WEEKS }, (_, week) => (
              <Week
                key={week}
                week={week}
                cw={cw}
                wide={wide}
                look={look}
                lines={lines}
                open={open}
                onDay={setOpen}
              />
            ))}
          </>
        )}
      </View>
      {!wide && kinds.length > 0 && <Key kinds={kinds} />}
      {open != null && (
        <View style={styles.dayList} testID="consultations.month.day">
          <Text size={17} weight="bold">
            {opened[0]?.day ?? dayWords(open)}
          </Text>
          {opened.length === 0 ? (
            <Text size={15} weight="medium" style={styles.secondary}>
              Nothing on this day.
            </Text>
          ) : (
            opened.map((line) => (
              <Pressable
                key={line.title}
                onPress={() => onOpen(line)}
                style={styles.dayRow}
                accessibilityRole="link"
                accessibilityLabel={`${line.time}, ${line.title}, ${KIND_WORD[line.kind]}`}
                testID={`consultations.month.day.${line.kind}`}
              >
                <KindShape kind={line.kind} />
                <View style={styles.grow}>
                  <Text size={16} weight="semibold">
                    {line.title}
                  </Text>
                  <Text size={14} weight="medium" style={[styles.secondary, styles.figures]}>
                    {line.time}
                  </Text>
                </View>
              </Pressable>
            ))
          )}
        </View>
      )}
    </View>
  );
}

const KIND_WORD = { event: 'Event', milestone: 'Milestone', consultation: 'Consultation' };

function dayWords(date: number): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2026, 10, date)));
}

function Week({
  week,
  cw,
  wide,
  look,
  lines,
  open,
  onDay,
}: {
  week: number;
  cw: number;
  wide: boolean;
  look: WeekLook;
  lines: readonly MonthLine[];
  open: number | null;
  onDay: (date: number) => void;
}) {
  const dates = Array.from({ length: 7 }, (_, col) => week * 7 + col - LEAD + 1);
  const lanes = Math.max(1, ...dates.map((date) => lines.filter((l) => l.date === date).length));
  const height = Math.max(look.minH, rowsTop(look) + lanes * (look.rowH + look.gap) + look.padB);

  return (
    <View style={[styles.week, { height }]}>
      <View style={styles.rule} />
      {dates.map((date, col) => {
        const inMonth = date >= 1 && date <= 30;
        const here = lines.filter((line) => line.date === date);

        return (
          <Pressable
            key={date}
            disabled={!inMonth}
            onPress={() => onDay(date)}
            style={[styles.day, { left: col * cw, width: cw, height }]}
            accessibilityRole="button"
            accessibilityLabel={
              inMonth
                ? [
                    dayWords(date),
                    ...here.map((l) => `${l.time} ${l.title}, ${KIND_WORD[l.kind]}`),
                  ].join(', ')
                : undefined
            }
            accessibilityState={{ selected: open === date }}
            testID={inMonth ? `consultations.month.${date}` : undefined}
          >
            {inMonth && open === date && <View style={styles.lit} />}
            {col > 0 && <View style={styles.between} />}
            {inMonth && (
              <View
                style={[
                  styles.disc,
                  { top: look.padT, width: look.numH, height: look.numH },
                  date === TODAY && styles.discToday,
                ]}
              >
                <Text
                  size={13}
                  weight={date === TODAY ? 'bold' : 'semibold'}
                  style={[styles.figures, date === TODAY && styles.onDark]}
                >
                  {date}
                </Text>
              </View>
            )}
            {inMonth &&
              here.map((line, lane) => (
                <Piece
                  key={line.title}
                  line={line}
                  cw={cw}
                  wide={wide}
                  top={rowsTop(look) + lane * (look.rowH + look.gap)}
                  rowH={look.rowH}
                />
              ))}
          </Pressable>
        );
      })}
    </View>
  );
}

function Piece({
  line,
  cw,
  wide,
  top,
  rowH,
}: {
  line: MonthLine;
  cw: number;
  wide: boolean;
  top: number;
  rowH: number;
}) {
  const size = wide ? 12.5 : 12;

  if (line.kind === 'event')
    return (
      <View {...hidden} style={[styles.bar, { top, left: 2, width: cw - 4, height: rowH }]}>
        <View
          style={[
            styles.stripe,
            { backgroundColor: eventColour({ mesh: MESHES[line.date % 3] ?? 'rose' }) },
          ]}
        />
        <Text
          accessible={false}
          size={size}
          weight="semibold"
          numberOfLines={1}
          style={[styles.grow, { lineHeight: rowH }]}
        >
          {line.title}
        </Text>
      </View>
    );

  const meeting = line.kind === 'consultation';
  const words = wide ? `${line.time} ${line.title}` : line.time;

  return (
    <View
      {...hidden}
      style={[
        styles.mark,
        meeting && wide && styles.chip,
        meeting && !wide ? styles.tight : null,
        meeting && !wide ? { left: 2, width: cw - 4 } : { left: 5, width: cw - 9 },
        { top, height: rowH },
      ]}
      testID={meeting ? `consultations.month.mark.${line.date}` : undefined}
    >
      {meeting ? <MeetingShape side={wide ? 12 : 10} /> : <EventSquare />}
      <Text
        accessible={false}
        size={size}
        weight="medium"
        numberOfLines={1}
        style={[
          styles.grow,
          meeting && wide ? styles.ink : styles.secondary,
          styles.figures,
          { lineHeight: rowH - (meeting && wide ? 2 : 0) },
        ]}
      >
        {words}
      </Text>
    </View>
  );
}

function KindShape({ kind }: { kind: MonthLine['kind'] }) {
  if (kind === 'consultation') return <MeetingShape side={10} />;
  if (kind === 'milestone') return <EventSquare />;

  return (
    <View style={styles.keyBar}>
      <View style={[styles.stripe, { backgroundColor: eventColour({ mesh: 'rose' }) }]} />
    </View>
  );
}

function Key({ kinds }: { kinds: readonly MonthLine['kind'][] }) {
  return (
    <View {...hidden} style={styles.key} testID="consultations.month.key">
      {kinds.map((kind) => (
        <View key={kind} style={styles.keyItem}>
          <KindShape kind={kind} />
          <Text accessible={false} size={12} weight="semibold" style={styles.secondary}>
            {KIND_WORD[kind]}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  month: { gap: tokens.spaceSm },
  bleed: { marginHorizontal: -(tokens.space3xl - tokens.spaceXxl) },
  grow: { flex: 1, minWidth: 0 },
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
  onDark: { color: tokens.colorInkOnDark },
  figures: { fontVariant: ['tabular-nums'] },
  centred: { textAlign: 'center' },
  heads: { flexDirection: 'row' },
  head: { paddingLeft: tokens.spaceXxs, lineHeight: 22 },
  week: { position: 'relative' },
  rule: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: tokens.colorBorder,
  },
  day: { position: 'absolute', top: 0 },
  lit: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 1,
    right: 1,
    borderRadius: tokens.spaceLg,
    backgroundColor: tokens.colorAccentTint,
  },
  between: {
    position: 'absolute',
    left: 0,
    top: 1,
    bottom: 0,
    width: 1,
    backgroundColor: tokens.colorBorder,
    opacity: 0.6,
  },
  disc: {
    position: 'absolute',
    left: tokens.spaceXxs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
  },
  discToday: { backgroundColor: tokens.colorAccent },
  bar: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 7,
    paddingRight: 5,
    overflow: 'hidden',
    borderRadius: 4,
    backgroundColor: tokens.colorCard,
  },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  mark: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
  },
  tight: { gap: tokens.spaceHair },
  chip: {
    paddingHorizontal: tokens.spaceXxs,
    borderWidth: 1,
    borderColor: tokens.colorAccent,
    borderRadius: 4,
    backgroundColor: tokens.colorCard,
  },
  key: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceLg,
    rowGap: tokens.spaceXxs,
    paddingTop: tokens.spaceSm,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  keyItem: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
  keyBar: {
    width: 14,
    height: 10,
    overflow: 'hidden',
    borderRadius: 3,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  dayList: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorCard,
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    minHeight: tokens.sizeHit,
  },
});
