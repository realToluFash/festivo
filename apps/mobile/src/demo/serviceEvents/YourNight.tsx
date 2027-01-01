import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { moveFocusBack } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { TintPress } from '../kitchenStation/StationKit.tsx';
import { Words } from '../overviewStages/StageMarks.tsx';
import { StageToast } from '../overviewStages/StageToast.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { IFEOMA } from '../serviceNext/nextEvening.ts';
import { TopLine } from '../serviceNext/NextHead.tsx';
import {
  Card,
  CardHead,
  GreenTick,
  INK2,
  KITCHEN_BLUE,
  TextPress,
} from '../serviceNext/NextKit.tsx';
import { hourOf } from '../serviceNext/nextWords.ts';
import { StepPress } from '../serviceNext/StepPress.tsx';
import { Wording } from '../WholeLine.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import type { Night } from './events.ts';

/** One event's night for one person: whose it is, what they are on, the clock, and the way in to work. */
export function YourNight({
  night,
  onOpen,
  onBack,
  control,
}: {
  night: Night;
  onOpen: () => void;
  onBack: () => void;
  control: ReactNode;
}) {
  const { t } = useSpeech();
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const insets = useSafeAreaInsets();
  const title = useRef<TextHandle>(null);
  const [told, setTold] = useState<string | null>(null);
  const untold = useCallback(() => setTold(null), []);
  const elsewhere = (what: string) => setTold(`${what} is not part of this demo.`);
  const ends = hourOf(night.ends);
  useEffect(() => void moveFocusBack(title.current), []);

  const way =
    night.station == null
      ? t('service.floor.wayIn.open')
      : t('station.wayIn.open', { station: night.station });
  const first = (
    <>
      <View style={styles.lines}>
        <Words size={17} weight="semibold" ink={INK2} accessible>
          {t('myNight.onTonight')}
        </Words>
        <Wording ref={title} size={28} line={1.15} weight="bold" accessible heading>
          {night.job}
        </Wording>
      </View>
      <View style={styles.clock}>
        <View style={styles.clockLine}>
          <GreenTick />
          <Words size={16} weight="semibold" accessible style={styles.shrink}>
            {t('shiftClock.clockedInAt', { time: hourOf(night.clockedIn) })}
          </Words>
        </View>
        <TintPress
          label={t('shiftClock.clockOut')}
          tall={48}
          wide
          onPress={() => elsewhere(t('shiftClock.clockOut'))}
          testID="night.clockOut"
        />
        <Words size={14} line={1.35} ink={INK2} accessible>
          {t('shiftClock.stayLine', { end: ends })}
        </Words>
      </View>
      <View style={styles.way}>
        <StepPress label={way} onPress={onOpen} testID="night.open" />
      </View>
    </>
  );
  const rest = (
    <>
      <Card style={styles.card}>
        <CardHead glyph="clock" colour={KITCHEN_BLUE} title={t('myNight.yourShift')} />
        <Words size={20} weight="bold" accessible>
          {night.job}
        </Words>
        <Words size={17} figures accessible>
          {t('myNight.times', { start: hourOf(night.starts), end: ends })}
        </Words>
      </Card>
      <Card style={styles.card}>
        <CardHead glyph="person" title={t('myNight.yourLead')} />
        {night.led ? (
          <>
            <Words size={17} weight="semibold" accessible>
              {IFEOMA.name}
            </Words>
            <Words size={15} ink={INK2} accessible>
              {t('myNight.floorLead')}
            </Words>
            <TextPress
              glyph="phone"
              label={t('myNight.call')}
              says={t('myNight.callLead', { name: IFEOMA.name })}
              onPress={() => elsewhere(t('myNight.callLead', { name: IFEOMA.name }))}
              testID="night.call"
            />
          </>
        ) : (
          <Words size={17} accessible>
            {t('myNight.noLead')}
          </Words>
        )}
      </Card>
    </>
  );

  return (
    <View style={[styles.page, { paddingTop: insets.top }]} testID="night.page">
      <TopLine
        back={t('eventNav.overview')}
        onBack={onBack}
        control={control}
        testID="night.back"
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          !phone && styles.contentWide,
          { paddingBottom: insets.bottom + 40 },
        ]}
      >
        <View style={styles.lines}>
          <Words size={15} ink={INK2} figures accessible>
            {t('myNight.only', { time: ends })}
          </Words>
          <Words size={17} weight="bold" accessible>
            {night.event}
          </Words>
        </View>
        {phone ? (
          <>
            {first}
            {rest}
          </>
        ) : (
          <View style={styles.sides}>
            <View style={styles.side}>{first}</View>
            <View style={styles.side}>{rest}</View>
          </View>
        )}
      </ScrollView>
      {told != null && (
        <StageToast
          words={told}
          onUndo={null}
          onClose={untold}
          onHeight={() => undefined}
          bottom={40}
          wide={!phone}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: BOARD.colorPage },
  content: { paddingTop: 8, paddingHorizontal: 20, gap: 16 },
  contentWide: { paddingHorizontal: 24 },
  sides: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  side: { flex: 1, minWidth: 0, gap: 16 },
  lines: { gap: 2 },
  shrink: { flexShrink: 1, minWidth: 0 },
  clock: { padding: 16, gap: 10, borderRadius: 20, backgroundColor: tokens.colorCard },
  clockLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  way: { paddingTop: 4, paddingBottom: 10 },
  card: { paddingBottom: 16, gap: 4 },
});
