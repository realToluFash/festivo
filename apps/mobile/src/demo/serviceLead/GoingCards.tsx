import type {
  GoingCounts,
  GoingItem,
  GoingSection,
  GoingTray,
  HowItsGoingRead,
  ServiceRoom,
} from '@soirely/domain';
import { SUGGEST_AT_MAX, SUGGEST_AT_MIN, steppableCourses } from '@soirely/domain';
import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import { type CountKey, shownCounts } from '../../kit/runOutWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { Part } from '../kitchenStation/HeldList.tsx';
import { StatePill, useIPad } from '../kitchenStation/StationKit.tsx';
import {
  AtFirstLine,
  Chevron,
  Mark,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import {
  Card,
  CardHead,
  Hair,
  Heard,
  INK2,
  KITCHEN_BLUE,
  SIDE,
  StageDisc,
  Strip,
  Tag,
  TextPress,
  useLanding,
} from '../serviceNext/NextKit.tsx';
import { hourOf, spoken } from '../serviceNext/nextWords.ts';
import { usePress } from '../serviceNext/PressZone.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { CountDisc, DiscRow, GREEN, Meter, PersonDisc, SAID_RED } from './LeadKit.tsx';
import { StepPress } from '../serviceNext/StepPress.tsx';
import { type Now, canStep, isOnline } from './leadNow.ts';
import type { LeadActs } from './leadScreen.ts';
import { courseWord, dishWord } from './leadWords.ts';
import { isCourse, nameOfTable } from './leadWorld.ts';
import { ThresholdsPress } from './ServiceCard.tsx';

const COUNT_WORD: Readonly<Record<CountKey, string>> = {
  choice: 'service.going.runOut.count',
  onTray: 'service.going.onTray',
  kitchen: 'service.going.kitchen',
  toServe: 'service.going.toServe',
  served: 'service.going.served',
};

/** Where the running course's plates are. */
export function NowCard({ course, counts }: { course: string; counts: GoingCounts }) {
  const { t } = useSpeech();
  const iPad = useIPad();
  const stacked = useStacked();
  const tiles = iPad && !stacked;
  const shown = shownCounts(counts).map((key) => ({ key, count: counts[key] }));
  const rows = shown.map(({ key, count }, index) => {
    const word = t(COUNT_WORD[key]);

    return tiles ? (
      <Heard key={key} said={`${word}, ${count}`} place={styles.grow} style={styles.tile}>
        <View style={styles.tileWord}>
          <CountDisc of={key} />
          <Words size={14} line={1.3} weight="semibold" style={styles.grow}>
            {word}
          </Words>
        </View>
        <Words size={22} line={1} weight="bold" figures>
          {String(count)}
        </Words>
      </Heard>
    ) : (
      <Fragment key={key}>
        {index > 0 && <Hair inset={26} />}
        <Heard said={`${word}, ${count}`} style={[styles.count, stacked && styles.high]}>
          <CountDisc of={key} words={15} />
          <Words size={15} line={1.3} weight="semibold" style={styles.grow}>
            {word}
          </Words>
          <Words size={18} line={1.2} weight="bold" figures>
            {String(count)}
          </Words>
        </Heard>
      </Fragment>
    );
  });
  const notHere = t('service.going.notHere');

  return (
    <Card testID="lead.now">
      <CardHead glyph="chart" title={t('service.going.nowCourse', { course })} />
      <Meter parts={shown} />
      {tiles ? <View style={styles.tiles}>{rows}</View> : rows}
      {counts.notHere > 0 && (
        <Heard
          said={`${notHere}, ${counts.notHere}`}
          style={[styles.notHere, stacked && styles.high]}
        >
          <StageDisc glyph="userX" colour={null} words={15} />
          <Words size={15} line={1.3} weight="semibold" ink={INK2} style={styles.grow}>
            {notHere}
          </Words>
          <Words size={17} line={1.2} weight="bold" figures>
            {String(counts.notHere)}
          </Words>
        </Heard>
      )}
    </Card>
  );
}

/** The room's sections by who has most left, with their waiters' trays. */
export function SectionsCard({
  going,
  chosen,
  now,
  acts,
}: {
  going: HowItsGoingRead;
  /** The section an iPad shows beside them. */
  chosen: string | null;
  now: Now;
  acts: LeadActs;
}) {
  const { t } = useSpeech();

  return (
    <Card testID="lead.sections">
      <CardHead glyph="seat" title={t('service.going.sections')} />
      <Words size={14} line={1.35} ink={INK2} accessible style={styles.note}>
        {t('service.going.sectionsMeta')}
      </Words>
      {going.sections.map((section, index) => (
        <Part key={section.id} name={`section.${section.id}`}>
          {index > 0 && <Hair />}
          <SectionRow {...{ section, acts }} chosen={section.id === chosen} />
          {section.waiters.map((waiter) => (
            <Waiter key={waiter.id} {...{ waiter, now, acts }} />
          ))}
          {section.waiters.length > 0 && <View style={styles.gap} />}
        </Part>
      ))}
    </Card>
  );
}

function SectionRow({
  section,
  chosen,
  acts,
}: {
  section: GoingSection;
  chosen: boolean;
  acts: LeadActs;
}) {
  const { t } = useSpeech();
  const press = usePress();
  const ref = useLanding(`section.${section.id}`);
  const nobody = section.people === 0;
  const title = nobody
    ? t('service.room.sectionNobody', { section: section.name })
    : t('service.room.sectionLine', {
        section: section.name,
        people: t('service.going.people', { count: section.people }),
      });
  const served =
    section.due > 0
      ? t('service.going.servedOf', { served: section.served, due: section.due })
      : null;
  const left =
    section.leftEach == null ? null : t('service.going.leftEach', { count: section.leftEach });

  return (
    <Pressable
      ref={ref}
      onPress={() => press(() => acts.section(section.id))}
      style={({ pressed }) => [styles.section, chosen && styles.chosen, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={spoken([
        title,
        section.behind && t('service.room.behind'),
        served,
        left,
        t('service.queue.showSection', { section: section.name }),
      ])}
      accessibilityState={{ selected: chosen }}
      testID={`lead.section.${section.id}`}
    >
      <View style={styles.sectionWords}>
        <Words size={16} line={1.3} weight="semibold">
          {title}
        </Words>
        <View style={styles.pills}>
          {chosen && <Selected />}
          {nobody && <Tag word={t('service.going.nobodyOnIt')} glyph="userX" />}
          {section.behind && (
            <StatePill word={t('service.room.behind')} glyph="clock" look="topaz" />
          )}
          {served != null && (
            <Words size={14} line={1.3} ink={INK2} figures>
              {left == null ? served : `${served} · `}
              {left != null && (
                <Words size={14} line={1.3} weight="semibold" figures>
                  {left}
                </Words>
              )}
            </Words>
          )}
        </View>
      </View>
      <Chevron />
    </Pressable>
  );
}

export function Selected() {
  const { t } = useSpeech();

  return <Tag word={t('service.queue.selected')} glyph="tick" look="tint" />;
}

function Waiter({
  waiter,
  now,
  acts,
}: {
  waiter: GoingSection['waiters'][number];
  now: Now;
  acts: LeadActs;
}) {
  const { t } = useSpeech();
  const { name, trays } = waiter;
  const person = <PersonDisc name={name} words={14.5} inset={4} />;
  if (trays.length === 0)
    return (
      <DiscRow disc={person} style={styles.waiter}>
        <WaiterLine words={t('service.going.noTray', { name })} />
      </DiscRow>
    );

  return trays.map((tray) => (
    <DiscRow key={tray.id} disc={person} style={styles.waiter}>
      <WaiterLine
        words={t('service.going.waiterTray', {
          name,
          table: nameOfTable(tray.table),
          plates: t('service.going.plates', { count: tray.plates }),
          stage: tray.stage == null ? '' : t(`service.stage.${tray.stage}`),
        })}
      />
      <TrayPress {...{ tray, name, now, acts }} />
    </DiscRow>
  ));
}

const WaiterLine = ({ words }: { words: string }) => (
  <Words size={14.5} line={1.35} weight="medium" figures accessible style={styles.waiterLine}>
    {words}
  </Words>
);

function TrayPress({
  tray,
  name,
  now,
  acts,
}: {
  tray: GoingTray;
  name: string;
  now: Now;
  acts: LeadActs;
}) {
  const { t } = useSpeech();
  if (tray.paused)
    return (
      <View style={styles.paused}>
        <Tag word={t('service.going.paused')} glyph="held" />
      </View>
    );
  if (!isOnline(now)) return null;

  return (
    <View style={styles.pause}>
      <TextPress
        glyph="held"
        label={t('service.going.pause')}
        says={t('service.going.pauseLabel', { name, table: nameOfTable(tray.table) })}
        lands={`pause.${tray.id}`}
        onPress={() => acts.pause(tray.id)}
        testID={`lead.pause.${tray.id}`}
      />
    </View>
  );
}

/** Each dish as its station last marked it; those with no station last, by name alone. */
export function KitchenCard({ items, acts }: { items: readonly GoingItem[]; acts: LeadActs }) {
  const speech = useSpeech();
  const { t } = speech;
  const cooked = items.filter(({ station }) => station != null);
  const others = items.filter(({ station }) => station == null);

  return (
    <Card testID="lead.kitchen">
      <CardHead glyph="menu" colour={KITCHEN_BLUE} title={t('service.going.theKitchen')} />
      <Words size={14} line={1.35} ink={INK2} accessible style={styles.note}>
        {t('service.going.kitchenMeta')}
      </Words>
      {cooked.map((item, index) => (
        <Fragment key={`${item.key}.${item.course?.id ?? ''}`}>
          {index > 0 && <Hair />}
          {item.state === 'runOut' ? <RunOutRow {...{ item, acts }} /> : <ItemRow item={item} />}
        </Fragment>
      ))}
      {others.length > 0 && (
        <>
          {cooked.length > 0 && <Hair />}
          <View style={styles.others}>
            <Words size={14} line={1.35} weight="semibold" ink={INK2} accessible>
              {t('service.going.noStation')}
            </Words>
            {others.map((item) => (
              <Words key={item.key} size={16} line={1.3} weight="semibold" accessible>
                {dishWord(speech, item.name)}
              </Words>
            ))}
          </View>
        </>
      )}
    </Card>
  );
}

function ItemRow({ item }: { item: GoingItem }) {
  const speech = useSpeech();
  const { t } = speech;
  const mark = useMarkSize(18);
  const station = item.station?.name ?? '';
  const nobody = item.people.length === 0;
  const name = dishWord(speech, item.name);
  const line = t('service.going.itemLine', {
    item: name,
    station,
    people: nobody ? t('service.going.nobodyOnStation', { station }) : item.people.join(', '),
  });
  const state = t(item.state === 'ready' ? 'service.going.ready' : 'service.going.preparing');
  const readyIn = item.readyIn == null ? null : t('service.going.readyIn', { count: item.readyIn });
  const waiting = item.waiting > 0 ? t('service.going.waiting', { count: item.waiting }) : null;
  const heldUp = item.heldUp == null ? null : t('service.going.heldUp', { count: item.heldUp });
  const title = item.course == null ? line : `${item.course.name} · ${line}`;

  return (
    <Heard said={spoken([title, state, heldUp, readyIn, waiting])} style={styles.item}>
      {nobody && (
        <AtFirstLine on words={16} line={1.3} mark={mark}>
          <Mark name="userX" size={mark} ink={tokens.colorInk} weight={2.2} />
        </AtFirstLine>
      )}
      <View style={styles.itemWords}>
        <Words size={16} line={1.3} weight="semibold">
          {title}
        </Words>
        <View style={styles.pills}>
          <StatePill word={state} {...(item.state === 'ready' ? {} : { glyph: 'clock' })} />
          {heldUp != null && <StatePill word={heldUp} glyph="hourglass" look="topaz" />}
          {readyIn != null && (
            <Words size={14} line={1.3} weight="medium" figures>
              {readyIn}
            </Words>
          )}
          {waiting != null && (
            <Words size={14} line={1.3} ink={INK2} figures>
              {waiting}
            </Words>
          )}
        </View>
      </View>
    </Heard>
  );
}

function RunOutRow({ item, acts }: { item: GoingItem; acts: LeadActs }) {
  const speech = useSpeech();
  const { t } = speech;
  const press = usePress();
  const mark = useMarkSize(18);
  const ref = useLanding('runOut.row');
  const name = dishWord(speech, item.name);
  const station = item.station?.name ?? t('service.going.noStation');
  const line =
    item.course == null
      ? t('service.going.runOut.kitchenLine', { item: name, station })
      : t('service.going.runOut.kitchenEarlier', { course: item.course.name, item: name, station });
  const waiting =
    item.waiting > 0 ? t('service.going.runOut.waiting', { count: item.waiting }) : null;

  return (
    <Pressable
      ref={ref}
      onPress={() => press(acts.openRunOut)}
      style={({ pressed }) => [styles.runOut, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={spoken([
        line,
        waiting,
        t('service.going.runOut.chooseLabel', { item: name }),
      ])}
      testID="lead.runOut.row"
    >
      <AtFirstLine on words={16} line={1.3} mark={mark}>
        <Mark name="missed" size={mark} ink={SAID_RED} weight={2.2} />
      </AtFirstLine>
      <View style={[styles.grow, styles.runOutWords]}>
        <Words size={16} line={1.3} weight="semibold">
          {line}
        </Words>
        {waiting != null && (
          <Words size={14} line={1.3} weight="semibold" ink={SAID_RED} figures>
            {waiting}
          </Words>
        )}
      </View>
      <View style={styles.middle}>
        <Chevron />
      </View>
    </Pressable>
  );
}

export function EarlierCard({ earlier }: { earlier: HowItsGoingRead['earlier'] }) {
  const { t } = useSpeech();
  const stacked = useStacked();

  return (
    <Card testID="lead.earlier">
      <CardHead glyph="tick" colour={GREEN} title={t('service.going.earlier')} />
      {earlier.map(({ course, served, due, minutes }) => (
        <View key={course.id} style={[styles.earlier, stacked && styles.high]}>
          <StageDisc glyph="tick" colour={GREEN} words={15} />
          <Words size={15} line={1.3} weight="medium" figures accessible style={styles.grow}>
            {t('service.going.earlierLine', { course: course.name, served, due, count: minutes })}
          </Words>
        </View>
      ))}
    </Card>
  );
}

/** A course not yet fired is suggested once this share of the tables is served: a row for each, in tens. */
export function ThresholdRows({
  room,
  now,
  acts,
}: {
  room: ServiceRoom;
  now: Now;
  acts: LeadActs;
}) {
  return steppableCourses(room).map(({ id, name, suggestAt }) =>
    isCourse(id) ? <Threshold key={id} {...{ id, name, now, acts }} value={suggestAt} /> : null,
  );
}

function Threshold({
  id,
  name,
  value,
  now,
  acts,
}: {
  id: Parameters<LeadActs['threshold']>[0];
  name: string;
  value: number;
  now: Now;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const stacked = useStacked();
  const course = courseWord(speech, id);
  const off = !isOnline(now);
  const steps = [
    {
      by: -1,
      glyph: 'minus',
      off: off || value <= SUGGEST_AT_MIN,
      says: t('service.run.thresholdLower', { course }),
    },
    {
      by: 1,
      glyph: 'plus',
      off: off || value >= SUGGEST_AT_MAX,
      says: t('service.run.thresholdRaise', { course }),
    },
  ] as const;
  const [lower, raise] = steps.map((step) => (
    <StepBy key={step.by} {...step} onPress={() => acts.threshold(id, step.by)} id={id} />
  ));

  return (
    <View>
      <Hair />
      <View style={[styles.threshold, stacked && styles.thresholdStacked]}>
        <View style={[styles.thresholdWords, !stacked && styles.grow]}>
          <Words size={16} line={1.3} weight="semibold" accessible>
            {name}
          </Words>
          <Words size={13} line={1.35} ink={INK2} accessible>
            {t('service.run.thresholdHint')}
          </Words>
        </View>
        <View style={styles.stepper}>
          {lower}
          <Words
            size={17}
            line={1.2}
            weight="bold"
            figures
            accessible
            style={styles.value}
            accessibilityLabel={t('service.run.thresholdSaid', { course: name, percent: value })}
          >
            {t('service.run.thresholdValue', { percent: value })}
          </Words>
          {raise}
        </View>
      </View>
    </View>
  );
}

function StepBy({
  by,
  glyph,
  off,
  says,
  id,
  onPress,
}: {
  by: 1 | -1;
  glyph: 'plus' | 'minus';
  off: boolean;
  says: string;
  id: string;
  onPress: () => void;
}) {
  const press = usePress();
  const mark = useMarkSize(18);

  return (
    <Pressable
      onPress={() => press(onPress)}
      disabled={off}
      style={({ pressed }) => [styles.stepBy, off && styles.stepByOff, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={says}
      accessibilityState={{ disabled: off }}
      testID={`lead.threshold.${id}.${by > 0 ? 'up' : 'down'}`}
    >
      <Mark name={glyph} size={mark} ink={tokens.colorInk} weight={2.4} />
    </Pressable>
  );
}

/** A phone's way to the thresholds, at the page's end. */
export function ThresholdsCard(props: { room: ServiceRoom; now: Now; acts: LeadActs }) {
  const { now, acts } = props;

  return (
    <Card style={styles.thresholds} testID="lead.thresholds.card">
      <ThresholdsPress across open={now.thresholds} onPress={acts.thresholds} />
      {now.thresholds && <ThresholdRows {...props} />}
    </Card>
  );
}

/** The run of show's prompt and the app's suggestion, each with its course to fire and a way to put it off. */
export function Cues({
  room: { prompt, suggestion, courses },
  held,
  now,
  acts,
}: {
  room: ServiceRoom;
  held: { course: string; until: string } | null;
  now: Now;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const word = (name: string) => name.toLocaleLowerCase(speech.locale);

  return (
    <>
      {prompt != null && (
        <Cue
          title={t('service.run.prompt', {
            item: prompt.item.title,
            course: word(prompt.course.name),
          })}
          line={t('service.run.promptWhy', {
            item: prompt.item.title,
            course: word(prompt.course.name),
          })}
          fire={t('service.run.fireNow', { course: word(prompt.course.name) })}
          later={t('service.run.notNow')}
          onLater={acts.notNow}
          {...{ now, acts }}
          testID="lead.prompt"
        />
      )}
      {suggestion != null && (
        <Cue
          title={t('service.run.suggestion', {
            course: suggestion.after.name,
            served: suggestion.served,
            count: suggestion.of,
          })}
          line={t('service.run.suggestionWhy', {
            course: suggestion.course.name,
            percent: courses.find(({ id }) => id === suggestion.course.id)?.suggestAt,
            current: word(suggestion.after.name),
          })}
          fire={t('service.run.fireNow', { course: word(suggestion.course.name) })}
          later={t('service.run.notYet')}
          onLater={acts.notYet}
          {...{ now, acts }}
          testID="lead.suggestion"
        />
      )}
      {held != null && (
        <Strip
          look="sapphire"
          glyph="info"
          words={t('service.run.comesBack', {
            course: word(held.course),
            time: hourOf(held.until),
          })}
          testID="lead.held"
        />
      )}
    </>
  );
}

function Cue({
  title,
  line,
  fire,
  later,
  onLater,
  now,
  acts,
  testID,
}: {
  title: string;
  line: string;
  fire: string;
  later: string;
  onLater: () => void;
  now: Now;
  acts: LeadActs;
  testID: string;
}) {
  const state = canStep(now) ? 'on' : 'off';

  return (
    <Card style={styles.cue} testID={testID}>
      <CardHead glyph="flame" title={title} />
      <Words size={15} line={1.4} ink={INK2} figures accessible>
        {line}
      </Words>
      <StepPress
        label={fire}
        state={state}
        lands="cue"
        onPress={acts.fireNow}
        testID={`${testID}.fire`}
      />
      <StepPress
        label={later}
        kind="second"
        state={state}
        lands="cue.later"
        onPress={onLater}
        testID={`${testID}.later`}
      />
    </Card>
  );
}

/** A heading over the chosen section's own cards on an iPad. */
export function SectionTitle({ name, line }: { name: string; line: string }) {
  return (
    <View style={styles.sectionTitle}>
      <Wording size={20} line={1.2} weight="bold" accessible heading>
        {name}
      </Wording>
      <Words size={14} line={1.35} ink={INK2} accessible>
        {line}
      </Words>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  note: { paddingBottom: 2 },
  gap: { height: 10 },
  count: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  high: { minHeight: 0, alignItems: 'flex-start', paddingVertical: 8 },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: {
    flexGrow: 1,
    gap: 6,
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: tokens.colorInset,
  },
  tileWord: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  notHere: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: tokens.colorInset,
  },
  section: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  chosen: {
    marginHorizontal: -SIDE,
    paddingHorizontal: SIDE,
    backgroundColor: tokens.colorAccentTint,
    boxShadow: `inset 3px 0 0 ${tokens.colorAccent}`,
  },
  sectionWords: { flex: 1, minWidth: 0, gap: 6 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 6, columnGap: 8 },
  waiter: { paddingTop: 4 },
  waiterLine: { paddingTop: 4 },
  paused: { paddingTop: 6, paddingBottom: 4 },
  pause: { minHeight: 48, justifyContent: 'center' },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 10 },
  itemWords: { flex: 1, minWidth: 0, gap: 6 },
  others: { gap: 6, paddingVertical: 10 },
  runOut: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 10,
  },
  runOutWords: { gap: 4 },
  middle: { alignSelf: 'center' },
  earlier: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  thresholds: { paddingTop: 4, paddingBottom: 4 },
  threshold: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  thresholdStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  thresholdWords: { gap: 2 },
  stepper: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  value: { minWidth: 58, textAlign: 'center' },
  stepBy: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: tokens.colorNeutralFill,
  },
  stepByOff: { opacity: 0.45 },
  cue: { gap: 8, paddingBottom: 14 },
  sectionTitle: { gap: 2, paddingHorizontal: 4 },
});
