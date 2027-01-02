import type { RunOutGuest, RunOutPanelRead } from '@soirely/domain';
import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  type ChangedGuest,
  askCountLine,
  bulkRows,
  guestOptions,
  nowLine,
  whereLine,
} from '../../kit/runOutWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { PanelFrame, StationSheet } from '../kitchenStation/StationSheets.tsx';
import { TintPress } from '../kitchenStation/StationKit.tsx';
import { useArrival } from '../layerHooks.ts';
import { AtFirstLine, Chevron, Mark, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import {
  Card,
  CardHead,
  Flags,
  Hair,
  Heard,
  INK2,
  Strip,
  Tag,
  VIOLET,
  useLanding,
} from '../serviceNext/NextKit.tsx';
import { FreshLine } from '../serviceNext/NextHead.tsx';
import { flagsOf, hourOf, spoken } from '../serviceNext/nextWords.ts';
import { PressZone, usePress } from '../serviceNext/PressZone.tsx';
import { Wording } from '../WholeLine.tsx';
import type { Speech } from '../writeToGuests/writeWords.ts';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { Options } from './FireSheet.tsx';
import { OptionRow, SAID_RED, TOPAZ } from './LeadKit.tsx';
import { type Bulk, type Now, isOnline } from './leadNow.ts';
import type { LeadActs } from './leadScreen.ts';
import { dishWord } from './leadWords.ts';
import { isFlagged } from './leadWorld.ts';

const PANEL = 520;

interface RunOutProps {
  panel: RunOutPanelRead;
  now: Now;
  /** Goes up with each change of what can be pressed here. */
  changes: number;
  acts: LeadActs;
}

const nameOf = ({ t }: Speech, { name, seat }: RunOutGuest) =>
  name === '' ? t('service.floor.seat', { seat }) : name;

/** What guests get instead of a dish that has run out, beside the page or over it on an iPad. */
export function RunOutPanel({ covered, ...props }: RunOutProps & { covered: boolean }) {
  const { t } = useSpeech();

  return (
    <PanelFrame
      close={t('service.going.runOut.close')}
      lined
      onClose={props.acts.close}
      form={{ beside: 'dimmed', docks: PANEL, covered }}
      testID="lead.runOut"
    >
      <RunOutPage {...props} title={24} line={17} />
    </PanelFrame>
  );
}

export function RunOutPage({
  panel,
  now,
  changes,
  acts,
  title = 28,
  line = 15,
}: RunOutProps & { title?: number; line?: number }) {
  const speech = useSpeech();
  const { t, i18n } = speech;
  const heading = useArrival(false);
  const item = dishWord(speech, panel.item.name);
  const flagged = panel.waiting.filter(({ flags }) => isFlagged(flags));
  const others = panel.waiting.filter(({ flags }) => !isFlagged(flags));
  const counted = askCountLine(i18n.t, panel.asking);
  const guests = (of: readonly Waiting[], after = false) =>
    of.map((guest, index) => (
      <Fragment key={guest.guestId}>
        {(after || index > 0) && <Hair />}
        <Guest {...{ guest, now, acts }} />
      </Fragment>
    ));

  return (
    <PressZone stands={changes} strict isNew style={styles.page}>
      <View style={styles.head}>
        <View style={styles.title}>
          <Wording
            ref={heading}
            size={title}
            line={1.1}
            weight="bold"
            tracking={-0.02}
            accessible
            heading
          >
            {t('service.going.runOut.title', { item })}
          </Wording>
        </View>
        {panel.item.station != null && (
          <Words size={line} line={1.3} ink={INK2} figures accessible>
            {t('service.going.runOut.marked', {
              name: panel.runOut.by?.name ?? '',
              station: panel.item.station.name,
              time: hourOf(panel.runOut.at),
            })}
          </Words>
        )}
        <View style={styles.fresh}>
          <FreshLine
            now={{ at: now.at, offlineSince: now.offlineSince, kept: [] }}
            testID="lead.runOut"
          />
        </View>
      </View>
      {now.failed === 'choice' && (
        <Strip
          look="ruby"
          glyph="failed"
          words={t('service.going.failed')}
          testID="lead.runOut.failed"
        />
      )}
      {panel.waiting.length === 0 ? (
        <Card style={styles.nobody} testID="lead.runOut.nobody">
          <Words size={15} line={1.35} ink={INK2} accessible>
            {t('service.going.runOut.nobodyWaiting')}
          </Words>
        </Card>
      ) : (
        <Card testID="lead.runOut.waiting">
          <CardHead
            glyph="hourglass"
            colour={TOPAZ}
            title={t('service.going.runOut.waitingTitle', { count: panel.waiting.length })}
          />
          {counted !== '' && (
            <Words size={14} line={1.3} weight="semibold" figures accessible style={styles.counted}>
              {counted}
            </Words>
          )}
          {guests(flagged, counted !== '')}
        </Card>
      )}
      <Everyone {...{ panel, now, acts }} />
      {others.length > 0 && <Card style={styles.rows}>{guests(others)}</Card>}
      {panel.changed.length > 0 && (
        <Card testID="lead.runOut.changed">
          <Words
            size={17}
            line={1.3}
            weight="bold"
            accessible
            accessibilityRole="header"
            style={styles.changed}
          >
            {t('service.going.runOut.changed')}
          </Words>
          {panel.changed.map((guest, index) => (
            <Fragment key={guest.guestId}>
              {index > 0 && <Hair />}
              <Guest {...{ guest, now, acts }} instead={nowLine(i18n.t, panel, guest)} />
            </Fragment>
          ))}
        </Card>
      )}
      <TintPress
        label={t('service.going.runOut.available')}
        says={t('service.going.runOut.availableLabel', { item })}
        tall={48}
        wide
        off={isOnline(now) ? null : 0.45}
        lands="available"
        onPress={acts.available}
        testID="lead.available"
      />
    </PressZone>
  );
}

type Waiting = RunOutPanelRead['waiting'][number];

function Guest({
  guest,
  now,
  instead = null,
  acts,
}: {
  guest: Waiting | ChangedGuest;
  now: Now;
  /** What they have instead, once it is chosen. */
  instead?: string | null;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const { t, i18n } = speech;
  const arrow = useMarkSize(16);
  const name = nameOf(speech, guest);
  const where = whereLine(i18n.t, guest);
  const waits = 'askedAt' in guest;
  const asking = waits && guest.askedAt != null;
  const off = isOnline(now) ? null : 0.45;
  const chooses = waits || guest.canChoose;

  return (
    <View style={styles.guest} testID={`lead.guest.${guest.guestId}`}>
      <Heard
        said={spoken([
          name,
          where,
          ...flagsOf(speech, guest),
          asking && t('service.going.runOut.asking'),
          instead,
        ])}
        style={styles.who}
      >
        <Words size={16} line={1.35} weight="semibold">
          {name}
        </Words>
        <Words size={14} line={1.35} ink={INK2} figures>
          {where}
        </Words>
        <Flags guest={guest} />
        {asking && (
          <View style={styles.tag}>
            <Tag word={t('service.going.runOut.asking')} glyph="message" look="topaz" />
          </View>
        )}
        {instead != null && (
          <View style={styles.now}>
            <Mark name="arrow" size={arrow} ink={tokens.colorAccent} weight={2.4} />
            <Words size={15} line={1.3} weight="semibold" style={styles.shrink}>
              {instead}
            </Words>
          </View>
        )}
      </Heard>
      {chooses && (
        <View style={styles.presses}>
          <TintPress
            label={t('service.going.runOut.chooseFor', { name })}
            off={off}
            lands={`choose.${guest.guestId}`}
            onPress={() => acts.openGuest(guest.guestId)}
            testID={`lead.choose.${guest.guestId}`}
          />
          {waits && !asking && (
            <TintPress
              label={t('service.going.runOut.askOne', { name })}
              off={off}
              lands={`ask.${guest.guestId}`}
              onPress={() => acts.askOne(guest.guestId)}
              testID={`lead.ask.${guest.guestId}`}
            />
          )}
        </View>
      )}
    </View>
  );
}

const keyOf = ({ ask, with: dish }: Bulk) => (ask ? 'ask' : (dish ?? 'without'));

function Everyone({ panel, now, acts }: Omit<RunOutProps, 'changes'>) {
  const { t, i18n } = useSpeech();
  const press = usePress();
  const arrow = useMarkSize(18);

  return (
    <Card testID="lead.everyone">
      <CardHead glyph="users" colour={VIOLET} title={t('service.going.runOut.everyone')} />
      {bulkRows(i18n.t, panel).map((row, index) => (
        <Fragment key={keyOf(row)}>
          {index > 0 && <Hair />}
          {row.stands ? (
            <View style={styles.standing} accessible testID="lead.standing">
              <AtFirstLine on words={17} line={1.3} mark={arrow}>
                <Mark name="arrow" size={arrow} ink={tokens.colorAccent} weight={2.4} />
              </AtFirstLine>
              <View style={styles.standingWords}>
                <Words size={17} line={1.3} weight="semibold">
                  {row.label}
                </Words>
                <Words size={13} line={1.4} weight="semibold" ink={INK2}>
                  {t('service.going.runOut.stands')}
                </Words>
              </View>
            </View>
          ) : (
            <BulkPress
              label={row.label}
              lands={`all.${keyOf(row)}`}
              off={!isOnline(now)}
              onPress={() => press(() => acts.askAll({ with: row.with, ask: row.ask }))}
            />
          )}
        </Fragment>
      ))}
    </Card>
  );
}

function BulkPress({
  label,
  lands,
  off,
  onPress,
}: {
  label: string;
  lands: string;
  off: boolean;
  onPress: () => void;
}) {
  const ref = useLanding(lands);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [styles.bulk, (pressed || off) && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      testID={`lead.${lands}`}
    >
      <Words size={17} line={1.3} style={styles.grow}>
        {label}
      </Words>
      <Chevron />
    </Pressable>
  );
}

/** One guest's choice: a press on a row sends it, and what their record rules out is said and not offered. */
export function ChooseSheet({
  panel,
  guest: id,
  now,
  asked,
  acts,
}: {
  panel: RunOutPanelRead;
  guest: string;
  now: Now;
  asked: number;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const { t, i18n } = speech;
  const guest = [...panel.waiting, ...panel.changed].find(({ guestId }) => guestId === id);
  if (guest == null) return null;

  return (
    <StationSheet
      title={t('service.going.runOut.chooseFor', { name: nameOf(speech, guest) })}
      line={whereLine(i18n.t, guest)}
      close={t('service.going.runOut.cancel')}
      lined
      onClose={acts.close}
      form={{ beside: 'dimmed', docks: PANEL }}
      testID="lead.choose"
    >
      <View style={styles.flags}>
        <Flags guest={guest} />
      </View>
      <PressZone stands={asked} strict isNew>
        <Options>
          {guestOptions(i18n.t, panel, guest).map(({ with: dish, label, refused }) =>
            refused == null ? (
              <OptionRow
                key={dish}
                name={label}
                on={false}
                off={!isOnline(now)}
                onPress={() => acts.choose(dish)}
                testID={`lead.choose.${dish ?? 'without'}`}
              />
            ) : (
              <RuledOut
                key={dish}
                name={label}
                why={refused.note === '' ? refused.line : refused.note}
              />
            ),
          )}
        </Options>
      </PressZone>
    </StationSheet>
  );
}

function RuledOut({ name, why }: { name: string; why: string }) {
  const mark = useMarkSize(22);

  return (
    <View style={styles.ruledOut} accessible>
      <AtFirstLine on words={17} line={1.3} mark={mark}>
        <Mark name="missed" size={mark} ink={SAID_RED} weight={2.2} />
      </AtFirstLine>
      <View style={styles.standingWords}>
        <Words size={17} line={1.3} ink={INK2}>
          {name}
        </Words>
        <Words size={13} line={1.4} weight="semibold" ink={SAID_RED}>
          {why}
        </Words>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  page: { gap: 16 },
  head: { gap: 4 },
  title: { minHeight: 44, justifyContent: 'center' },
  fresh: { paddingTop: 4 },
  nobody: { paddingBottom: 14 },
  counted: { paddingTop: 2, paddingBottom: 4 },
  rows: { paddingTop: 2, paddingBottom: 2 },
  changed: { paddingBottom: 4 },
  guest: { gap: 8, paddingVertical: 12 },
  who: { gap: 4 },
  tag: { flexDirection: 'row', paddingTop: 2 },
  now: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  presses: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bulk: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  standing: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 10,
  },
  standingWords: { flex: 1, minWidth: 0, gap: 2 },
  flags: { paddingHorizontal: 4 },
  ruledOut: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 10,
  },
});
