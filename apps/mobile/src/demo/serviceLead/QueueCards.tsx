import type { QueueBoardRead, QueueBoardSection, QueueMove, QueuePlaceRead } from '@soirely/domain';
import { queueTags } from '@soirely/domain';
import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  buildWords,
  noticeShown,
  noticeWords,
  onItWords,
  pickSaid,
  placeLine,
  queueControls,
  sectionLine,
} from '../../kit/queueBoard.ts';
import { tokens } from '../../theme/tokens.ts';
import { Guarded } from '../kitchenStation/HeldList.tsx';
import { Chevron, Mark, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import {
  Beside,
  Card,
  CardHead,
  Hair,
  Heard,
  INK2,
  SIDE,
  Strip,
  Tag,
  TextPress,
  useLanding,
} from '../serviceNext/NextKit.tsx';
import { spoken } from '../serviceNext/nextWords.ts';
import { PressZone, usePress } from '../serviceNext/PressZone.tsx';
import type { Speech } from '../writeToGuests/writeWords.ts';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { Selected } from './GoingCards.tsx';
import { PersonDisc } from './LeadKit.tsx';
import { StepPress } from '../serviceNext/StepPress.tsx';
import type { Now } from './leadNow.ts';
import type { LeadActs } from './leadScreen.ts';
import { storyWords } from './leadWords.ts';

/** Who is on a section, and how many tables it has. */
export const lineOfSection = ({ i18n, locale }: Speech, section: QueueBoardSection) =>
  sectionLine(i18n.t, locale, section);

/** Each section's way to its queue, before anything is fired. */
export function QueueList({
  board,
  chosen,
  acts,
}: {
  board: QueueBoardRead;
  chosen: string | null;
  acts: LeadActs;
}) {
  const { t } = useSpeech();

  return (
    <Card testID="lead.queues">
      <CardHead glyph="queue" title={t('service.queue.title')} />
      {board.sections.map((section, index) => (
        <Fragment key={section.id}>
          {index > 0 && <Hair />}
          <SectionPress {...{ section, acts }} chosen={section.id === chosen} />
        </Fragment>
      ))}
    </Card>
  );
}

function SectionPress({
  section,
  chosen,
  acts,
}: {
  section: QueueBoardSection;
  chosen: boolean;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const press = usePress();
  const ref = useLanding(`section.${section.id}`);
  const line = lineOfSection(speech, section);

  return (
    <Pressable
      ref={ref}
      onPress={() => press(() => acts.section(section.id))}
      style={({ pressed }) => [styles.section, chosen && styles.chosen, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={spoken([
        section.name,
        line,
        t('service.queue.showSection', { section: section.name }),
      ])}
      accessibilityState={{ selected: chosen }}
      testID={`lead.section.${section.id}`}
    >
      <View style={styles.sectionWords}>
        <Words size={16} line={1.3} weight="semibold">
          {section.name}
        </Words>
        <Words size={14} line={1.35} ink={INK2}>
          {line}
        </Words>
        {chosen && <Selected />}
      </View>
      <Chevron />
    </Pressable>
  );
}

/** Who is on a section, and what each has in hand. */
export function OnItCard({
  board,
  section,
}: {
  board: QueueBoardRead;
  section: QueueBoardSection;
}) {
  const { t, i18n } = useSpeech();

  return (
    <Card testID="lead.onIt">
      <CardHead glyph="crew" title={t('service.queue.onIt')} />
      {section.people.length === 0 ? (
        <Person
          name={null}
          title={t('service.queue.nobodyOn', { section: section.name })}
          line={t('service.queue.putSomeone')}
        />
      ) : (
        section.people.map((one) => (
          <Person
            key={one.id}
            name={one.name}
            title={one.name}
            line={onItWords(i18n.t, board, section, one)}
          />
        ))
      )}
    </Card>
  );
}

function Person({ name, title, line }: { name: string | null; title: string; line: string }) {
  const side = useMarkSize(36);
  const mark = useMarkSize(18);

  return (
    <Heard said={spoken([title, line])} style={styles.person}>
      {name == null ? (
        <Beside words={15} mark={side}>
          <View style={[styles.disc, { width: side, height: side, borderRadius: side / 2 }]}>
            <Mark name="userX" size={mark} ink={tokens.colorInk} weight={2.2} />
          </View>
        </Beside>
      ) : (
        <PersonDisc name={name} size={36} words={15} />
      )}
      <View style={styles.personWords}>
        <Words size={15} line={1.3} weight="semibold">
          {title}
        </Words>
        {line !== '' && (
          <Words size={14} line={1.35} ink={INK2} figures>
            {line}
          </Words>
        )}
      </View>
    </Heard>
  );
}

/** A section's tables in the order its trays go to them; each move acts at once, and a new order can be built by pressing them. */
export function QueueCard({
  section,
  now,
  roomy,
  acts,
}: {
  section: QueueBoardSection;
  now: Now;
  /** An iPad's own column: its controls are beside a table that has nothing under its name. */
  roomy: boolean;
  acts: LeadActs;
}) {
  const { t, locale, i18n } = useSpeech();
  const heading = useLanding('queue');
  const { queue } = now;
  const built = queue.build?.section === section.id ? queue.build : null;
  const notice = noticeShown(queue, section.id);
  const words = built == null ? null : buildWords(i18n.t, locale, section, built.picked);
  const places = section.places.map(({ key }) => key);

  if (places.length === 0)
    return (
      <Card testID="lead.queue">
        <CardHead glyph="queue" title={t('service.queue.title')} ref={heading} />
        <Words size={15} line={1.4} ink={INK2} accessible style={styles.none}>
          {t('service.queue.noTables', { section: section.name })}
        </Words>
      </Card>
    );

  return (
    <Card testID="lead.queue">
      <CardHead
        glyph="queue"
        title={t('service.queue.title')}
        ref={heading}
        end={
          built == null &&
          places.length > 1 && (
            <View style={styles.build}>
              <TextPress
                label={t('service.queue.build')}
                lands="build"
                onPress={() => acts.build(section.id)}
                testID="lead.build"
              />
            </View>
          )
        }
      />
      {words == null ? (
        <Words size={14} line={1.35} ink={INK2} accessible style={styles.note}>
          {t('service.queue.explain')}
        </Words>
      ) : (
        <Building {...{ words }} picked={built?.picked.length ?? 0} />
      )}
      {notice != null && (
        <View style={styles.notice}>
          <Strip
            look="ruby"
            glyph="info"
            words={noticeWords(i18n.t, notice)}
            testID="lead.queue.notice"
          />
        </View>
      )}
      <Guarded changes={`${places.join('|')}.${built == null}`}>
        {section.places.map((place, index) => (
          <Fragment key={place.key}>
            {index > 0 && <Hair inset={48} />}
            {built == null ? (
              <Place {...{ place, index, section, roomy, now, acts }} />
            ) : (
              <PickPlace {...{ place, acts }} picked={built.picked} />
            )}
          </Fragment>
        ))}
      </Guarded>
      {words != null && (
        <PressZone stands={Number(built != null)} isNew strict style={styles.saves}>
          <StepPress
            label={words.save}
            state={words.canSave ? 'on' : 'off'}
            lands="save"
            onPress={acts.save}
            testID="lead.save"
          />
          <TextPress
            label={t('service.queue.cancel')}
            centred
            onPress={acts.leaveBuild}
            testID="lead.leaveBuild"
          />
        </PressZone>
      )}
    </Card>
  );
}

function Building({ words: { line }, picked }: { words: { line: string }; picked: number }) {
  const { t } = useSpeech();

  return (
    <View style={styles.building}>
      <Words size={15} line={1.35} weight="medium" accessible>
        {t('service.queue.buildStart')}
      </Words>
      {picked > 0 && (
        <Words size={14} line={1.35} ink={INK2} accessible>
          {line}
        </Words>
      )}
    </View>
  );
}

function Place({
  place,
  index,
  section,
  roomy,
  now,
  acts,
}: {
  place: QueuePlaceRead;
  index: number;
  section: QueueBoardSection;
  roomy: boolean;
  now: Now;
  acts: LeadActs;
}) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const name = place.name ?? '';
  const line = usePlaceLine(place);
  const tags = tagsOf(t, section, place);
  const next = tags.some(({ kind }) => kind === 'next');
  const bare = line === '' && tags.length === 0;
  const beside = bare && roomy && !stacked;
  const moves = queueControls(index, section.places.length);
  const controls = moves.length > 0 && (
    <Moves {...{ moves, name, section, now, acts }} table={place.key} keep={!stacked} />
  );
  const count = section.places.length;

  return (
    <View style={styles.placeAll} testID={`lead.place.${place.key}`}>
      <View style={[styles.place, beside && styles.placeBeside]}>
        <PlaceDisc number={index + 1} look={next ? 'next' : 'quiet'} />
        <Heard
          said={spoken([
            t('service.queue.placeOf', { at: index + 1, count }),
            name,
            ...tags.map(({ label }) => label),
            line,
          ])}
          place={styles.placeWords}
          style={styles.placeLines}
        >
          <Words size={16} line={1.3} weight="semibold">
            {name}
          </Words>
          {tags.length > 0 && (
            <View style={styles.tags}>
              {tags.map(({ kind, label }) => (
                <Tag
                  key={kind}
                  word={label}
                  look={kind === 'tray' || kind === 'next' ? 'tint' : 'quiet'}
                  {...(kind === 'served'
                    ? { glyph: 'tick' }
                    : kind === 'owed'
                      ? { glyph: 'clock' }
                      : {})}
                />
              ))}
            </View>
          )}
          {line !== '' && (
            <Words size={14} line={1.35} ink={INK2} figures>
              {line}
            </Words>
          )}
        </Heard>
        {beside && controls}
      </View>
      {!beside && controls}
    </View>
  );
}

/** The app keeps each of a place's facts on one line, which larger text has no room for. */
function usePlaceLine(place: QueuePlaceRead): string {
  const line = placeLine(useSpeech().i18n.t, place);

  return useStacked() ? line.replaceAll('\u00a0', ' ') : line;
}

/** As the app tags a place, with a tray's waiter by their whole name. */
function tagsOf(
  t: ReturnType<typeof useSpeech>['t'],
  section: QueueBoardSection,
  place: QueuePlaceRead,
): { kind: 'tray' | 'next' | 'served' | 'owed'; label: string }[] {
  return queueTags(section, place).map(({ kind }) => ({
    kind,
    label:
      kind === 'tray'
        ? t('service.queue.tag.tray', { name: place.trays[0]?.name ?? '' })
        : t(`service.queue.tag.${kind}`),
  }));
}

function Moves({
  moves,
  name,
  table,
  section,
  keep,
  now,
  acts,
}: {
  moves: readonly (QueueMove | null)[];
  name: string;
  table: string;
  section: QueueBoardSection;
  /** What cannot be done keeps its room, so that each control is under the one over it. */
  keep: boolean;
  now: Now;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const press = usePress();

  const [forward, ...steps] = moves.map((move, index) =>
    move == null ? (
      keep && <View key={index} style={index === 0 ? styles.forwardRoom : styles.stepRoom} />
    ) : (
      <MovePress
        key={index}
        move={move}
        label={move === 'forward' ? storyWords(speech).forward : null}
        says={
          move === 'forward'
            ? storyWords(speech).forwardSaid(name)
            : speech.t(`service.queue.move.${move}`, { table: name })
        }
        lands={`move.${move}.${table}`}
        off={now.queue.notice?.kind === 'offline'}
        onPress={() => press(() => acts.move(section.id, table, move))}
        testID={`lead.move.${move}.${table}`}
      />
    ),
  );

  return (
    <View style={styles.moves}>
      {forward}
      <View style={styles.steps} testID={`lead.steps.${table}`}>
        {steps}
      </View>
    </View>
  );
}

function MovePress({
  move,
  label,
  says,
  lands,
  off,
  onPress,
  testID,
}: {
  move: QueueMove;
  label: string | null;
  says: string;
  lands: string;
  off: boolean;
  onPress: () => void;
  testID: string;
}) {
  const mark = useMarkSize(18);
  const ref = useLanding(lands);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [
        styles.move,
        label == null ? styles.moveRound : styles.moveForward,
        (pressed || off) && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={says}
      testID={testID}
    >
      <View style={move === 'up' && styles.turned}>
        <Mark
          name={move === 'forward' ? 'forward' : 'down'}
          size={mark}
          ink={tokens.colorAccent}
          weight={2.4}
        />
      </View>
      {label != null && (
        <Words size={15} line={1.2} weight="semibold" ink={tokens.colorAccent}>
          {label}
        </Words>
      )}
    </Pressable>
  );
}

function PlaceDisc({ number, look }: { number: number | null; look: 'quiet' | 'next' | 'picked' }) {
  const side = useMarkSize(36);
  const quiet = look === 'quiet';

  return (
    <Beside words={16} mark={side}>
      <View
        style={[
          styles.disc,
          { width: side, height: side, borderRadius: side / 2 },
          look === 'next' && styles.discNext,
          look === 'picked' && styles.discPicked,
        ]}
      >
        {number != null && (
          <Words
            size={16}
            line={1.1}
            weight="bold"
            figures
            ink={quiet ? tokens.colorInk : tokens.colorInkOnDark}
            maxFontSizeMultiplier={1.6}
            importantForAccessibility="no"
          >
            {String(number)}
          </Words>
        )}
      </View>
    </Beside>
  );
}

function PickPlace({
  place,
  picked,
  acts,
}: {
  place: QueuePlaceRead;
  picked: readonly string[];
  acts: LeadActs;
}) {
  const { i18n } = useSpeech();
  const press = usePress();
  const name = place.name ?? '';
  const at = picked.indexOf(place.key);
  const line = usePlaceLine(place);

  return (
    <Pressable
      onPress={() => press(() => acts.pick(place.key))}
      style={({ pressed }) => [styles.place, styles.placePick, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={spoken([pickSaid(i18n.t, name, picked, place.key), line])}
      accessibilityState={{ selected: at >= 0 }}
      testID={`lead.pick.${place.key}`}
    >
      <PlaceDisc number={at < 0 ? null : at + 1} look={at < 0 ? 'quiet' : 'picked'} />
      <View style={styles.placeWords}>
        <Words size={16} line={1.3} weight="semibold">
          {name}
        </Words>
        {line !== '' && (
          <Words size={14} line={1.35} ink={INK2} figures>
            {line}
          </Words>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  note: { paddingBottom: 2 },
  none: { paddingTop: 2, paddingBottom: 12 },
  section: {
    minHeight: 60,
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
  sectionWords: { flex: 1, minWidth: 0, gap: 4 },
  person: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  personWords: { flex: 1, minWidth: 0, gap: 1 },
  disc: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorNeutralFill,
  },
  discNext: { backgroundColor: tokens.colorInk },
  discPicked: { backgroundColor: tokens.colorAccent },
  build: { flexShrink: 1, marginVertical: -8 },
  notice: { paddingVertical: 6 },
  building: { gap: 4, paddingBottom: 4 },
  saves: { gap: 4, paddingTop: 8, paddingBottom: 6 },
  placeAll: { gap: 8, paddingVertical: 12 },
  place: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  placePick: { paddingVertical: 12 },
  placeBeside: { alignItems: 'center' },
  placeWords: { flex: 1, minWidth: 0 },
  placeLines: { gap: 4 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  moves: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8 },
  steps: { flexDirection: 'row', gap: 8 },
  forwardRoom: { width: 149, height: 48 },
  stepRoom: { width: 48, height: 48 },
  move: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 24,
    backgroundColor: tokens.colorAccentTint,
  },
  moveRound: { width: 48 },
  moveForward: { minWidth: 149, maxWidth: '100%', paddingHorizontal: 14, paddingVertical: 8 },
  turned: { transform: [{ rotate: '180deg' }] },
});
