import { type NextAsk, type ServiceGuestRead, nextView } from '@soirely/domain';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { RadioMark } from '../../components/RadioMark.tsx';
import { type AskOption, askOptions } from '../../kit/askWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { AtFirstLine, Mark, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { Card, Flags, Hair, INK2, Press, Strip, useLanding } from './NextKit.tsx';
import type { NextActs } from './nextActs.ts';
import { DISH } from './nextEvening.ts';
import { gets } from './nextGets.ts';
import { type Late, type Now, type OpenAsk, askKey, floorNow } from './nextNow.ts';
import { flagsOf, refusedWords, seatOf, spoken, storyWords } from './nextWords.ts';
import { usePress } from './PressZone.tsx';

export const askedItem = (ask: OpenAsk) => DISH[ask.item] ?? '';

interface Asked {
  guest: ServiceGuestRead;
  options: AskOption[];
  late: Late | null;
}

/** What a guest can't have comes after what they can. */
const refusedLast = (options: readonly AskOption[]) => [
  ...options.filter((one) => one.refused == null),
  ...options.filter((one) => one.refused != null),
];

/** The guests still to answer, in seat order. One the floor lead has chosen for since keeps the answers they had until this device hears of it. */
function useAsked(now: Now, ask: OpenAsk): { table: string; asked: Asked[] } {
  const { i18n } = useSpeech();

  return useMemo(() => {
    const steps = now.steps.filter((step) => !('turn' in step && step.turn.kind === 'leadChose'));
    const floor = floorNow({ before: now.before, steps });
    const course = floor.courses.find((one) => one.course.id === ask.courseId);
    const open: NextAsk | undefined = nextView(floor, 'en-GB').asks.find(
      (one) => askKey(one) === ask.key,
    );
    const table = course?.tables.find((one) => one.key === ask.table)?.name ?? '';
    if (course == null || open == null) return { table, asked: [] };

    return {
      table,
      asked: open.guests
        .filter((one) => ask.guests.includes(one.guest.id))
        .map((one) => ({
          guest: one.guest,
          options: refusedLast(
            askOptions(
              i18n.t,
              course,
              one.guest,
              ask.item,
              one.ask,
              one.guest.name ?? i18n.t('service.floor.seat', { seat: one.guest.seat }),
            ),
          ),
          late: ask.late[one.guest.id] ?? null,
        })),
    };
  }, [now.before, now.steps, ask, i18n]);
}

function OptionRow({
  option,
  chosen,
  off,
  onPress,
  testID,
}: {
  option: AskOption;
  chosen: boolean;
  off: boolean;
  onPress: () => void;
  testID: string;
}) {
  const press = usePress();
  const { refused } = option;
  if (refused != null)
    return (
      <View
        style={styles.option}
        accessible
        accessibilityLabel={spoken([option.said, refused.line, refused.note])}
        testID={testID}
      >
        <AtFirstLine on words={17} mark={22} inset={1}>
          <Mark name="missed" size={22} ink={tokens.colorBrokenText} weight={2.2} />
        </AtFirstLine>
        <View style={styles.optionWords}>
          <Wording size={17} ink={INK2}>
            {option.label}
          </Wording>
          <Words size={13} line={1.4} weight="semibold" ink={tokens.colorBrokenText}>
            {refused.note === '' ? refused.line : refused.note}
          </Words>
        </View>
      </View>
    );

  return (
    <Pressable
      onPress={() => press(onPress)}
      disabled={off}
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
      accessibilityRole="radio"
      accessibilityLabel={option.said}
      accessibilityState={{ checked: chosen, disabled: off }}
      testID={testID}
    >
      <AtFirstLine on words={17} mark={22} inset={1}>
        <RadioMark on={chosen} />
      </AtFirstLine>
      <View style={styles.optionWords}>
        <Wording size={17} weight={chosen ? 'semibold' : 'regular'}>
          {option.label}
        </Wording>
      </View>
    </Pressable>
  );
}

/** Over a guest's answers. */
const TOP = 4;

function GuestAsked({
  now,
  table,
  asked: { guest, options, late },
  acts,
}: {
  now: Now;
  table: string;
  asked: Asked;
  acts: NextActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const [tall, setTall] = useState(0);
  const [said, setSaid] = useState(0);
  const [rows, setRows] = useState<Readonly<Record<string, number>>>({});
  const landing = useLanding(`guest.${guest.id}`);
  const refusal = useLanding(`late.${guest.id}`);
  const refused =
    now.refused?.kind === 'answer' && now.refused.guest === guest.id ? now.refused : null;
  const chosen = late == null ? null : (options.find((one) => one.with === late.with) ?? null);
  const chosenTall = TOP + (rows[chosen?.with ?? 'without'] ?? 0);
  const where = t('service.next.requestSeat', { table, seat: guest.seat });
  const whereSaid = storyWords(speech).seatSaid(table, String(guest.seat));

  return (
    <Card style={styles.card} testID={`next.asked.${guest.id}`}>
      <View
        ref={landing}
        style={styles.who}
        accessible
        accessibilityLabel={spoken([guest.name, whereSaid, ...flagsOf(speech, guest)])}
      >
        <Wording size={17} line={1.35} weight="semibold">
          {guest.name ?? seatOf(speech, guest)}
        </Wording>
        <Words size={14} line={1.35} ink={INK2} figures>
          {where}
        </Words>
        <Flags guest={guest} />
      </View>
      {refused != null && (
        <View style={styles.told}>
          <Strip look="ruby" glyph="wifiOff" words={refusedWords(speech, now.before, refused)} />
        </View>
      )}
      <View>
        <View
          style={[styles.options, late != null && styles.unseen]}
          onLayout={({ nativeEvent }) => setTall(nativeEvent.layout.height)}
          pointerEvents={late == null ? 'auto' : 'none'}
          accessibilityElementsHidden={late != null}
          importantForAccessibility={late == null ? 'auto' : 'no-hide-descendants'}
          aria-hidden={late != null}
          accessibilityRole="radiogroup"
        >
          {options.map((option, index) => (
            <View
              key={option.with ?? 'without'}
              onLayout={({ nativeEvent: { layout } }) =>
                setRows((had) => ({ ...had, [option.with ?? 'without']: layout.height }))
              }
            >
              {index > 0 && <Hair inset={34} />}
              <OptionRow
                option={option}
                chosen={false}
                off={late != null}
                onPress={() => acts.answer(guest.id, option.with)}
                testID={`next.answer.${guest.id}.${option.with ?? 'without'}`}
              />
            </View>
          ))}
        </View>
        {late != null && (
          <View style={{ minHeight: tall }}>
            <View
              style={styles.told}
              onLayout={({ nativeEvent }) => setSaid(nativeEvent.layout.height)}
            >
              <Strip
                ref={refusal}
                look="ruby"
                glyph="x"
                words={gets(speech, late)}
                testID={`next.late.${guest.id}`}
              />
            </View>
            {chosen != null && said > 0 && said + chosenTall <= tall && (
              <View style={[styles.options, styles.over]}>
                <OptionRow
                  option={chosen}
                  chosen
                  off
                  onPress={() => undefined}
                  testID={`next.chosen.${guest.id}`}
                />
              </View>
            )}
          </View>
        )}
      </View>
    </Card>
  );
}

/** Everybody the question is for, in one column or two: a guest keeps their column as others answer. */
export function AskGuests({
  now,
  ask,
  two = false,
  acts,
}: {
  now: Now;
  ask: OpenAsk;
  two?: boolean;
  acts: NextActs;
}) {
  const { table, asked } = useAsked(now, ask);
  const stacked = useStacked();
  const card = (one: Asked) => (
    <GuestAsked key={one.guest.id} asked={one} {...{ now, table, acts }} />
  );
  if (!two || stacked) return <View style={styles.list}>{asked.map(card)}</View>;
  const side = (at: number) =>
    asked.filter((one) => ask.guests.indexOf(one.guest.id) % 2 === at).map(card);

  return (
    <View style={styles.columns}>
      <View style={styles.column}>{side(0)}</View>
      <View style={styles.column}>{side(1)}</View>
    </View>
  );
}

export function AskIntro() {
  const { t } = useSpeech();

  return (
    <Words size={15} line={1.4} ink={INK2} accessible style={styles.intro}>
      {t('service.ask.intro')}
    </Words>
  );
}

/** What is asked, and the way out of it beside that: the question's own heading on an iPad. */
export function AskHead({
  now,
  ask,
  within,
  acts,
}: {
  now: Now;
  ask: OpenAsk;
  /** In its own card among the others, and not a pane of its own. */
  within: boolean;
  acts: NextActs;
}) {
  const { t } = useSpeech();
  const { table } = useAsked(now, ask);
  const landing = useLanding('ask');

  return (
    <View style={styles.head}>
      <View style={styles.headWords}>
        <Wording
          ref={landing}
          size={within ? 24 : 28}
          line={within ? 1.2 : 1.1}
          weight="bold"
          tracking={within ? 0 : -0.02}
          accessible
          heading
        >
          {t('service.ask.openTitle', { table })}
        </Wording>
        <Words
          size={within ? 16 : 15}
          line={1.35}
          weight={within ? 'semibold' : 'regular'}
          ink={within ? tokens.colorInk : INK2}
          accessible
        >
          {t('service.ask.ranOut', { item: askedItem(ask) })}
        </Words>
        {within && (
          <Words size={15} line={1.35} ink={INK2} accessible>
            {t('service.ask.intro')}
          </Words>
        )}
      </View>
      <Press
        label={t('steps.close')}
        glyph="x"
        tall
        onPress={acts.closeAsk}
        lands="closeAsk"
        testID="next.ask.close"
      />
    </View>
  );
}

/** The question opened under its own line, on an iPad held upright. */
export function AskInPlace(props: { now: Now; ask: OpenAsk; acts: NextActs }) {
  return (
    <View style={styles.within} testID="next.askInPlace">
      <Hair />
      <AskHead {...props} within />
      <AskGuests {...props} two />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 16 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  column: { flex: 1, minWidth: 0, gap: 12 },
  card: { paddingBottom: 4 },
  who: { gap: 3 },
  told: { paddingTop: 10 },
  options: { paddingTop: TOP },
  over: { opacity: 0.45 },
  unseen: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0 },
  option: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 10,
  },
  optionWords: { flex: 1, minWidth: 0, gap: 2 },
  intro: { paddingHorizontal: 4 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  headWords: { flex: 1, minWidth: 0, gap: 4 },
  within: { gap: 12, paddingTop: 12 },
  pressed: { opacity: 0.6 },
});
