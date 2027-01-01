import type { GuestRequestRead, RoomAlertRead } from '@soirely/domain';
import { alertButton } from '@soirely/domain';
import { Fragment, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { readOut } from '../../components/ReadOut.tsx';
import { askCountLine } from '../../kit/runOutWords.ts';
import { Guarded, Part } from '../kitchenStation/HeldList.tsx';
import { TintPress } from '../kitchenStation/StationKit.tsx';
import { type StageGlyph, Words, useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { JEWELS } from '../overviewStages/overviewStagesTokens.ts';
import {
  Card,
  CardHead,
  Flags,
  Hair,
  INK2,
  StageDisc,
  VIOLET,
  useLanding,
} from '../serviceNext/NextKit.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { CountPill, RUBY, TOPAZ } from './LeadKit.tsx';
import type { Now } from './leadNow.ts';
import type { LeadActs } from './leadScreen.ts';
import { alertLines, storyWords } from './leadWords.ts';
import { nameOfTable } from './leadWorld.ts';

const LOOK: Readonly<Record<RoomAlertRead['kind'], { glyph: StageGlyph; colour: string }>> = {
  request: { glyph: 'message', colour: VIOLET },
  behind: { glyph: 'clock', colour: TOPAZ },
  runOut: { glyph: 'missed', colour: RUBY },
  allergy: { glyph: 'undo', colour: RUBY },
  leftBehind: { glyph: 'flag', colour: RUBY },
  nobody: { glyph: 'userX', colour: TOPAZ },
  heldUp: { glyph: 'hourglass', colour: TOPAZ },
  stationNobody: { glyph: 'userX', colour: TOPAZ },
  paused: { glyph: 'held', colour: JEWELS.slate[0] },
};

/** How a row has its button: beside its line on a phone, under it in an iPad's rail, at its end across an upright iPad. */
export type AlertForm = 'phone' | 'rail' | 'across';

const BESIDE: readonly RoomAlertRead['kind'][] = ['request', 'behind', 'runOut'];
const LEAST_WORDS = 120;

/** What needs the lead, newest first. While its rows change it takes no press. */
export function AlertsCard({
  alerts,
  requests,
  now,
  form,
  acts,
}: {
  alerts: readonly RoomAlertRead[];
  requests: readonly GuestRequestRead[];
  now: Now;
  form: AlertForm;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const phone = form === 'phone';
  const title = useLanding('alerts');
  const words = (alert: RoomAlertRead) =>
    alertLines(speech, alert, requests, now.at, now.offlineSince);

  return (
    <Guarded changes={alerts.map(({ id }) => id).join('|')}>
      <Card testID="lead.alerts">
        <Part name="alerts.head">
          <CardHead
            glyph="bell"
            colour={TOPAZ}
            title={t('service.room.alerts.title')}
            ref={title}
            end={
              alerts.length > 0 && (
                <View style={styles.end}>
                  {phone && alerts.length > 1 && (
                    <Words size={13} weight="medium" ink={INK2} accessible style={styles.shrink}>
                      {storyWords(speech).newestFirst}
                    </Words>
                  )}
                  <CountPill count={alerts.length} />
                </View>
              )
            }
          />
        </Part>
        {!phone && alerts.length > 0 && (
          <Words size={14} line={1.35} ink={INK2} accessible style={styles.note}>
            {t('service.room.alerts.newestFirst')}
          </Words>
        )}
        {alerts.length === 0 && (
          <Words size={15} line={1.4} ink={INK2} accessible style={styles.none}>
            {t('service.room.alerts.none')}
          </Words>
        )}
        {alerts.map((alert, index) => (
          <Fragment key={alert.id}>
            {index > 0 && <Hair inset={48} />}
            <Row {...{ alert, form, acts }} words={words(alert)} />
          </Fragment>
        ))}
      </Card>
    </Guarded>
  );
}

/** One that comes while the page is open is read out once, whether or not its card is on the page: a request's with both its lines, any other's title. */
export function useAlertsSaid({
  alerts,
  requests,
  now,
  on,
}: {
  alerts: readonly RoomAlertRead[];
  requests: readonly GuestRequestRead[];
  now: Now;
  /** Off, nothing is said, and what stands as it comes on is known already. */
  on: boolean;
}) {
  const speech = useSpeech();
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!on) {
      known.current = null;

      return;
    }
    const before = known.current;
    known.current = new Set([...(before ?? []), ...alerts.map(({ id }) => id)]);
    if (before == null) return;
    const come = alerts.filter(({ id }) => !before.has(id));
    if (come.length === 0) return;
    readOut(
      come
        .map((alert) => {
          const { title, line } = alertLines(speech, alert, requests, now.at, now.offlineSince);

          return alert.kind === 'request' ? `${title}. ${line}` : title;
        })
        .join('. '),
    );
  });
}

function Row({
  alert,
  words: { title, line },
  form,
  acts,
}: {
  alert: RoomAlertRead;
  words: { title: string; line: string };
  form: AlertForm;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const stacked = useStacked();
  const scale = useTextScale();
  const [wide, setWide] = useState(Infinity);
  const [button, setButton] = useState(0);
  const { glyph, colour } = LOOK[alert.kind];
  const beside =
    form === 'phone' &&
    !stacked &&
    BESIDE.includes(alert.kind) &&
    wide - button - 10 >= LEAST_WORDS * scale;
  const across = form === 'across' && !stacked;
  const asked = alert.kind === 'runOut' ? askCountLine(speech.i18n.t, alert.asking) : '';
  const press = (
    <View onLayout={({ nativeEvent }) => setButton(nativeEvent.layout.width)} style={styles.press}>
      <Go {...{ alert, acts }} />
    </View>
  );
  const detail = (
    <Words size={14} line={1.35} ink={INK2} figures accessible>
      {line}
    </Words>
  );
  const flags =
    alert.kind === 'allergy' || alert.kind === 'leftBehind' ? <Flags guest={alert.guest} /> : null;
  const count = asked !== '' && (
    <Words size={14} line={1.3} weight="semibold" figures accessible>
      {asked}
    </Words>
  );

  return (
    <View
      style={[
        styles.row,
        form === 'rail' ? styles.rowOfRail : form === 'across' && styles.rowAcross,
        across && styles.centred,
      ]}
      testID={`lead.alert.${alert.id}`}
    >
      <StageDisc glyph={glyph} colour={colour} size={36} words={across ? undefined : 16} />
      <View style={styles.words} onLayout={({ nativeEvent }) => setWide(nativeEvent.layout.width)}>
        <Wording size={16} line={1.3} weight="semibold" figures accessible>
          {title}
        </Wording>
        {beside ? (
          <View style={styles.beside}>
            <View style={styles.grow}>{detail}</View>
            {press}
          </View>
        ) : (
          detail
        )}
        {flags}
        {count}
        {!beside && !across && <View style={styles.under}>{press}</View>}
      </View>
      {across && press}
    </View>
  );
}

function Go({ alert, acts }: { alert: RoomAlertRead; acts: LeadActs }) {
  const speech = useSpeech();
  const { t } = speech;
  const button = alertButton(alert, true);
  const words = {
    goToTable: () => t('service.room.alerts.go'),
    choose: () => t('service.going.runOut.choose'),
    giveTo: () => t('service.room.alerts.giveTo'),
    team: () => t('service.room.alerts.team'),
  };
  if (button == null) return null;
  const says =
    button === 'goToTable' && 'table' in alert
      ? storyWords(speech).goTo(nameOfTable(alert.table))
      : words[button]();

  return (
    <TintPress
      label={words[button]()}
      says={says}
      lands={`alert.${alert.id}`}
      onPress={() => acts.alert(alert)}
      testID={`lead.alert.${alert.id}.go`}
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  end: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  note: { paddingBottom: 2 },
  none: { paddingTop: 2, paddingBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 6 },
  rowOfRail: { paddingVertical: 8 },
  rowAcross: { paddingVertical: 12 },
  centred: { alignItems: 'center' },
  words: { flex: 1, minWidth: 0, gap: 3 },
  beside: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  press: { flexShrink: 0, maxWidth: '100%' },
  under: { flexDirection: 'row', paddingTop: 4 },
});
