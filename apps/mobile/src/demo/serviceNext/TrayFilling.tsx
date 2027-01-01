import {
  type NextItem,
  type NextPlate,
  type NextStop,
  type NextTray,
  canBringAfter,
  hasFlags,
} from '@soirely/domain';
import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Mark, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import {
  CookLine,
  Flags,
  GreenTick,
  Hair,
  INK2,
  NameSeat,
  Press,
  SeatDisc,
  Tag,
  WaitsToSend,
  useLanding,
} from './NextKit.tsx';
import type { NextActs } from './nextActs.ts';
import { type Now, rowsIn, settledAt } from './nextNow.ts';
import { dishOf, flagsOf, spoken, storyWords, whoOf } from './nextWords.ts';
import { usePress } from './PressZone.tsx';

const WRONG_WASH = '#FDECE4';
const ANSWER_MARK = 15;

/** Which items of a plate come later: left behind by the kitchen, or to be brought after. */
export const afterOn = (tray: NextTray, plate: NextPlate): Set<string> =>
  new Set([
    ...(plate.plate.toFollow ?? []),
    ...tray.stops.flatMap((stop) =>
      stop.rows
        .filter((row) => row.plate.plate.id === plate.plate.id)
        .flatMap((row) =>
          row.items.filter((item) => item.mark === 'bringAfter').map((item) => item.key),
        ),
    ),
  ]);

/** What a card says of the plates that need more than a press: a flag, or a dish still to come. */
export function PlateNotes({
  tray,
  plates,
  inset = 0,
}: {
  tray: NextTray;
  plates: readonly NextPlate[];
  inset?: number;
}) {
  const speech = useSpeech();
  const { t } = speech;

  return plates.map((plate) => {
    const after = afterOn(tray, plate);
    const follows = plate.plate.items
      .filter((item) => after.has(item.key))
      .map((item) => t('service.next.toFollow', { item: item.name ?? '' }));

    return (
      <View
        key={plate.plate.id}
        style={[styles.note, { paddingLeft: inset }]}
        accessible
        accessibilityLabel={spoken([
          whoOf(speech, plate.guest),
          ...flagsOf(speech, plate.guest),
          ...follows,
        ])}
      >
        <Words size={14} weight="semibold" style={styles.shrink}>
          {whoOf(speech, plate.guest)}
        </Words>
        <Flags guest={plate.guest} />
        {follows.map((words) => (
          <Words key={words} size={14} ink={INK2} style={styles.shrink}>
            {words}
          </Words>
        ))}
      </View>
    );
  });
}

export const noted = (tray: NextTray, plates: readonly NextPlate[]) =>
  plates.filter((plate) => hasFlags(plate.guest) || afterOn(tray, plate).size > 0);

/** One of the two answers a dish on the tray has. */
function Answer({
  label,
  says,
  chosen,
  wrong = false,
  off,
  onPress,
  ref,
  testID,
}: {
  label: string;
  says: string;
  chosen: boolean;
  wrong?: boolean;
  off: boolean;
  onPress: () => void;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  const press = usePress();
  const mark = useMarkSize(ANSWER_MARK);

  return (
    <Pressable
      ref={ref}
      onPress={() => press(onPress)}
      disabled={off}
      style={({ pressed }) => [styles.answer, chosen && styles.answerOn, pressed && styles.pressed]}
      accessibilityRole="radio"
      accessibilityLabel={says}
      accessibilityState={{ checked: chosen, disabled: off }}
      testID={testID}
    >
      {chosen && (
        <Mark
          name={wrong ? 'x' : 'tick'}
          size={mark}
          ink={wrong ? tokens.colorBroken : tokens.colorAccent}
          weight={3}
        />
      )}
      <Words
        size={15}
        line={1.2}
        weight={chosen ? 'bold' : 'semibold'}
        ink={chosen ? tokens.colorInk : INK2}
      >
        {label}
      </Words>
    </Pressable>
  );
}

function ItemRow({
  now,
  tray,
  plate,
  item,
  acts,
  paused,
}: {
  now: Now;
  tray: NextTray;
  plate: NextPlate;
  item: NextItem;
  acts: NextActs;
  paused: boolean;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const name = item.name ?? t('service.floor.chefsChoice');
  const who = whoOf(speech, plate.guest);
  const id = plate.plate.id;
  const key = `${id}.${item.key}`;
  const landing = useLanding(key);
  const press = usePress();
  const stacked = useStacked();
  const across = stacked ? styles.itemStacked : styles.item;
  const waits = now.steps.some(
    (step) =>
      now.kept.includes(step.id) &&
      'tap' in step &&
      step.tap.kind === 'mark' &&
      step.tap.body.plateId === id &&
      step.tap.body.item === item.key,
  );
  const unsettled = now.failed && item.mark !== 'on' && item.mark !== 'bringAfter';
  const notOn = item.mark === 'notOn';
  const brings = canBringAfter(tray, id, item.key);
  const words = (
    <View style={[styles.itemWords, !stacked && styles.itemWordsBeside]}>
      <Wording size={16} weight="semibold">
        {name}
      </Wording>
      {item.runOut && <Tag word={t('service.runOut.word')} glyph="missed" look="ruby" />}
      {item.instead != null && (
        <Tag word={t('service.runOut.instead', { item: item.instead })} look="tint" wraps />
      )}
      {waits && <WaitsToSend />}
      {unsettled && !item.toFollow && (
        <Words size={14} weight="semibold" ink={tokens.colorBrokenText}>
          {t('service.next.stillToSettle')}
        </Words>
      )}
    </View>
  );
  if (item.toFollow)
    return (
      <View style={across}>
        {words}
        <Words size={14} weight="semibold" ink={INK2}>
          {t('service.owed.toFollow')}
        </Words>
      </View>
    );
  if (item.mark === 'bringAfter')
    return (
      <View style={across} ref={landing} accessible>
        {words}
        <Words size={14} weight="semibold">
          {t('service.mark.bringAfter')}
        </Words>
      </View>
    );
  if (item.runOut && item.mark == null)
    return (
      <Pressable
        ref={landing}
        onPress={() => press(() => acts.mark(id, item.key, 'notOn'))}
        disabled={paused}
        style={({ pressed }) => [across, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('service.runOut.markNotOnSaid', { item: name, who })}
        accessibilityState={{ disabled: paused }}
        testID={`next.mark.${key}.runOut`}
      >
        {words}
      </Pressable>
    );
  const says = (mark: 'on' | 'notOn') =>
    t('service.next.markLabel', { item: name, who, mark: t(`service.mark.${mark}`) });
  const row = (
    <View style={across}>
      {words}
      <View
        style={[styles.answers, stacked && styles.answersStacked, paused && styles.off]}
        accessibilityRole="radiogroup"
      >
        <Answer
          ref={landing}
          label={t('service.mark.on')}
          says={says('on')}
          chosen={item.mark === 'on'}
          off={paused}
          onPress={() => acts.mark(id, item.key, 'on')}
          testID={`next.mark.${key}.on`}
        />
        <Answer
          label={t('service.mark.notOn')}
          says={says('notOn')}
          chosen={notOn}
          wrong
          off={paused}
          onPress={() => acts.mark(id, item.key, 'notOn')}
          testID={`next.mark.${key}.notOn`}
        />
      </View>
    </View>
  );
  if (!notOn && !unsettled) return row;

  return (
    <View style={[styles.left, !unsettled && styles.leftQuiet]}>
      {row}
      {notOn && !paused && (
        <View style={styles.leftActs}>
          {brings ? (
            <Press
              label={t('service.mark.bringAfter')}
              says={t('service.next.bringAfterWho', { item: name, who })}
              tall
              onPress={() => acts.bringAfter(id, item.key)}
              testID={`next.bringAfter.${key}`}
            />
          ) : (
            <Words size={14} weight="semibold">
              {t('service.next.nothingElse')}
            </Words>
          )}
        </View>
      )}
    </View>
  );
}

function FilledPlate({
  now,
  tray,
  row: { plate, items },
  acts,
  paused,
}: {
  now: Now;
  tray: NextTray;
  row: NextStop['rows'][number];
  acts: NextActs;
  paused: boolean;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const who = whoOf(speech, plate.guest);
  const offers = items.some((item) => item.mark === 'notOn') && !paused;

  return (
    <View testID={`next.plate.${plate.plate.id}`}>
      <View style={styles.plateHead}>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <SeatDisc seat={plate.guest.seat} />
        </View>
        <View
          style={styles.plateWho}
          accessible
          accessibilityLabel={spoken([who, ...flagsOf(speech, plate.guest)])}
        >
          <NameSeat guest={plate.guest} />
          <Flags guest={plate.guest} />
        </View>
      </View>
      {items.map((item) => (
        <ItemRow key={item.key} {...{ now, tray, plate, item, acts, paused }} />
      ))}
      {offers && (
        <View style={styles.takeOff}>
          <Press
            label={t('service.next.takeOff')}
            says={t('service.next.takeOffWho', { who })}
            glyph="missed"
            tall
            onPress={() => acts.takeOff(plate.plate.id)}
            testID={`next.takeOff.${plate.plate.id}`}
          />
        </View>
      )}
    </View>
  );
}

/** A stop with everything settled, folded to its name: what it has to say of its plates stays in sight. */
function StopFold({
  stop,
  tray,
  open,
  onPress,
}: {
  stop: NextStop;
  tray: NextTray;
  open: boolean;
  onPress: () => void;
}) {
  const speech = useSpeech();
  const press = usePress();
  const landing = useLanding(`stop.${stop.id}`);
  const mark = useMarkSize(18);

  return (
    <View>
      <Pressable
        ref={landing}
        onPress={() => press(onPress)}
        style={({ pressed }) => [styles.fold, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={storyWords(speech).settled(stop.name)}
        accessibilityState={{ expanded: open }}
        testID={`next.stop.${stop.id}`}
      >
        <GreenTick />
        <Wording size={17} weight="bold" style={styles.grow}>
          {stop.name}
        </Wording>
        <View style={open ? styles.up : styles.down}>
          <Mark name="chevron" size={mark} ink={BOARD.colorChevron} weight={2.2} />
        </View>
      </Pressable>
      {!open && (
        <View style={styles.notes}>
          <PlateNotes
            tray={tray}
            plates={noted(
              tray,
              stop.rows.map((row) => row.plate),
            )}
            inset={30}
          />
        </View>
      )}
    </View>
  );
}

export function TrayStops({
  now,
  tray,
  acts,
  paused,
}: {
  now: Now;
  tray: NextTray;
  acts: NextActs;
  paused: boolean;
}) {
  const { t } = useSpeech();
  const passed = tray.stage !== 'route';

  return tray.stops.map((stop, index) => {
    const settled = settledAt(stop);
    const open = now.opened === stop.id || (!passed && settled === false);
    const folds = settled === true;

    return (
      <View key={stop.id}>
        {folds ? (
          <StopFold {...{ stop, tray, open }} onPress={() => acts.openStop(stop)} />
        ) : (
          <View
            style={styles.stopHead}
            accessible
            accessibilityRole="header"
            accessibilityLabel={spoken([t('service.next.stop', { n: index + 1 }), stop.name])}
          >
            <Words size={13} weight="semibold" ink={INK2}>
              {t('service.next.stop', { n: index + 1 })}
            </Words>
            <Wording size={17} weight="bold">
              {stop.name}
            </Wording>
          </View>
        )}
        {(!folds || open) &&
          stop.cooks.map((cook) => (
            <CookLine key={cook} name={cook} line={t('service.next.dishesHere', { cook })} />
          ))}
        {settled == null && (
          <Words size={14} line={1.35} ink={INK2} accessible style={styles.pickUp}>
            {t('service.next.pickUp')}
          </Words>
        )}
        {passed && open && (
          <View style={styles.passed}>
            {stop.rows.map(({ plate }, row) => (
              <View key={plate.plate.id}>
                {row > 0 && <Hair inset={48} />}
                <OnTray tray={tray} plate={plate} />
              </View>
            ))}
          </View>
        )}
        {open && !passed && (
          <View style={styles.plates}>
            {rowsIn(now, stop).map((row, at) => (
              <View key={row.plate.plate.id}>
                {at > 0 && <Hair />}
                <FilledPlate {...{ now, tray, row, acts, paused }} />
              </View>
            ))}
          </View>
        )}
      </View>
    );
  });
}

/** A plate once its tray has passed the check: what is on it, and nothing to press. */
function OnTray({ tray, plate }: { tray: NextTray; plate: NextPlate }) {
  const speech = useSpeech();
  const dish = dishOf(speech, plate, afterOn(tray, plate));

  return (
    <View
      style={styles.plateHead}
      accessible
      accessibilityLabel={spoken([
        whoOf(speech, plate.guest),
        ...flagsOf(speech, plate.guest),
        dish,
      ])}
    >
      <SeatDisc seat={plate.guest.seat} />
      <View style={styles.plateWho}>
        <NameSeat guest={plate.guest} />
        <Flags guest={plate.guest} />
        <Words size={15} weight="semibold">
          {dish}
        </Words>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  note: {
    minHeight: 24,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 4,
  },
  notes: { gap: 4 },
  stopHead: { gap: 2, paddingTop: 10 },
  pickUp: { paddingTop: 4, paddingBottom: 10 },
  passed: { paddingTop: 6 },
  plates: { marginTop: 8, paddingTop: 6 },
  plateHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10 },
  plateWho: { flex: 1, minWidth: 0, gap: 4 },
  item: {
    minHeight: 52,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  itemStacked: {
    minHeight: 52,
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  itemWords: { gap: 4 },
  itemWordsBeside: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 128,
    minWidth: 0,
    paddingVertical: 4,
  },
  answers: {
    maxWidth: '100%',
    flexDirection: 'row',
    gap: 2,
    padding: 2,
    borderRadius: 14,
    backgroundColor: tokens.colorNeutralFill,
  },
  answersStacked: { flexDirection: 'column', alignSelf: 'stretch' },
  answer: {
    minHeight: 48,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  answerOn: { backgroundColor: tokens.colorCard, boxShadow: '0 1px 3px rgba(13,13,18,0.14)' },
  left: {
    marginVertical: 4,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: WRONG_WASH,
  },
  leftQuiet: {
    marginVertical: 0,
    paddingVertical: 0,
    paddingHorizontal: 0,
    backgroundColor: 'transparent',
  },
  leftActs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4, paddingBottom: 6 },
  takeOff: {
    flexDirection: 'row',
    marginTop: 6,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorNeutralFill,
  },
  fold: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  down: { transform: [{ rotate: '90deg' }] },
  up: { transform: [{ rotate: '-90deg' }] },
  off: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
});
