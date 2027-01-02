import { type ComponentProps, type ReactNode, type RefObject, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { choices } from '../../kit/passPrinting.ts';
import type { StationTray } from '../../kit/kitchenStation.ts';
import { tokens } from '../../theme/tokens.ts';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { useArrival } from '../layerHooks.ts';
import {
  AtFirstLine,
  Chevron,
  Mark,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, tileFill } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Beside, Card, Choice, Hair, INK2 } from '../serviceNext/NextKit.tsx';
import { hourOf, spoken } from '../serviceNext/nextWords.ts';
import { usePress } from '../serviceNext/PressZone.tsx';
import { Wording } from '../WholeLine.tsx';
import { type BodyHandle, LayerBody, Over } from '../writeToGuests/WriteLayer.tsx';
import { BarPill, LinkButton } from '../writeToGuests/WriteParts.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import type { StationActs } from './stationActs.ts';
import { stationsFor } from './stationEvening.ts';
import { Chip, PLUM, Switch, TintPress } from './StationKit.tsx';
import type { Now } from './stationNow.ts';
import type { PrintRefusal } from './stationStates.ts';

interface Props {
  now: Now;
  acts: StationActs;
}

/** What the Pass prints with, under its head. */
export function Tools({ now, acts, off }: Props & { off: boolean }) {
  const { t } = useSpeech();

  return (
    <View style={styles.tools}>
      <TintPress
        label={t('station.print.printTickets')}
        glyph="printer"
        off={off ? 0.45 : null}
        lands="tool.tickets"
        onPress={() => acts.open('tickets')}
        testID="station.print.tickets"
      />
      <TintPress
        label={t('station.print.printing')}
        glyph="settings"
        lands="tool.printing"
        onPress={() => acts.open('printing')}
        testID="station.print.printing"
      />
      {now.printing.auto && (
        <View accessible accessibilityLabel={t('station.print.autoOn').replaceAll(' · ', ', ')}>
          <Chip word={t('station.print.autoOn')} glyph="printer" jewel="emerald" tall={28} />
        </View>
      )}
    </View>
  );
}

type Frame = Pick<ComponentProps<typeof Over>, 'beside' | 'dialog' | 'docks' | 'most' | 'covered'>;

/** A sheet on a phone, a panel on an iPad: how it is closed, what is in it and what stays at its foot. */
export function PanelFrame({
  close,
  closeOff = false,
  end,
  foot = null,
  lined = false,
  onClose,
  form = {},
  body,
  children,
  testID,
}: {
  close: string;
  /** What was asked of it is on its way, and closing would not take it back. */
  closeOff?: boolean;
  end?: ReactNode;
  /** What stays under the part that scrolls. */
  foot?: ReactNode;
  /** On an iPad a line parts its bar from what scrolls. */
  lined?: boolean;
  onClose: () => void;
  form?: Frame;
  body?: RefObject<BodyHandle | null>;
  children: ReactNode;
  testID: string;
}) {
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const docked = layout === 'landscape' || (!phone && form.docks != null);
  const { bottom } = useSafeAreaInsets();
  const [more, setMore] = useState(false);
  const edge = phone ? bottom : 0;

  return (
    <Over
      form="panel"
      beside="clear"
      grabbed={phone}
      {...form}
      onClose={onClose}
      head={
        <View style={[styles.bar, lined && !phone && styles.barLined]}>
          <LinkButton
            label={close}
            size={17}
            weight="regular"
            off={closeOff}
            onPress={onClose}
            testID={`${testID}.close`}
          />
          {end}
        </View>
      }
      testID={testID}
    >
      <LayerBody
        {...(body == null ? {} : { handle: body })}
        foot={foot == null ? edge + 16 : 16}
        hugs={!docked}
        onMore={setMore}
        testID={`${testID}.body`}
      >
        <View style={[styles.inside, lined && !phone && styles.insideLined]}>{children}</View>
      </LayerBody>
      {foot == null ? (
        <MoreFade on="page" shown={more} />
      ) : (
        <View style={[styles.foot, { paddingBottom: Math.max(edge, 16) }]}>{foot}</View>
      )}
    </Over>
  );
}

export function StationSheet({
  title,
  line,
  children,
  ...frame
}: ComponentProps<typeof PanelFrame> & { title: string; line?: string }) {
  const heading = useArrival(false);

  return (
    <PanelFrame {...frame}>
      <View style={styles.titles}>
        <Wording ref={heading} size={22} line={1.2} weight="bold" accessible heading>
          {title}
        </Wording>
        {line != null && (
          <Words size={15} line={1.4} ink={INK2} accessible figures>
            {line}
          </Words>
        )}
      </View>
      {children}
    </PanelFrame>
  );
}

function PeopleLine({ people, station }: { people: readonly string[]; station: string }) {
  const { t } = useSpeech();

  return people.length > 0 ? (
    <Words size={14} line={1.35} ink={INK2}>
      {people.join(', ')}
    </Words>
  ) : (
    <Chip word={t('station.nobodyOn', { station })} glyph="userX" jewel="topaz" />
  );
}

function useStations({ you, assigned }: Now) {
  const { t } = useSpeech();

  return stationsFor(you, assigned).stations.map(({ id, name, people }) => ({
    id,
    name,
    people: people.map((one) => (one.you ? t('station.you', { name: one.name }) : one.name)),
    said: [
      name,
      ...(people.length === 0
        ? [t('station.nobodyOn', { station: name })]
        : people.map((one) =>
            one.you ? t('station.you', { name: one.name }).replaceAll(' · ', ', ') : one.name,
          )),
    ],
  }));
}

/** Every station in the walking order, and which of them this device has open. */
export function StationsSheet({ now, acts }: Props) {
  const { t } = useSpeech();
  const press = usePress();
  const stations = useStations(now);
  const stacked = useStacked();
  const { event } = stationsFor(now.you, now.assigned);

  return (
    <StationSheet
      title={t('station.listTitle')}
      line={t('station.listLine', { event })}
      close={t('station.close')}
      onClose={acts.close}
      testID="station.stations"
    >
      <Card style={styles.rows}>
        {stations.map(({ id, name, people, said }, index) => {
          const open = now.stations.includes(id);
          const mark = <Chip word={t('station.openNow')} glyph="tick" jewel="emerald" />;

          return (
            <View key={id}>
              {index > 0 && <Hair />}
              <Pressable
                onPress={() => press(() => (open ? acts.close() : acts.openStation(id)))}
                style={({ pressed }) => [styles.station, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={spoken([...said, open && t('station.openNow')])}
                testID={`station.open.${id}`}
              >
                <View style={[styles.grow, styles.stationWords]}>
                  <Words size={17} weight="semibold">
                    {name}
                  </Words>
                  <PeopleLine {...{ people }} station={name} />
                  {open && stacked && mark}
                </View>
                {open ? !stacked && mark : <Chevron small />}
              </Pressable>
            </View>
          );
        })}
      </Card>
      <Words size={13} line={1.45} ink={INK2} accessible style={styles.note}>
        {t('station.changesNobody')}
      </Words>
    </StationSheet>
  );
}

/** Somebody on no station by the roster, with none opened on this device, is asked which. */
export function PickStation({ now, onOpen }: { now: Now; onOpen: (id: string) => void }) {
  const { t } = useSpeech();
  const press = usePress();
  const side = useMarkSize(32);
  const mark = useMarkSize(17);

  return (
    <View style={styles.picks}>
      {useStations(now).map(({ id, name, people, said }) => (
        <Pressable
          key={id}
          onPress={() => press(() => onOpen(id))}
          style={({ pressed }) => [styles.pick, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={spoken(said)}
          testID={`station.pick.${id}`}
        >
          <Beside words={17} mark={side}>
            <View style={[styles.pickTile, { width: side, height: side }, tileFill(PLUM)]}>
              <Mark name="pin" size={mark} ink={tokens.colorInkOnDark} weight={2.2} />
            </View>
          </Beside>
          <View style={[styles.grow, styles.stationWords]}>
            <Words size={17} weight="semibold">
              {name}
            </Words>
            <PeopleLine {...{ people }} station={name} />
          </View>
          <Chevron small />
        </Pressable>
      ))}
      <Words size={13} line={1.45} ink={INK2} accessible style={styles.note}>
        {t('station.changesNobody')}
      </Words>
    </View>
  );
}

export function TicketsSheet({
  now,
  acts,
  here,
}: Props & {
  here: readonly StationTray[];
}) {
  const { t } = useSpeech();
  const press = usePress();
  const { noneLeft, unprinted, which, failed, chosen } = choices(here, now.record, now.which);

  return (
    <StationSheet
      title={t('station.print.printTickets')}
      close={t('station.print.cancel')}
      end={
        <BarPill
          label={t('station.print.printN', { count: chosen.length })}
          onPress={() => press(() => acts.print(chosen.map(({ id }) => id)))}
          testID="station.tickets.print"
        />
      }
      onClose={acts.close}
      testID="station.tickets"
    >
      <View>
        <Words
          size={15}
          weight="bold"
          accessible
          accessibilityRole="header"
          style={styles.subheadOver}
        >
          {t('station.print.which')}
        </Words>
        <Card style={styles.rows}>
          <View accessibilityRole="radiogroup">
            <Answer
              on={which === 'unprinted'}
              off={noneLeft}
              title={
                noneLeft
                  ? t('station.print.notPrintedNone')
                  : t('station.print.notPrintedYet', { count: unprinted.length })
              }
              line={
                noneLeft
                  ? t('station.print.noneLeft')
                  : failed > 0
                    ? t('station.print.includesFailed', { count: failed })
                    : null
              }
              onPress={() => acts.which('unprinted')}
              testID="station.tickets.unprinted"
            />
            <Hair />
            <Answer
              on={which === 'all'}
              title={t('station.print.all', { count: here.length })}
              line={t('station.print.allAgain')}
              onPress={() => acts.which('all')}
              testID="station.tickets.all"
            />
          </View>
        </Card>
      </View>
      {now.offlineSince != null && (
        <NoticeCard
          look="topaz"
          title={t('station.print.stale', { time: hourOf(now.offlineSince) })}
          testID="station.tickets.stale"
        />
      )}
      <Words size={15} line={1.4} ink={INK2} accessible style={styles.note}>
        {t('station.print.opens', { roll: now.printing.roll })}
      </Words>
    </StationSheet>
  );
}

function Answer({
  on,
  off = false,
  title,
  line,
  onPress,
  testID,
}: {
  on: boolean;
  off?: boolean;
  title: string;
  line: string | null;
  onPress: () => void;
  testID: string;
}) {
  const side = useMarkSize(22);
  const dot = useMarkSize(10);

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [styles.answer, pressed && styles.pressed]}
      accessibilityRole="radio"
      accessibilityLabel={spoken([title.replaceAll(' · ', ', '), line])}
      accessibilityState={{ checked: on, disabled: off }}
      testID={testID}
    >
      <AtFirstLine on words={17} mark={side}>
        <View
          style={[
            styles.ring,
            { width: side, height: side, borderRadius: side / 2 },
            on && styles.ringOn,
            off && styles.ringOff,
          ]}
        >
          {on && (
            <View
              style={{
                width: dot,
                height: dot,
                borderRadius: dot / 2,
                backgroundColor: tokens.colorAccent,
              }}
            />
          )}
        </View>
      </AtFirstLine>
      <View style={[styles.grow, styles.answerWords]}>
        <Words
          size={17}
          weight={on ? 'semibold' : 'regular'}
          ink={off ? INK2 : tokens.colorInk}
          figures
        >
          {title}
        </Words>
        {line != null && (
          <Words size={13} line={1.4} ink={INK2} figures>
            {line}
          </Words>
        )}
      </View>
    </Pressable>
  );
}

export function PrintingSheet({ now, acts, refusal }: Props & { refusal: PrintRefusal | null }) {
  const { t } = useSpeech();
  const press = usePress();
  const side = useMarkSize(28);
  const mark = useMarkSize(15);
  const { roll, auto, printer } = now.printing;
  const subhead = (words: string) => (
    <Words size={15} weight="bold" accessible accessibilityRole="header" style={styles.subhead}>
      {words}
    </Words>
  );

  return (
    <StationSheet
      title={t('station.print.printing')}
      line={t('station.print.thisDevice')}
      close={t('station.print.close')}
      onClose={acts.close}
      testID="station.printing"
    >
      {subhead(t('station.print.paperRoll'))}
      <View style={styles.rolls} accessibilityRole="radiogroup">
        {(['80', '58'] as const).map((one) => (
          <Choice
            key={one}
            label={t('station.print.roll', { roll: one })}
            says={t('station.print.roll', { roll: one })}
            chosen={one === roll}
            onPress={() => acts.roll(one)}
            testID={`station.roll.${one}`}
          />
        ))}
      </View>
      {subhead(t('station.print.autoTitle'))}
      {Platform.OS === 'android' ? (
        <NoticeCard
          look="sapphire"
          title={t('station.print.needsIos')}
          testID="station.printing.needsIos"
        />
      ) : (
        <>
          <Words size={15} line={1.4} ink={INK2} accessible style={styles.note}>
            {t('station.print.autoHint')}
          </Words>
          <Switch
            options={(['on', 'off'] as const).map((key) => ({
              key,
              word: t(`station.print.${key}`),
              says: `${t('station.print.autoTitle')}, ${t(`station.print.${key}`)}`,
              glyph: 'tick',
              ink: BOARD.colorDone,
            }))}
            chosen={auto ? 'on' : 'off'}
            onChoose={(key) => acts.printNew(key === 'on')}
            style={styles.onOff}
            testID="station.auto"
          />
          {refusal != null ? (
            <NoticeCard
              look="topaz"
              title={t(`station.print.${refusal}`)}
              {...(refusal === 'networkRefused'
                ? {
                    fix: {
                      label: t('station.print.openSettings'),
                      onPress: () => press(() => acts.elsewhere(t('station.print.openSettings'))),
                      testID: 'station.printing.settings',
                    },
                  }
                : {})}
              testID="station.printing.refused"
            />
          ) : (
            !auto && (
              <Words size={14} line={1.4} ink={INK2} accessible style={styles.note}>
                {t('station.print.asksForPrinter')}
              </Words>
            )
          )}
          {auto && printer != null && (
            <Card style={styles.printer}>
              <Beside words={13} mark={side}>
                <View style={[styles.pickTile, { width: side, height: side }, tileFill(PLUM)]}>
                  <Mark name="printer" size={mark} ink={tokens.colorInkOnDark} weight={2.2} />
                </View>
              </Beside>
              <View
                style={[styles.printerName, styles.answerWords]}
                accessible
                accessibilityLabel={spoken([t('station.print.printer'), printer.name])}
              >
                <Words size={13} weight="semibold" ink={INK2}>
                  {t('station.print.printer')}
                </Words>
                <Words size={17} weight="semibold">
                  {printer.name}
                </Words>
              </View>
              <TintPress
                label={t('station.print.changePrinter')}
                glyph="refresh"
                tall={40}
                onPress={() => acts.elsewhere(t('station.print.changePrinter'))}
                testID="station.printing.change"
              />
            </Card>
          )}
        </>
      )}
    </StationSheet>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  bar: {
    minHeight: 56,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 12,
    paddingHorizontal: 20,
  },
  barLined: { borderBottomWidth: 1, borderBottomColor: BOARD.colorHairline },
  foot: {
    paddingTop: 10,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: BOARD.colorHairline,
  },
  inside: { gap: 10, paddingTop: 4, paddingHorizontal: 20 },
  insideLined: { paddingTop: 16 },
  titles: { gap: 4, paddingHorizontal: 4, paddingBottom: 4 },
  rows: { paddingTop: 2, paddingBottom: 2, borderRadius: 18 },
  station: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  stationWords: { gap: 3 },
  note: { paddingHorizontal: 4 },
  picks: { gap: 8 },
  pick: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  pickTile: { flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  subheadOver: { paddingTop: 6, paddingHorizontal: 4, paddingBottom: 6 },
  subhead: { paddingTop: 6, paddingHorizontal: 4 },
  answer: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 10,
  },
  answerWords: { gap: 2 },
  ring: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    borderWidth: 2,
    borderColor: tokens.colorControlBorder,
  },
  ringOn: { borderColor: tokens.colorAccent },
  ringOff: { borderStyle: 'dashed', borderColor: BOARD.colorLine },
  rolls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  onOff: { width: 200, maxWidth: '100%' },
  printerName: { flexGrow: 1, flexShrink: 1, flexBasis: 104, minWidth: 0 },
  printer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingBottom: 14,
    borderRadius: 18,
  },
});
