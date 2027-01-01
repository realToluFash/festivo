import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { StationItemLine } from '../../kit/kitchenStation.ts';
import { heardOnly } from '../../components/heardOnly.ts';
import { useReadOut } from '../../components/ReadOut.tsx';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { INK2, useLanding } from '../serviceNext/NextKit.tsx';
import { hourOf, spoken } from '../serviceNext/nextWords.ts';
import { usePress } from '../serviceNext/PressZone.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { Guarded } from './HeldList.tsx';
import { KeptRoom } from './KeptRoom.tsx';
import { ButtonRow, NamedCard } from './NamedCard.tsx';
import type { StationActs } from './stationActs.ts';
import { type Dish, nameOfDish } from './stationEvening.ts';
import { MarkedLine, StatePill, Switch, TintPress, useIPad } from './StationKit.tsx';
import { ETAS, type Eta, type Note, type Now, isLinked, undoOf } from './stationNow.ts';
import { dishLine, dishName, noteLine, refusalLine, storyWords } from './stationWords.ts';

export const partOfDish = (dish: string) => `dish.${dish}`;

interface Props {
  now: Now;
  line: StationItemLine;
  /** The dish last pressed. */
  worked: string | null;
  acts: StationActs;
}

/** Everything about the dish but its open times: a press made before any of it changed is not for what stands there now. */
function changesOf(now: Now, { item, runOut }: StationItemLine, dish: Dish): string {
  const note = now.notes[dish];

  return [
    item.state,
    item.readyIn,
    runOut?.at,
    isLinked(now, dish),
    now.stock[dish],
    note == null ? '' : JSON.stringify(note),
    undoOf(now, dish)?.at,
    now.kept.filter((one) => one.dish === dish).length,
  ].join('|');
}

export function DishCard({ now, line, worked, acts }: Props) {
  const dish = line.key as Dish;

  return (
    <Guarded name={partOfDish(dish)} changes={changesOf(now, line, dish)}>
      <NamedCard
        name={partOfDish(dish)}
        title={<Name {...{ now, line }} dish={dish} />}
        count={<Count line={line} />}
        end={<State {...{ now, line }} dish={dish} />}
        testID={`station.dish.${dish}`}
      >
        {isLinked(now, dish) ? (
          <TurnedDown {...{ now, dish, acts }} />
        ) : line.runOut != null ? (
          <HasRunOut {...{ line, dish, acts }} />
        ) : (
          <Marks {...{ now, line, dish, worked, acts }} />
        )}
        {now.notes[dish] != null && !isLinked(now, dish) && (
          <Told
            note={now.notes[dish]}
            item={line.name ?? ''}
            lands={`note.${dish}`}
            onGotIt={() => acts.putAway(dish)}
          />
        )}
      </NamedCard>
    </Guarded>
  );
}

function stateOf(
  { now, line, dish }: { now: Now; line: StationItemLine; dish: Dish },
  speech: ReturnType<typeof useSpeech>,
): Parameters<typeof StatePill>[0] {
  const { t } = speech;
  const words = storyWords(speech);
  const stock = now.stock[dish];
  if (isLinked(now, dish)) return { word: words.notSent, glyph: 'undo', look: 'topaz' };
  if (stock === 'unconfirmed' || stock === 'again')
    return { word: words.unconfirmed, glyph: 'warn', look: 'topaz' };
  if (line.runOut != null)
    return {
      word: t('station.runOut.at', { time: hourOf(line.runOut.at) }),
      glyph: 'missed',
      look: 'ruby',
    };
  if (line.heldUp != null) return { word: t('station.heldUp'), glyph: 'hourglass', look: 'topaz' };
  if (line.item.state === 'preparing') return { word: t('service.item.preparing'), glyph: 'clock' };

  return { word: t('service.item.ready') };
}

const countOf = ({ t }: ReturnType<typeof useSpeech>, line: StationItemLine): string | null =>
  line.runOut == null
    ? t('station.toDish', { count: line.toDish })
    : line.waitingForChoice === 0
      ? null
      : t('station.runOut.waiting', { count: line.waitingForChoice });

function Name({ now, line, dish }: { now: Now; line: StationItemLine; dish: Dish }) {
  const speech = useSpeech();
  const landing = useLanding(partOfDish(dish));
  const name = dishName(speech, line);

  return (
    <View
      ref={landing}
      collapsable={false}
      {...heardOnly()}
      accessibilityRole="header"
      accessibilityLabel={spoken([
        name,
        countOf(speech, line),
        stateOf({ now, line, dish }, speech).word.replaceAll(' · ', ', '),
      ])}
    >
      <Wording size={useIPad() ? 20 : 18} line={1.25} weight="bold" accessible={false}>
        {name}
      </Wording>
    </View>
  );
}

function Count({ line }: { line: StationItemLine }) {
  const words = countOf(useSpeech(), line);
  const size = useIPad() ? 19 : 17;
  if (words == null) return null;

  return (
    <Words size={size} weight="semibold" figures importantForAccessibility="no">
      {words}
    </Words>
  );
}

function State(props: { now: Now; line: StationItemLine; dish: Dish }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <StatePill {...stateOf(props, useSpeech())} />
    </View>
  );
}

const etaKey = (eta: Eta) => (eta == null ? 'none' : String(eta));

function Marks({ now, line, dish, worked, acts }: Props & { dish: Dish }) {
  const speech = useSpeech();
  const { t } = speech;
  const item = dishName(speech, line);
  const words = storyWords(speech);
  const stock = now.stock[dish];
  const unsure = stock === 'unconfirmed' || stock === 'again';
  const preparing = line.item.state === 'preparing';
  const times = preparing || now.choosing === dish;
  const undo = undoOf(now, dish);
  const how = dishLine(speech, line);
  const late = line.heldUp != null;
  const stacked = useStacked();

  return (
    <>
      {how != null && (
        <MarkedLine
          glyph={late ? 'hourglass' : 'clock'}
          words={how}
          {...(late ? { ink: BOARD.colorReplyMaybeInk, weight: 'semibold' } : {})}
        />
      )}
      <Waiting
        waits={now.kept.some((one) => one.dish === dish)}
        online={now.held == null}
        {...{ dish, worked }}
      />
      <ButtonRow name="switch">
        <Switch
          options={[
            {
              key: 'ready',
              word: t('service.item.ready'),
              says: `${item}, ${t('service.item.ready')}`,
              glyph: 'tick',
              ink: BOARD.colorDone,
            },
            {
              key: 'preparing',
              word: t('service.item.preparing'),
              says: `${item}, ${t('service.item.preparing')}`,
              glyph: 'clock',
              ink: BOARD.colorReplyMaybe,
            },
          ]}
          chosen={times ? 'preparing' : 'ready'}
          off={unsure}
          onChoose={(to) => {
            if (to === 'ready') acts.mark(dish, 'ready');
            else if (!preparing) acts.openTimes(dish);
          }}
          testID={`station.mark.${dish}`}
        />
      </ButtonRow>
      {times && (
        <ButtonRow name="times">
          <View style={styles.times}>
            <Words size={13} weight="semibold" ink={INK2}>
              {t('station.readyInAbout')}
            </Words>
            <Switch
              options={ETAS.map((eta) => ({
                key: etaKey(eta),
                word: eta == null ? t('station.noTime') : t('station.minutes', { count: eta }),
                says:
                  eta == null
                    ? t('station.noTimeSaid', { item })
                    : t('station.minutesSaid', { item, count: eta }),
                glyph: 'tick',
              }))}
              chosen={preparing ? etaKey((line.item.readyIn ?? null) as Eta) : null}
              off={unsure}
              onChoose={(key) =>
                acts.mark(dish, 'preparing', ETAS.find((eta) => etaKey(eta) === key) ?? null)
              }
              testID={`station.eta.${dish}`}
            />
          </View>
        </ButtonRow>
      )}
      <ButtonRow name="runOut">
        <TintPress
          label={t('station.runOut.action')}
          says={t('station.runOut.actionSaid', { item })}
          glyph="missed"
          off={unsure ? 0.45 : stock != null ? 0.55 : null}
          busy={stock != null}
          lands={`runOut.${dish}`}
          onPress={() => acts.askRunOut(dish)}
          testID={`station.runOut.${dish}`}
        />
      </ButtonRow>
      {undo != null && (
        <ButtonRow name="undo">
          <View style={[styles.undo, stacked && styles.undoStacked]}>
            <Words
              size={13}
              line={1.4}
              ink={INK2}
              figures
              accessible
              style={!stacked && styles.grow}
            >
              {t(undo.to === 'ready' ? 'station.undoReady' : 'station.undoPreparing', {
                time: hourOf(undo.at),
                count: 2,
              })}
            </Words>
            <TintPress
              label={t('station.undo')}
              says={spoken([t('station.undo'), item])}
              glyph="undo"
              tall={36}
              onPress={() => acts.undo(dish)}
              testID={`station.undo.${dish}`}
            />
          </View>
        </ButtonRow>
      )}
      {unsure && (
        <Unsure
          title={words.noAvailability}
          label={words.checkAgain}
          reads={stock === 'again'}
          onCheck={() => acts.checkAgain(dish)}
        />
      )}
    </>
  );
}

interface WaitingProps {
  waits: boolean;
  dish: Dish;
  worked: string | null;
  online: boolean;
}

/** Once the connection has sent what waited, its line's room stays until another dish is pressed, or Run out… would come up to where a time was. */
function Waiting({ waits, dish, worked, online }: WaitingProps) {
  const word = useSpeech().t('service.waitingToSend');
  const [was, setWas] = useState({ waits, worked, room: waits });
  const sameHand = worked === was.worked || worked === dish;
  const room = waits || (was.waits ? online : was.room && sameHand);
  if (was.waits !== waits || was.worked !== worked || was.room !== room)
    setWas({ waits, worked, room });
  if (!room) return null;

  return (
    <KeptRoom>
      {waits && (
        <View style={styles.start} {...heardOnly()} accessibilityLabel={word}>
          <StatePill word={word} glyph="clock" />
        </View>
      )}
    </KeptRoom>
  );
}

function HasRunOut({ line, dish, acts }: { line: StationItemLine; dish: Dish; acts: StationActs }) {
  const speech = useSpeech();
  const { t } = speech;

  return (
    <ButtonRow name="available">
      <TintPress
        label={t('station.runOut.available')}
        says={t('station.runOut.availableSaid', { item: dishName(speech, line) })}
        glyph="undo"
        tall={48}
        wide
        lands={`available.${dish}`}
        onPress={() => acts.markAvailable(dish)}
        testID={`station.available.${dish}`}
      />
    </ButtonRow>
  );
}

/** In the place of the switch a mark was pressed on, what has happened to it, and the way to the whole of it. */
function TurnedDown({ now, dish, acts }: { now: Now; dish: Dish; acts: StationActs }) {
  const speech = useSpeech();
  const words = storyWords(speech);
  const refused = now.box.find((one) => one.dish === dish);
  const stacked = useStacked();
  if (refused == null) return null;

  return (
    <>
      <View style={[styles.refused, stacked && styles.refusedStacked]}>
        <Words size={14} line={1.35} weight="medium" figures accessible>
          {refusalLine(speech, now, refused)}
        </Words>
      </View>
      <ButtonRow name="update">
        <TintPress
          label={words.showUpdate}
          says={spoken([words.showUpdate, nameOfDish(dish)])}
          glyph="up"
          lands={`update.${dish}`}
          onPress={() => acts.showUpdate(dish)}
          testID={`station.update.${dish}`}
        />
      </ButtonRow>
    </>
  );
}

function Told({
  note,
  item,
  lands,
  onGotIt,
}: {
  note: Note;
  item: string;
  lands: string;
  onGotIt: () => void;
}) {
  const speech = useSpeech();
  const place = useLanding(lands);
  const words = noteLine(speech, note, item);
  const press = usePress();
  useReadOut(words);

  return (
    <ButtonRow name="note">
      <NoticeCard
        look="topaz"
        title={words}
        fix={{
          label: speech.t('station.gotIt'),
          onPress: () => press(onGotIt),
          testID: 'station.note.gotIt',
        }}
        place={place}
        testID="station.note"
      />
    </ButtonRow>
  );
}

function Unsure({
  title,
  label,
  reads,
  onCheck,
}: {
  title: string;
  label: string;
  reads: boolean;
  onCheck: () => void;
}) {
  const press = usePress();
  useReadOut(title);

  return (
    <ButtonRow name="check">
      <NoticeCard
        look="topaz"
        title={title}
        fix={{ label, onPress: () => press(onCheck), off: reads, testID: 'station.checkAgain' }}
        testID="station.unsure"
      />
    </ButtonRow>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  start: { alignSelf: 'flex-start' },
  times: { gap: 6 },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  undoStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 6 },
  refused: {
    minHeight: 48,
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: BOARD.colorReplyMaybeFill,
  },
  refusedStacked: { paddingHorizontal: 8 },
});
