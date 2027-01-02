import {
  type Freshness,
  type GoingItem,
  type GoingSection,
  type GoingTray,
  type GoingWaiter,
  type HowItsGoingRead,
  type RoomAlertRead,
  alertButton,
  alertTeamPlace,
  countsSection,
  giveCandidates,
  goingSectionOf,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../api.ts';
import { blockName } from '../kit/blockName.ts';
import { flagWords } from '../kit/flagWords.ts';
import { alertWords, givenLine, itemName } from '../kit/goingWords.ts';
import { type CountKey, askCountLine, shownCounts } from '../kit/runOutWords.ts';
import { useHowItsGoing } from '../kit/useHowItsGoing.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { type Shape, ShapeMark } from './FloorScreen.tsx';
import { Glyph, type GlyphName } from './Glyph.tsx';
import { useReadOut } from './ReadOut.tsx';
import { Refusal, RunOutPanel, useRunOutChoice } from './RunOutPanel.tsx';
import { Sheet } from './Sheet.tsx';
import { StatusChip } from './StatusChip.tsx';
import { Text } from './Text.tsx';

export type PausedAlert = Extract<RoomAlertRead, { kind: 'paused' }>;

export type RunOutAlert = Extract<RoomAlertRead, { kind: 'runOut' }>;

/** An offline refusal leaves once the strip reads Connected again; a 409's line stays. */
interface Refused {
  line: string;
  offline: boolean;
}

const ALERT_GLYPH: Record<RoomAlertRead['kind'], GlyphName> = {
  request: 'request',
  behind: 'behind',
  allergy: 'undo',
  nobody: 'userX',
  heldUp: 'hourglass',
  leftBehind: 'flag',
  stationNobody: 'userX',
  paused: 'pause',
  runOut: 'slash',
};

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** The section Queue shows (sc-36033): with service.manage, each section row picks it. The queue sits beside the Sections card on a tablet on its side, under it upright, and on a phone it is a sheet the row opens. */
export interface GoingQueue {
  selected: string | null;
  onSelect: (section: string, row: ViewInstance | null) => void;
  /** Each section's row as it is drawn, so a sheet left open still has a row to hand focus back to. */
  onRow?: (section: string, row: ViewInstance) => void;
  /** `withList` while the Sections card is not drawn, when the queue lists the sections itself. */
  renderPanel: (withList: boolean) => ReactNode;
}

type Part = 'course' | 'sections' | 'kitchen' | 'alerts' | 'earlier';

/** How it's going (sc-34107), service.manage's view of the current course: one column on a phone, two on a tablet on its side, read column by column. */
export function ServiceGoing({
  eventId,
  freshness,
  wide,
  started = true,
  giveFirst = null,
  onGiveOpened,
  onGoToTable,
  onTeam,
  queue,
}: {
  eventId: string;
  freshness: Freshness;
  wide: boolean;
  /** Without it only the queue is drawn, in the place it keeps once service is on. */
  started?: boolean;
  queue?: GoingQueue | undefined;
  /** A paused tray's alert pressed on Plan or List, whose Give to… opens once the read is in. */
  giveFirst?: string | null;
  onGiveOpened?: () => void;
  onGoToTable: (alert: RoomAlertRead & { table: string }) => void;
  /** Team on an alert's section or station (sc-36034), with service.manage. */
  onTeam?: ((place: string) => void) | undefined;
}) {
  const { t } = useTranslation();
  const { seen, readAgain } = useHowItsGoing(eventId);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [say, setSay] = useState<{ words: string; n: number } | null>(null);
  const [give, setGive] = useState<PausedAlert | null>(null);
  const opener = useRef<ViewInstance | null>(null);
  const heard = useRef<Set<string> | null>(null);
  const [runOutRefused, setRunOutRefused] = useState<Refused | null>(null);
  const online = freshness.state !== 'noConnection';
  if (online && refused?.offline === true) setRefused(null);
  if (online && runOutRefused?.offline === true) setRunOutRefused(null);
  const choice = useRunOutChoice({
    eventId,
    freshness,
    source: seen.kind === 'shown' ? seen.read : null,
    onRefused: (line, offline) => {
      setRunOutRefused({ line, offline });
      announce(line);
    },
    onSaid: announce,
    onChanged: () => void readAgain(),
  });

  useReadOut(say?.words ?? null, { answer: say?.n ?? 0 });

  const alerts = seen.kind === 'shown' ? seen.read.alerts : null;
  const alertIds = alerts?.map((one) => one.id).join('|') ?? '';
  useEffect(() => {
    if (alerts == null) return;
    const before = heard.current;
    heard.current = new Set(alerts.map((one) => one.id));
    const fresh = before == null ? null : alerts.find((one) => !before.has(one.id));
    if (fresh != null) announce(alertWords(t, fresh, () => '').title);
    // Only a change in which alerts are listed is announced.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertIds]);

  function announce(words: string): void {
    setSay((was) => ({ words, n: (was?.n ?? 0) + 1 }));
  }

  const pressed =
    giveFirst == null || alerts == null ? null : alerts.find((one) => one.id === giveFirst);
  const giving = give ?? (pressed?.kind === 'paused' ? pressed : null);

  if (started && seen.kind === 'loading')
    return (
      <View accessible accessibilityLabel={t('service.room.loading')} testID="going.loading">
        <View style={[styles.skeleton, { height: 160 }]} />
      </View>
    );
  const read = started && seen.kind === 'shown' ? seen.read : null;
  const going = read?.course == null || read.counts == null ? null : read;
  const nameOf = (key: string) => {
    const table = going?.tables.find((one) => one.key === key);

    return table == null ? '' : blockName(t, table);
  };

  function refuseOffline(): boolean {
    if (online) return false;
    setRefused({ line: t('service.going.offline'), offline: true });
    announce(t('service.going.offline'));

    return true;
  }

  async function pause(waiter: GoingWaiter, tray: GoingTray): Promise<void> {
    if (refuseOffline()) return;
    setRefused(null);
    try {
      await api.leadPauseTray(
        eventId,
        tray.id,
        tray.waiter?.id ?? '',
        { plates: tray.expected },
        randomUUID(),
      );
      announce(t('service.going.saidPaused', { name: waiter.name, table: nameOf(tray.table) }));
    } catch (error) {
      setRefused({ line: givenLine(t, error) ?? t('service.going.failed'), offline: false });
    }
    await readAgain();
  }

  function choose(
    item: { key: string; name: string | null; waiting: number },
    course: string,
    from: ViewInstance | null,
  ) {
    setRunOutRefused(null);
    void choice.open(
      course,
      { key: item.key, name: itemName(t, item.name), waiting: item.waiting },
      from,
    );
  }

  const closeGive = () => {
    setGive(null);
    onGiveOpened?.();
  };

  const courseId = going?.course?.id ?? '';
  const parts: Partial<Record<Part, ReactNode>> =
    going == null
      ? {}
      : {
          course: <Course read={going} wide={wide} />,
          sections: (
            <View style={styles.card} testID="going.sections">
              <Text size={20} weight="bold" accessibilityRole="header">
                {t('service.going.sections')}
              </Text>
              <Text size={14} style={styles.secondary}>
                {t('service.going.sectionsMeta')}
              </Text>
              {going.sections.map((section, at) => (
                <SectionRow
                  key={section.id}
                  section={section}
                  first={at === 0}
                  nameOf={nameOf}
                  onPause={(waiter, tray) => void pause(waiter, tray)}
                  selected={queue == null ? null : section.id === queue.selected}
                  onSelect={(row) => queue?.onSelect(section.id, row)}
                  onRow={(row) => queue?.onRow?.(section.id, row)}
                />
              ))}
            </View>
          ),
          kitchen: (
            <Kitchen
              items={going.kitchen}
              onChoose={(item, from) => choose(item, item.course?.id ?? courseId, from)}
            />
          ),
          alerts: (
            <View style={styles.card} testID="going.alerts">
              <Text size={20} weight="bold" accessibilityRole="header">
                {t('service.room.alerts.title')}
              </Text>
              <Text size={14} style={styles.secondary}>
                {t('service.room.alerts.newestFirst')}
              </Text>
              {going.alerts.length === 0 ? (
                <Text size={15} style={styles.secondary}>
                  {t('service.room.alerts.none')}
                </Text>
              ) : (
                going.alerts.map((alert, at) => (
                  <AlertRow
                    key={alert.id}
                    alert={alert}
                    first={at === 0}
                    nameOf={nameOf}
                    onGive={(paused, ref) => {
                      if (refuseOffline()) return;
                      setRefused(null);
                      opener.current = ref;
                      setGive(paused);
                    }}
                    onGo={onGoToTable}
                    onTeam={onTeam}
                    onChoose={(runOut, from) =>
                      choose({ ...runOut.item, waiting: runOut.waiting }, runOut.course.id, from)
                    }
                  />
                ))
              )}
            </View>
          ),
          earlier: going.earlier.length > 0 && (
            <View style={styles.card} testID="going.earlier">
              <Text size={20} weight="bold" accessibilityRole="header">
                {t('service.going.earlier')}
              </Text>
              {going.earlier.map((one, at) => (
                <View key={one.course.id} style={[styles.earlier, at > 0 && styles.sep]}>
                  <View {...hidden}>
                    <Glyph name="tick" size={16} ink={tokens.colorInkSecondary} />
                  </View>
                  <Text size={15} weight="medium" style={styles.grow}>
                    {t('service.going.earlierLine', {
                      course: one.course.name,
                      served: one.served,
                      due: one.due,
                      count: one.minutes,
                    })}
                  </Text>
                </View>
              ))}
            </View>
          ),
        };

  const queuePanel = queue?.renderPanel(going == null);

  return (
    <View style={styles.going} collapsable={false} testID={going == null ? undefined : 'going'}>
      {started && seen.kind === 'failed' && (
        <View accessibilityRole="alert" style={styles.refused} testID="going.failed">
          <Glyph name="alert" ink={tokens.colorInk} />
          <Text size={15} weight="semibold" style={styles.grow}>
            {t('service.going.loadFailed')}
          </Text>
        </View>
      )}
      {refused != null && (
        <View accessibilityRole="alert" style={styles.refused} testID="going.refused">
          <Glyph name={online ? 'info' : 'wifiOff'} ink={tokens.colorInk} />
          <Text size={15} weight="semibold" style={styles.grow}>
            {refused.line}
          </Text>
        </View>
      )}
      <Refusal words={runOutRefused?.line ?? ''} offline={!online} />
      {wide ? (
        <>
          {parts.course}
          <View style={styles.columns} collapsable={false}>
            {/* Not collapsable, so VoiceOver reads the left column, then the right, whatever the cards' heights. */}
            {going != null && (
              <View style={styles.column} collapsable={false}>
                {parts.sections}
                {parts.earlier}
              </View>
            )}
            <View style={styles.column} collapsable={false}>
              {queuePanel}
              {parts.kitchen}
              {parts.alerts}
            </View>
          </View>
        </>
      ) : (
        (['course', 'sections', 'queue', 'kitchen', 'alerts', 'earlier'] as const).map((part) => (
          <Fragment key={part}>{part === 'queue' ? queuePanel : parts[part]}</Fragment>
        ))
      )}
      {going != null && (
        <GiveSheet
          eventId={eventId}
          read={going}
          paused={giving}
          nameOf={nameOf}
          online={online}
          opener={opener}
          onClose={closeGive}
          onTeam={
            onTeam == null
              ? undefined
              : (section) => {
                  // Team takes the screen reader's focus, so the sheet has no opener to hand it back to.
                  opener.current = null;
                  closeGive();
                  onTeam(section);
                }
          }
          onGiven={(said) => {
            closeGive();
            announce(said);
            void readAgain();
          }}
        />
      )}
      {going != null && <RunOutPanel {...choice.panel} stamp={going} />}
    </View>
  );
}

const COUNT_SHAPE: Record<Exclude<CountKey, 'choice'>, Shape> = {
  onTray: 'dot',
  kitchen: 'hatched',
  toServe: 'ring',
  served: 'filled',
};

const BAR_PART = {
  choice: { backgroundColor: tokens.colorInk },
  served: { backgroundColor: tokens.colorAccent },
  onTray: { backgroundColor: tokens.colorAccentTintBorder },
  kitchen: { backgroundColor: tokens.colorTrack },
  toServe: { backgroundColor: tokens.colorTrack },
} as const;

function Course({ read, wide }: { read: HowItsGoingRead; wide: boolean }) {
  const { t } = useTranslation();
  const counts = read.counts;
  if (counts == null || read.course == null) return null;
  const parts = shownCounts(counts).map((key) => ({
    key,
    word: key === 'choice' ? t('service.going.runOut.count') : t(`service.going.${key}`),
    n: counts[key],
  }));

  return (
    <View style={styles.card} testID="going.course">
      <Text size={13} weight="semibold" style={[styles.kicker, styles.upper]}>
        {t('service.going.nowCourse', { course: read.course.name })}
      </Text>
      <Text size={24} weight="bold" accessibilityRole="header">
        {t('service.going.courseLine', {
          served: counts.served,
          count: counts.due,
          course: read.course.name,
        })}
      </Text>
      <View style={styles.bar} {...hidden}>
        {[...parts]
          .reverse()
          .filter((part) => part.n > 0)
          .map((part) => (
            <View key={part.key} style={[styles.barPart, BAR_PART[part.key], { flex: part.n }]} />
          ))}
      </View>
      <View style={wide && styles.countsWide}>
        {parts.map((part, at) => (
          <View
            key={part.key}
            accessible
            accessibilityLabel={`${part.word}, ${part.n}`}
            style={wide ? styles.countTile : [styles.countRow, at > 0 && styles.sep]}
            testID={`going.count.${part.key}`}
          >
            {part.key === 'choice' ? (
              <View {...hidden}>
                <Glyph name="slash" size={14} ink={tokens.colorInk} />
              </View>
            ) : (
              <ShapeMark shape={COUNT_SHAPE[part.key]} />
            )}
            <Text size={16} weight="semibold" style={styles.grow}>
              {part.word}
            </Text>
            <Text size={20} weight="bold" style={styles.number}>
              {String(part.n)}
            </Text>
          </View>
        ))}
      </View>
      <View
        accessible
        accessibilityLabel={`${t('service.going.notHere')}, ${counts.notHere}`}
        style={styles.notHere}
        testID="going.count.notHere"
      >
        <View {...hidden}>
          <Glyph name="person" size={16} ink={tokens.colorInkSecondary} />
        </View>
        <Text size={15} weight="semibold" style={styles.grow}>
          {t('service.going.notHere')}
        </Text>
        <Text size={18} weight="bold" style={styles.number}>
          {String(counts.notHere)}
        </Text>
      </View>
    </View>
  );
}

function Chip({ word, glyph }: { word: string; glyph: GlyphName }) {
  return (
    <View style={styles.chip}>
      <View {...hidden}>
        <Glyph name={glyph} size={13} ink={tokens.colorInk} />
      </View>
      <Text size={tokens.typeSmall.size} weight="semibold">
        {word}
      </Text>
    </View>
  );
}

function PausedChip() {
  const { t } = useTranslation();

  return <StatusChip look={{ tone: 'paused', shape: 'bars' }} word={t('service.going.paused')} />;
}

function SectionRow({
  section,
  first,
  nameOf,
  onPause,
  selected,
  onSelect,
  onRow,
}: {
  section: GoingSection;
  first: boolean;
  nameOf: (key: string) => string;
  onPause: (waiter: GoingWaiter, tray: GoingTray) => void;
  /** Whether Queue shows this section; null when Queue is not on the page. */
  selected: boolean | null;
  onSelect: (row: ViewInstance | null) => void;
  onRow: (row: ViewInstance) => void;
}) {
  const { t } = useTranslation();
  const nobody = section.people === 0;
  const counted = countsSection(section);
  const row = useRef<ViewInstance | null>(null);
  const title = (
    <Text size={16} weight="semibold">
      {nobody
        ? section.name
        : t('service.room.sectionLine', {
            section: section.name,
            people: t('service.going.people', { count: section.people }),
          })}
    </Text>
  );

  return (
    <View
      style={[styles.section, !first && styles.sep, selected === true && styles.sectionOn]}
      testID={`going.section.${section.id}`}
    >
      {selected == null ? (
        title
      ) : (
        <Pressable
          ref={(node) => {
            row.current = node;
            if (node != null) onRow(node);
          }}
          onPress={() => onSelect(row.current)}
          accessibilityRole="button"
          accessibilityLabel={t('service.queue.showSection', { section: section.name })}
          accessibilityState={{ selected }}
          style={({ pressed }) => [styles.select, pressed && styles.pressed]}
          testID={`going.select.${section.id}`}
        >
          {title}
          {selected && (
            <View style={styles.wrap}>
              <Chip word={t('service.queue.selected')} glyph="tick" />
            </View>
          )}
        </Pressable>
      )}
      {(nobody || section.behind || counted) && (
        <View style={styles.wrap} testID={`going.counts.${section.id}`}>
          {nobody && <Chip word={t('service.going.nobodyOnIt')} glyph="userX" />}
          {section.behind && <Chip word={t('service.room.behind')} glyph="behind" />}
          {counted && (
            <Text size={14} weight="medium" style={[styles.secondary, styles.number]}>
              {t('service.going.servedOf', { served: section.served, due: section.due })}
            </Text>
          )}
          {counted && section.leftEach != null && (
            <Text
              size={14}
              weight="semibold"
              accessible={false}
              accessibilityElementsHidden
              importantForAccessibility="no"
            >
              ·
            </Text>
          )}
          {counted && section.leftEach != null && (
            <Text size={14} weight="semibold" style={styles.number}>
              {t('service.going.leftEach', { count: section.leftEach })}
            </Text>
          )}
        </View>
      )}
      {section.waiters.flatMap((waiter) =>
        waiter.trays.length === 0
          ? [
              <View key={waiter.id} style={styles.waiter}>
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Initials name={waiter.name} />
                </View>
                <Text size={14} weight="medium" style={styles.grow}>
                  {t('service.going.noTray', { name: waiter.name })}
                </Text>
              </View>,
            ]
          : waiter.trays.map((tray) => (
              <View key={`${waiter.id}:${tray.id}`} style={styles.waiter}>
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Initials name={waiter.name} />
                </View>
                <View style={[styles.grow, styles.tight]}>
                  <Text size={14} weight="medium">
                    {t('service.going.waiterTray', {
                      name: waiter.name,
                      table: nameOf(tray.table),
                      plates: t('service.going.plates', { count: tray.plates }),
                      stage: tray.stage == null ? '' : t(`service.stage.${tray.stage}`),
                    })}
                  </Text>
                  {tray.paused ? (
                    <View style={styles.wrap}>
                      <PausedChip />
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => onPause(waiter, tray)}
                      accessibilityRole="button"
                      accessibilityLabel={t('service.going.pauseLabel', {
                        name: waiter.name,
                        table: nameOf(tray.table),
                      })}
                      style={({ pressed }) => [styles.textAction, pressed && styles.pressed]}
                      testID={`going.pause.${tray.id}`}
                    >
                      <Glyph name="pause" size={16} ink={tokens.colorAccentText} />
                      <Text size={15} weight="semibold" style={styles.accent}>
                        {t('service.going.pause')}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            )),
      )}
    </View>
  );
}

function Initials({ name }: { name: string }) {
  return (
    <View style={styles.initials}>
      <Text size={13} weight="bold" accessible={false}>
        {name
          .split(' ')
          .map((part) => part[0] ?? '')
          .join('')
          .slice(0, 2)}
      </Text>
    </View>
  );
}

function Kitchen({
  items,
  onChoose,
}: {
  items: readonly GoingItem[];
  onChoose: (item: GoingItem, from: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const atStations = items.filter((item) => item.station != null);
  const noStation = items.filter((item) => item.station == null);

  return (
    <View style={styles.card} testID="going.kitchen">
      <Text size={20} weight="bold" accessibilityRole="header">
        {t('service.going.theKitchen')}
      </Text>
      <Text size={14} style={styles.secondary}>
        {t('service.going.kitchenMeta')}
      </Text>
      {atStations.map((item, at) =>
        item.state === 'runOut' ? (
          <RunOutRow
            key={`${item.course?.id ?? ''}:${item.key}`}
            item={item}
            first={at === 0}
            onChoose={onChoose}
          />
        ) : (
          <KitchenRow key={item.key} item={item} first={at === 0} />
        ),
      )}
      {noStation.length > 0 && (
        <View style={[styles.kitchen, atStations.length > 0 && styles.sep]}>
          <Text
            size={13}
            weight="semibold"
            style={[styles.kicker, styles.upper]}
            accessibilityRole="header"
          >
            {t('service.going.noStation')}
          </Text>
          {noStation.map((item) => (
            <Text key={item.key} size={16} weight="semibold">
              {itemName(t, item.name)}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

function KitchenRow({ item, first }: { item: GoingItem; first: boolean }) {
  const { t } = useTranslation();
  const station = item.station?.name ?? '';
  const nobody = item.people.length === 0;

  return (
    <View style={[styles.kitchen, !first && styles.sep]} testID={`going.item.${item.key}`}>
      <View style={styles.kitchenHead}>
        {nobody && (
          <View {...hidden}>
            <Glyph name="userX" size={16} ink={tokens.colorInk} />
          </View>
        )}
        <Text size={16} weight="semibold" style={styles.grow}>
          {t('service.going.itemLine', {
            item: itemName(t, item.name),
            station,
            people: nobody
              ? t('service.going.nobodyOnStation', { station })
              : item.people.join(', '),
          })}
        </Text>
      </View>
      <View style={styles.wrap}>
        {item.state === 'ready' ? (
          <StatusChip look={{ tone: 'accent', shape: 'dot' }} word={t('service.going.ready')} />
        ) : (
          <Chip word={t('service.going.preparing')} glyph="clock" />
        )}
        {item.heldUp != null && (
          <Chip word={t('service.going.heldUp', { count: item.heldUp })} glyph="hourglass" />
        )}
      </View>
      {item.readyIn != null && (
        <Text size={14} weight="medium">
          {t('service.going.readyIn', { count: item.readyIn })}
        </Text>
      )}
      {item.waiting > 0 && (
        <Text size={14} style={styles.secondary}>
          {t('service.going.waiting', { count: item.waiting })}
        </Text>
      )}
    </View>
  );
}

function RunOutRow({
  item,
  first,
  onChoose,
}: {
  item: GoingItem;
  first: boolean;
  onChoose: (item: GoingItem, from: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<ViewInstance | null>(null);
  const station = item.station?.name ?? '';
  const name = itemName(t, item.name);
  const line =
    item.course == null
      ? t('service.going.runOut.kitchenLine', { item: name, station })
      : t('service.going.runOut.kitchenEarlier', { course: item.course.name, item: name, station });
  const sub = item.waiting > 0 ? t('service.going.runOut.waiting', { count: item.waiting }) : '';

  return (
    <Pressable
      ref={ref}
      onPress={() => onChoose(item, ref.current)}
      accessibilityRole="button"
      accessibilityLabel={sub === '' ? line : `${line}, ${sub}`}
      style={({ pressed }) => [styles.runOut, !first && styles.sep, pressed && styles.pressed]}
      testID={`going.item.${item.key}`}
    >
      <View style={[styles.grow, styles.tight]}>
        <View style={styles.kitchenHead}>
          <View {...hidden}>
            <Glyph name="slash" size={16} ink={tokens.colorInk} />
          </View>
          <Text size={16} weight="semibold" style={styles.grow}>
            {line}
          </Text>
        </View>
        {sub !== '' && (
          <Text size={14} weight="medium">
            {sub}
          </Text>
        )}
      </View>
      <View {...hidden}>
        <Glyph name="arrow" size={18} ink={tokens.colorAccentText} />
      </View>
    </Pressable>
  );
}

export function AlertRow({
  alert,
  first,
  nameOf,
  onGive,
  onGo,
  onTeam,
  onChoose,
}: {
  alert: RoomAlertRead;
  first: boolean;
  nameOf: (key: string) => string;
  onGive: (alert: PausedAlert, opener: ViewInstance | null) => void;
  onGo: (alert: RoomAlertRead & { table: string }) => void;
  onTeam?: ((place: string) => void) | undefined;
  onChoose: (alert: RunOutAlert, opener: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<ViewInstance | null>(null);
  const button = alertButton(alert, onTeam != null);
  const teamPlace = alertTeamPlace(alert, '');
  const words = alertWords(t, alert, nameOf);
  const flags =
    alert.kind === 'allergy' || alert.kind === 'leftBehind'
      ? flagWords(t, alert.guest.flags, 'meal')
      : [];
  const asking = alert.kind === 'runOut' ? askCountLine(t, alert.asking) : '';

  return (
    <View style={[styles.alert, !first && styles.sep]} testID={`going.alert.${alert.id}`}>
      <View style={styles.alertHead}>
        <View style={styles.alertIcon} {...hidden}>
          <Glyph name={ALERT_GLYPH[alert.kind]} ink={tokens.colorInk} />
        </View>
        <View style={[styles.grow, styles.tight]}>
          <Text size={16} weight="semibold">
            {words.title}
          </Text>
          <Text size={14} style={styles.secondary}>
            {words.line}
          </Text>
          {asking !== '' && (
            <Text size={14} weight="semibold" testID={`going.alert.${alert.id}.asking`}>
              {asking}
            </Text>
          )}
          {flags.map((word) => (
            <View key={word} style={styles.flag}>
              <Glyph name="flag" size={13} ink={tokens.colorBrokenText} />
              <Text size={14} weight="semibold" style={styles.flagText}>
                {word}
              </Text>
            </View>
          ))}
        </View>
      </View>
      {alert.kind === 'paused' ? (
        <PrimaryButton
          ref={ref}
          label={t('service.room.alerts.giveTo')}
          onPress={() => onGive(alert, ref.current)}
          testID={`going.give.${alert.id}`}
        />
      ) : button === 'team' && teamPlace != null && onTeam != null ? (
        <SecondaryButton
          label={t('service.team.title')}
          onPress={() => onTeam(teamPlace)}
          testID={`going.team.${alert.id}`}
        />
      ) : alert.kind === 'runOut' ? (
        <PrimaryButton
          ref={ref}
          label={t('service.going.runOut.choose')}
          accessibilityLabel={t('service.going.runOut.chooseLabel', {
            item: itemName(t, alert.item.name),
          })}
          onPress={() => onChoose(alert, ref.current)}
          testID={`going.choose.${alert.id}`}
        />
      ) : (
        button === 'goToTable' &&
        'table' in alert && (
          <SecondaryButton
            label={t('service.room.alerts.go')}
            onPress={() => onGo(alert)}
            testID={`going.go.${alert.id}`}
          />
        )
      )}
    </View>
  );
}

function GiveSheet({
  eventId,
  read,
  paused,
  nameOf,
  online,
  opener,
  onClose,
  onTeam,
  onGiven,
}: {
  eventId: string;
  read: HowItsGoingRead;
  paused: PausedAlert | null;
  nameOf: (key: string) => string;
  online: boolean;
  opener: React.RefObject<ViewInstance | null>;
  onClose: () => void;
  onTeam?: ((section: string) => void) | undefined;
  onGiven: (said: string) => void;
}) {
  const { t } = useTranslation();
  const [refused, setRefused] = useState<Refused | null>(null);
  const [busy, setBusy] = useState(false);
  if (online && refused?.offline === true) setRefused(null);
  const section = paused == null ? null : goingSectionOf(read, paused.table);
  const sectionWord = section?.name ?? t('service.room.noSection');
  const candidates =
    paused == null
      ? []
      : giveCandidates(read, { table: paused.table, waiter: paused.waiter?.id ?? null });
  const table = paused == null ? '' : nameOf(paused.table);

  const close = () => {
    setRefused(null);
    onClose();
  };

  async function giveTo(user: string, name: string): Promise<void> {
    if (paused == null) return;
    if (!online) {
      setRefused({ line: t('service.going.offline'), offline: true });
      return;
    }
    setBusy(true);
    try {
      await api.giveServiceTray(eventId, paused.tray, user, paused.waiter?.id ?? '');
      setRefused(null);
      onGiven(t('service.going.saidGiven', { table, name }));
    } catch (error) {
      setRefused({ line: givenLine(t, error) ?? t('service.going.failed'), offline: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={paused != null}
      onClose={close}
      held={busy}
      scrimLabel={t('service.going.closeGive')}
      opener={opener}
      testID="going.giveSheet"
    >
      {paused != null && (
        <View style={styles.sheet}>
          <Text size={22} weight="bold" accessibilityRole="header">
            {t('service.going.giveTitle', { table })}
          </Text>
          <Text size={15} weight="medium" style={styles.secondary}>
            {t('service.going.giveLine', {
              waiter: paused.waiter?.name ?? t('service.unnamed'),
              section: sectionWord,
              lead: paused.pausedBy?.name ?? t('service.unnamed'),
            })}
          </Text>
          {refused != null && (
            <View accessibilityRole="alert" style={styles.refused} testID="going.give.refused">
              <Glyph name={online ? 'info' : 'wifiOff'} ink={tokens.colorInk} />
              <Text size={15} weight="semibold" style={styles.grow}>
                {refused.line}
              </Text>
            </View>
          )}
          {candidates.length === 0 ? (
            <View style={styles.nobody}>
              <Text size={16} weight="semibold" testID="going.give.nobody">
                {t('service.going.nobodyElse', { section: sectionWord })}
              </Text>
              {section != null && onTeam != null && (
                <SecondaryButton
                  label={t('service.team.title')}
                  onPress={() => {
                    setRefused(null);
                    onTeam(section.id);
                  }}
                  testID="going.give.team"
                />
              )}
            </View>
          ) : (
            candidates.map((one, at) => {
              const inHand =
                one.inHand == null
                  ? t('service.going.noTrayInHand')
                  : t('service.going.inHand', { table: nameOf(one.inHand) });

              return (
                <Pressable
                  key={one.user}
                  onPress={() => void giveTo(one.user, one.name)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`${one.name}. ${inHand}`}
                  accessibilityState={{ disabled: busy }}
                  style={({ pressed }) => [
                    styles.candidate,
                    at > 0 && styles.sep,
                    pressed && styles.pressed,
                  ]}
                  testID={`going.give.to.${one.user}`}
                >
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <Initials name={one.name} />
                  </View>
                  <View style={[styles.grow, styles.tight]}>
                    <Text size={16} weight="semibold">
                      {one.name}
                    </Text>
                    <Text size={14} style={styles.secondary}>
                      {inHand}
                    </Text>
                  </View>
                  <View {...hidden}>
                    <Glyph name="arrow" size={18} ink={tokens.colorAccentText} weight={2.4} />
                  </View>
                </Pressable>
              );
            })
          )}
          <SecondaryButton
            label={t('service.going.cancel')}
            onPress={close}
            testID="going.give.cancel"
          />
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  going: { gap: tokens.spaceMd },
  grow: { flex: 1, minWidth: 0 },
  tight: { gap: 3 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  secondary: { color: tokens.colorInkSecondary },
  kicker: { color: tokens.colorInkSecondary, letterSpacing: 0.6 },
  upper: { textTransform: 'uppercase' },
  textAction: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  accent: { color: tokens.colorAccentText },
  number: { fontVariant: ['tabular-nums'] },
  card: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  sep: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  skeleton: { borderRadius: 16, backgroundColor: tokens.colorInset },
  refused: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: 12,
    backgroundColor: tokens.colorInset,
  },
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 },
  barPart: { minWidth: 4 },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd, minHeight: 48 },
  countsWide: { flexDirection: 'row', gap: tokens.spaceSm },
  countTile: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: 12,
    backgroundColor: tokens.colorInset,
  },
  notHere: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    minHeight: 48,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: tokens.colorControlBorder,
  },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  column: { flex: 1, minWidth: 0, gap: tokens.spaceMd },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorInset,
  },
  section: { gap: 6, paddingVertical: 10 },
  sectionOn: {
    marginHorizontal: -10,
    paddingHorizontal: 10,
    borderRadius: tokens.radiusRow,
    borderWidth: 2,
    borderColor: tokens.colorAccent,
    backgroundColor: tokens.colorAccentTint,
  },
  select: { gap: 6, minHeight: tokens.sizeHit, justifyContent: 'center' },
  waiter: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingTop: 4 },
  initials: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  kitchen: { gap: 4, paddingVertical: 10 },
  kitchenHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  runOut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    minHeight: tokens.sizeHitPhonePrimary,
    paddingVertical: 10,
  },
  alert: { gap: tokens.spaceSm, paddingVertical: tokens.spaceMd },
  alertHead: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  alertIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: tokens.colorInset,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  flagText: { color: tokens.colorBrokenText },
  earlier: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  sheet: { gap: tokens.spaceSm, padding: tokens.spaceXxl },
  nobody: { gap: tokens.spaceSm, paddingVertical: tokens.spaceSm },
  candidate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    minHeight: 64,
    paddingVertical: 10,
  },
  pressed: { opacity: tokens.opacityPressed },
});
