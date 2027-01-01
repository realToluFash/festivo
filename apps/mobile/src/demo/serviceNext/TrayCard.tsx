import {
  type NextPlate,
  type NextTray,
  SENT_BACK_REASONS,
  hasFlags,
  servedByAll,
} from '@soirely/domain';
import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { Mark, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { JEWELS, tileFill } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import {
  Beside,
  Card,
  CardHead,
  FactTile,
  FactTiles,
  Flags,
  GreenTick,
  Hair,
  NameSeat,
  Press,
  StageWord,
  Strip,
  TextPress,
  WaitsToSend,
  useLanding,
} from './NextKit.tsx';
import { GrowsUp } from './NextList.tsx';
import { PlateNotes, TrayStops, afterOn, noted } from './TrayFilling.tsx';
import type { NextActs } from './nextActs.ts';
import { type Now, legOf, settledAt } from './nextNow.ts';
import {
  dishOf,
  flagsOf,
  hourOf,
  listed,
  refusedWords,
  seatOf,
  spoken,
  storyWords,
  whoOf,
} from './nextWords.ts';
import { usePress } from './PressZone.tsx';

const TICK_BOX = 28;
const ROW_INSET = TICK_BOX + 12;

export function pausedWords(speech: ReturnType<typeof useSpeech>, tray: NextTray): string | null {
  const paused = tray.tray.paused;
  if (paused == null) return null;
  const time = hourOf(paused.at);

  return paused.by == null
    ? storyWords(speech).pausedAt(time)
    : speech.t('service.next.pausedSince', { time, name: paused.by.name });
}

/** Where the tray is, in the place its last button had. */
function AtLine({
  table,
  paused,
  refs,
}: {
  table: string;
  paused: string | null;
  refs: Ref<ViewInstance> | undefined;
}) {
  const { t } = useSpeech();
  const mark = useMarkSize(12);
  const words = t('service.next.at', { table });

  return (
    <View style={styles.row}>
      <View
        ref={refs}
        style={styles.line}
        accessible
        accessibilityLabel={spoken([words, paused])}
        testID="next.at"
      >
        <Wording size={17} weight="bold" style={styles.shrink}>
          {words}
        </Wording>
        {paused != null && (
          <View style={[styles.pausedPill, tileFill(JEWELS.topaz[0])]}>
            <Beside words={12} mark={mark}>
              <Mark name="pause" size={mark} ink={tokens.colorInkOnDark} weight={2.4} />
            </Beside>
            <Words size={12} weight="bold" ink={tokens.colorInkOnDark} style={styles.shrink}>
              {paused}
            </Words>
          </View>
        )}
      </View>
    </View>
  );
}

function PlateFacts({ tray, plate }: { tray: NextTray; plate: NextPlate }) {
  const speech = useSpeech();
  const { t } = speech;
  const served = plate.plate.stage === 'served';

  return (
    <View style={styles.plateFacts}>
      <NameSeat guest={plate.guest} />
      <Flags guest={plate.guest} />
      <View style={styles.tiles}>
        <FactTiles>
          <FactTile glyph="menu" label={t('menuPicks.dish')}>
            <Words size={15} weight="semibold">
              {dishOf(speech, plate, afterOn(tray, plate))}
            </Words>
          </FactTile>
          <FactTile glyph="clock" label={storyWords(speech).stage}>
            <StageWord
              served={served}
              word={t(served ? 'service.stage.served' : 'service.stage.onItsWay')}
            />
          </FactTile>
        </FactTiles>
      </View>
    </View>
  );
}

function SendBack({
  now,
  plate,
  inset,
  lead,
  acts,
}: {
  now: Now;
  plate: NextPlate;
  inset: number;
  lead: string | null;
  acts: NextActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const id = plate.plate.id;
  const who = whoOf(speech, plate.guest);
  const landing = useLanding(`sending.${id}`);
  if (now.sendingBack !== id)
    return (
      <View style={{ paddingLeft: inset, paddingBottom: 4 }}>
        <TextPress
          glyph="undo"
          label={t('service.floor.sendBack')}
          says={t('service.next.sendBackWho', { who })}
          lands={`sendBack.${id}`}
          onPress={() => acts.openSendBack(id)}
          testID={`next.sendBack.${id}`}
        />
      </View>
    );
  const items = listed(
    speech,
    plate.plate.items.map((item) => item.name ?? t('service.floor.chefsChoiceInSentence')),
  );

  return (
    <View style={[styles.sending, { paddingLeft: inset }]} testID={`next.sendingBack.${id}`}>
      <Wording ref={landing} size={15} weight="semibold" accessible heading>
        {t('service.floor.sendBackTitle', { items })}
      </Wording>
      <View style={styles.reasons}>
        {SENT_BACK_REASONS.map((reason) => (
          <Reason
            key={reason}
            label={t(`service.sentBack.${reason}`)}
            says={spoken([t('service.next.sendBackWho', { who }), t(`service.sentBack.${reason}`)])}
            onPress={() => acts.sendBack(id, reason)}
            testID={`next.sendBack.${id}.${reason}`}
          />
        ))}
      </View>
      <Words size={14} line={1.35} ink={tokens.colorInkSecondary} accessible>
        {lead == null ? t('service.floor.alertsTheLead') : t('service.floor.alertsLead', { lead })}
      </Words>
      <TextPress
        label={t('service.floor.cancel')}
        onPress={() => acts.openSendBack(null)}
        testID={`next.sendBack.${id}.cancel`}
      />
    </View>
  );
}

function Reason({
  label,
  says,
  onPress,
  testID,
}: {
  label: string;
  says: string;
  onPress: () => void;
  testID: string;
}) {
  const press = usePress();

  return (
    <Pressable
      onPress={() => press(onPress)}
      style={({ pressed }) => [styles.reason, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={says}
      testID={testID}
    >
      <Words size={15} line={1.2} weight="semibold" style={styles.shrink}>
        {label}
      </Words>
    </Pressable>
  );
}

function PlateRow({
  now,
  tray,
  plate,
  down,
  lead,
  acts,
}: {
  now: Now;
  tray: NextTray;
  plate: NextPlate;
  down: boolean;
  lead: string | null;
  acts: NextActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const press = usePress();
  const box = useMarkSize(TICK_BOX);
  const mark = useMarkSize(18);
  const id = plate.plate.id;
  const landing = useLanding(`plate.${id}`);
  const served = plate.plate.stage === 'served';
  const paused = tray.tray.paused != null;
  const kept = now.steps.some(
    (step) =>
      now.kept.includes(step.id) &&
      'tap' in step &&
      step.tap.kind === 'tick' &&
      step.tap.plate === id,
  );
  const refused = now.refused?.kind === 'tick' && now.refused.plate === id ? now.refused : null;
  const said = spoken([
    whoOf(speech, plate.guest),
    ...flagsOf(speech, plate.guest),
    dishOf(speech, plate, afterOn(tray, plate)),
    t(served ? 'service.stage.served' : 'service.stage.onItsWay'),
  ]);
  const facts = <PlateFacts tray={tray} plate={plate} />;

  return (
    <View style={styles.plateRow} testID={`next.onTray.${id}`}>
      {down ? (
        <Pressable
          ref={landing}
          onPress={() => press(() => acts.tick(id))}
          disabled={served || paused}
          style={({ pressed }) => [styles.tickRow, pressed && styles.pressed]}
          accessibilityRole="checkbox"
          accessibilityLabel={said}
          accessibilityState={{ checked: served, disabled: served || paused }}
          testID={`next.tick.${id}`}
        >
          <Beside words={16} mark={box}>
            <View
              style={[
                styles.box,
                { width: box, height: box },
                served && styles.boxOn,
                paused && styles.off,
              ]}
            >
              {served && <Mark name="tick" size={mark} ink={tokens.colorInkOnDark} weight={3.2} />}
            </View>
          </Beside>
          {facts}
        </Pressable>
      ) : (
        <View style={styles.onWay} accessible accessibilityLabel={said}>
          {facts}
        </View>
      )}
      {kept && (
        <View style={{ paddingLeft: ROW_INSET, paddingBottom: 6 }}>
          <WaitsToSend />
        </View>
      )}
      {refused != null && (
        <View style={styles.refused}>
          <Strip
            look="ruby"
            glyph="wifiOff"
            words={refusedWords(speech, now.before, refused)}
            testID={`next.tickRefused.${id}`}
          />
        </View>
      )}
      {!served && <SendBack {...{ now, plate, lead, acts }} inset={down ? box + 12 : 0} />}
    </View>
  );
}

/** What All served would leave to do by name, over the button itself: two lines, whom it marks under what it does. */
function ServedFoot({ tray, paused, acts }: { tray: NextTray; paused: boolean; acts: NextActs }) {
  const speech = useSpeech();
  const { t } = speech;
  const press = usePress();
  const landing = useLanding('foot');
  const mark = useMarkSize(12);
  const served = tray.plates.filter((one) => one.plate.stage === 'served').length;
  const byName = tray.plates.filter(
    (one) => one.plate.stage === 'onItsWay' && hasFlags(one.guest),
  ).length;
  const all = servedByAll(tray.plates);
  const notes = noted(tray, tray.plates).filter(
    (one) => one.plate.stage !== 'served' || afterOn(tray, one).size > 0,
  );
  const counts = [
    served > 0 && t('service.next.served', { count: served }),
    byName > 0 && t('service.next.toTick', { count: byName }),
  ].filter((words): words is string => words !== false);
  const [only] = all;
  const whom =
    all.length === 1 && only != null
      ? whoOf(speech, only.guest)
      : all.map((one) => seatOf(speech, one.guest)).join(' · ');
  const whomSaid =
    all.length === 1
      ? whom
      : listed(
          speech,
          all.map((one) => seatOf(speech, one.guest)),
        );
  const label = paused ? t('service.next.carryOn') : t('service.next.allServed');

  return (
    <View style={styles.foot}>
      <View style={styles.counts}>
        {paused ? (
          <View style={[styles.pausedTable, tileFill(JEWELS.topaz[0])]}>
            <Beside words={12} mark={mark}>
              <Mark name="pause" size={mark} ink={tokens.colorInkOnDark} weight={2.4} />
            </Beside>
            <Words size={12} weight="bold" ink={tokens.colorInkOnDark} style={styles.shrink}>
              {`${tray.table.name ?? ''} · ${t('service.floor.paused')}`}
            </Words>
          </View>
        ) : (
          <Wording size={16} line={1.35} weight="bold" style={styles.shrink}>
            {tray.table.name ?? ''}
          </Wording>
        )}
        {counts.length > 0 && (
          <Words size={16} line={1.35} weight="semibold" figures accessible style={styles.shrink}>
            {counts.join(' · ')}
          </Words>
        )}
      </View>
      {notes.length > 0 && (
        <View style={styles.owing}>
          <PlateNotes tray={tray} plates={notes} />
        </View>
      )}
      {(all.length > 0 || paused) && (
        <View style={styles.row}>
          <Pressable
            ref={landing}
            onPress={() => press(paused ? acts.carryOn : acts.allServed)}
            style={({ pressed }) => [
              styles.big,
              all.length === 0 && styles.bigAlone,
              jewelled('violet', 18),
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={paused ? label : spoken([label, whomSaid])}
            testID={paused ? 'next.carryOn' : 'next.allServed'}
          >
            <Words
              size={16}
              line={1.2}
              weight="semibold"
              ink={tokens.colorInkOnDark}
              style={[styles.centred, paused && all.length > 0 && styles.overWhom]}
            >
              {label}
            </Words>
            {all.length > 0 && (
              <Words
                size={13}
                weight="semibold"
                ink={tokens.colorInkOnDark}
                style={[styles.centred, paused ? styles.unseen : styles.whom]}
              >
                {whom}
              </Words>
            )}
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** The tray in hand, from its first stop to its last plate: the card's controls change in the place they were pressed in. */
export function TrayCard({
  now,
  tray,
  lead,
  acts,
}: {
  now: Now;
  tray: NextTray;
  lead: string | null;
  acts: NextActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const leg = legOf(now, tray);
  const paused = tray.tray.paused != null;
  const pausedLine = pausedWords(speech, tray);
  const table = tray.table.name ?? '';
  const checkedRef = useLanding('checked');
  const atRef = useLanding('at');
  const trayRef = useLanding('tray');
  const given = tray.tray.given?.by ?? null;
  const left = tray.stops
    .filter((stop) => settledAt(stop) === false)
    .flatMap((stop) => stop.rows.flatMap((row) => row.items))
    .filter((item) => !item.toFollow && item.mark !== 'on' && item.mark !== 'bringAfter').length;

  return (
    <Card testID="next.tray">
      <CardHead glyph="inbox" title={t('service.next.trayInHand')} />
      <View style={styles.body}>
        <GrowsUp as={paused ? 'paused' : 'going'} of={leg} style={styles.body}>
          <Wording ref={trayRef} size={22} line={1.2} weight="bold" accessible heading>
            {t('service.next.trayTitle', { table, count: tray.plates.length })}
          </Wording>
          {given != null && (
            <Words size={15} weight="semibold" accessible>
              {t('service.next.givenLine', { table, lead: given.name })}
            </Words>
          )}
          {pausedLine != null && leg !== 'down' && (
            <Strip look="topaz" glyph="pause" words={pausedLine} />
          )}
          {leg === 'down' && <AtLine table={table} paused={pausedLine} refs={atRef} />}
        </GrowsUp>
        {(leg === 'filling' || leg === 'checked') && <TrayStops {...{ now, tray, acts, paused }} />}
        {leg === 'filling' && (
          <>
            {now.failed && left > 0 && (
              <NoticeCard
                look="ruby"
                title={t('service.next.leftLine', { count: left })}
                testID="next.left"
              />
            )}
            {!paused && tray.plates.length > 0 && (
              <View style={styles.button}>
                <Press
                  label={t('service.next.check')}
                  kind="primary"
                  wide
                  lands="check"
                  onPress={acts.check}
                  testID="next.check"
                />
              </View>
            )}
          </>
        )}
        {leg === 'checked' && (
          <>
            <View style={styles.row}>
              <View
                ref={checkedRef}
                style={styles.line}
                accessible
                accessibilityLabel={t('service.stage.checked')}
                testID="next.checked"
              >
                <GreenTick />
                <Words size={16} weight="semibold">
                  {t('service.stage.checked')}
                </Words>
              </View>
            </View>
            {!paused && (
              <View style={styles.button}>
                <Press
                  label={t('service.next.take')}
                  kind="primary"
                  wide
                  lands="take"
                  onPress={acts.take}
                  testID="next.take"
                />
              </View>
            )}
          </>
        )}
        {(leg === 'onItsWay' || (leg !== 'down' && paused)) && (
          <View style={styles.button}>
            <Press
              label={paused ? t('service.next.carryOn') : storyWords(speech).setDown}
              kind="primary"
              wide
              lands="leg"
              onPress={paused ? acts.carryOn : acts.setDown}
              testID={paused ? 'next.carryOn' : 'next.setDown'}
            />
          </View>
        )}
        {leg === 'filling' && !paused && tray.plates.length > 0 && (
          <View style={styles.second}>
            <Press
              label={t('service.next.pause')}
              glyph="pause"
              wide
              tall
              lands="pause"
              onPress={acts.pause}
              testID="next.pause"
            />
          </View>
        )}
        {(leg === 'onItsWay' || leg === 'down') &&
          tray.plates.map((plate, index) => (
            <View key={plate.plate.id} style={styles.plate}>
              {index > 0 && <Hair />}
              <PlateRow {...{ now, tray, plate, lead, acts }} down={leg === 'down'} />
            </View>
          ))}
        {leg === 'down' && <ServedFoot {...{ tray, paused, acts }} />}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  centred: { textAlign: 'center' },
  body: { gap: 8 },
  row: { flexDirection: 'row', paddingTop: 4, paddingBottom: 10 },
  button: { paddingTop: 4, paddingBottom: 10 },
  second: { marginTop: -6, paddingBottom: 10 },
  line: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: tokens.colorNeutralFill,
  },
  pausedPill: {
    maxWidth: '100%',
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 11,
  },
  plate: { gap: 8 },
  plateRow: { gap: 8 },
  tickRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingTop: 10,
    paddingBottom: 6,
  },
  onWay: { paddingTop: 10, paddingBottom: 6 },
  box: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderRadius: 8,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  boxOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccent },
  plateFacts: { flex: 1, minWidth: 0, gap: 4 },
  tiles: { paddingTop: 2 },
  refused: { paddingBottom: 8 },
  sending: { gap: 8, paddingTop: 4, paddingBottom: 6 },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  reason: {
    minHeight: 48,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderRadius: 24,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  foot: { gap: 8 },
  counts: {
    minHeight: 22,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 10,
    rowGap: 4,
  },
  pausedTable: {
    maxWidth: '100%',
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 11,
  },
  owing: {
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: tokens.colorInset,
  },
  big: {
    flex: 1,
    minWidth: 0,
    minHeight: 68,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 34,
  },
  bigAlone: { minHeight: 48, borderRadius: 24 },
  whom: { opacity: 0.92 },
  /** Keeps All served's height to the pixel, so that the one button stands exactly where the other did. */
  unseen: { opacity: 0 },
  overWhom: { position: 'absolute', alignSelf: 'center' },
  off: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
});
