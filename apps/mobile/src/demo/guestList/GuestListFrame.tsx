import { type ComponentProps, type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { AssistantProvider } from '../assistant/AssistantState.tsx';
import { startOf } from '../assistant/assistantModel.ts';
import { EventBar, EventSidebar, MoreSheet, useFrameWord } from '../events/EventFrame.tsx';
import type { Shown } from '../events/EventsModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { AreaStrip } from '../overviewStages/AreaStrip.tsx';
import { BarWords, Dots, Mark } from '../overviewStages/StageMarks.tsx';
import { RootBack } from '../overviewStages/RootBack.tsx';
import { useBehind } from '../overviewStages/useBehind.ts';
import { useStageBell } from '../overviewStages/useStageBell.tsx';
import { BOARD, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { useAssistantWord } from '../overviewStages/useAssistantWord.ts';
import { withStatus } from '../bandFit.ts';
import { UnderBand, useBandFitted } from '../BandPlace.tsx';
import { OfflineBandBox } from '../OfflineBandBox.tsx';
import { PhoneFoot, TabFade } from '../phoneFoot.tsx';
import { Landscape } from '../settings/Frame.tsx';
import { overFade, tabFoot } from '../tabFoot.ts';
import type { Layout } from './guestListRules.ts';
import { useListWords } from './GuestListSpeech.tsx';
import { FOOT_FADE } from './footFade.ts';

export function sideOf(layout: Layout): number {
  return layout === 'phone' ? tokens.spaceXxl : tokens.space5xl;
}

export function phoneFoot(bottomInset: number): number {
  return overFade(tabFoot(bottomInset) + PHONE_TAB_BAR + tokens.spaceXl);
}

export interface FrameProps {
  layout: Layout;
  shown: Shown;
  now: Date;
  offlineAsOf: string | null;
  /** The list behind a guest's page on a phone or an upright iPad: the bar's way back names it. */
  backToList: (() => void) | null;
  /** What is open beside the list, which the swipe and Android's Back close before they leave the event. */
  closes?: (() => void) | null;
  /** Something stands over the whole list, and Android's Back is its own. */
  covered: boolean;
  /** Add guest in the top bar of an iPad, for a member who may add. */
  onAdd: (() => void) | null;
  /** Add guest's shape in its place while the list is first read, on an iPad on its side. */
  addSunk: boolean;
  onRetry: () => void;
  onElse: (what: string) => void;
  /** The … a demo of the guest's page puts in place of this one, or null for none. */
  dots?: ReactNode;
  children: ReactNode;
}

export function GuestListFrame(props: FrameProps) {
  const { language } = useListWords();

  return (
    <AssistantProvider start={{ ...startOf('titleGuests'), titleIn: language }}>
      <Framed {...props} />
    </AssistantProvider>
  );
}

function Framed({
  layout,
  shown,
  now,
  offlineAsOf,
  backToList,
  closes = null,
  covered,
  onAdd,
  addSunk,
  onRetry,
  onElse,
  dots,
  children,
}: FrameProps) {
  const { WORDS, offlineWords } = useListWords();
  const word = useFrameWord();
  const insets = useSafeAreaInsets();
  const [more, setMore] = useState(false);
  const { worded, widthOf } = useAssistantWord();
  const phone = layout === 'phone';
  const landscape = layout === 'landscape';
  const side = sideOf(layout);
  useReadOut(offlineAsOf == null ? null : offlineWords(offlineAsOf));
  const behind = useBehind();
  const { bellRef, onBell, place: bellPlace, covered: bellOver } = useStageBell(shown.id);
  const onBack = bellOver ?? backToList ?? closes ?? behind.onPress;
  const onArea = (area: AreaKey) => {
    if (area === 'guests') backToList?.();
    else onElse(AREA_WORDS[area]);
  };

  const drawn = (
    <View style={styles.page}>
      <View
        style={{
          paddingTop: phone ? insets.top : landscape ? tokens.spaceSm : 0,
          paddingHorizontal: side,
        }}
      >
        <View style={styles.bar} onLayout={widthOf('bar')}>
          {landscape ? (
            <View />
          ) : (
            <Pressable
              onPress={backToList ?? behind.onPress}
              onLayout={widthOf('back')}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={backToList == null ? behind.heard : WORDS.backToGuests}
              testID="demo.guestList.back"
            >
              <Glyph name="back" size={20} ink={tokens.colorInk} weight={2.4} />
              <BarWords size={15} weight="semibold">
                {backToList == null ? behind.name : WORDS.title}
              </BarWords>
            </Pressable>
          )}
          <View style={styles.ends}>
            {addSunk && (
              <View
                style={styles.addSunk}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              />
            )}
            {!phone && onAdd != null && (
              <Pressable
                onPress={onAdd}
                style={({ pressed }) => [styles.add, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={WORDS.add}
                testID="demo.guestList.add"
              >
                <Glyph name="plus" size={18} ink={tokens.colorInkOnDark} weight={2.6} />
                <BarWords size={15} weight="semibold" ink={tokens.colorInkOnDark}>
                  {WORDS.add}
                </BarWords>
              </Pressable>
            )}
            <Pressable
              key={worded ? 'word' : 'mark'}
              onPress={() => onElse(WORDS.assistant)}
              onLayout={worded ? widthOf('word') : undefined}
              style={({ pressed }) => [
                worded ? styles.assistant : styles.round,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={WORDS.assistant}
              testID="demo.guestList.assistant"
            >
              <Mark name="star" size={18} ink={tokens.colorInk} />
              {worded && (
                <BarWords size={14} weight="semibold">
                  {WORDS.assistant}
                </BarWords>
              )}
            </Pressable>
            {dots === undefined ? (
              <Pressable
                onPress={() => onElse(WORDS.moreActions)}
                style={({ pressed }) => [styles.round, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={WORDS.moreActions}
                testID="demo.guestList.actions"
              >
                <Dots />
              </Pressable>
            ) : (
              dots
            )}
            <Pressable
              ref={bellRef}
              onPress={onBell}
              style={({ pressed }) => [styles.round, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={WORDS.bell}
              testID="demo.guestList.bell"
            >
              <Glyph name="bell" size={19} ink={tokens.colorInk} />
            </Pressable>
          </View>
        </View>
      </View>
      {layout === 'portrait' && (
        <AreaStrip chosen="guests" word={word} onArea={onArea} testID="demo.guestList.area" />
      )}
      <UnderBand
        covered={backToList != null}
        band={
          offlineAsOf == null ? null : <Band asOf={offlineAsOf} side={side} onRetry={onRetry} />
        }
      >
        {children}
      </UnderBand>
      {phone && (
        <>
          <TabFade />
          <EventBar
            bottom={tabFoot(insets.bottom)}
            at={AREA_WORDS.guests}
            badge={null}
            onTab={(area) => (area == null ? setMore(true) : onArea(area))}
          />
          <MoreSheet
            open={more}
            onClose={() => setMore(false)}
            area="guests"
            onArea={onArea}
            without={undefined}
          />
        </>
      )}
      {bellPlace}
    </View>
  );
  const page = <PhoneFoot tall={phone ? FOOT_FADE : null}>{drawn}</PhoneFoot>;

  const rootBack = <RootBack active={!covered} onBack={onBack} />;

  if (phone)
    return (
      <>
        {page}
        {rootBack}
      </>
    );

  return (
    <>
      <Landscape
        column={null}
        uprightTop={
          landscape ? undefined : <View style={[styles.statusRoom, { height: insets.top }]} />
        }
        sidebar={
          <EventSidebar
            event={shown}
            now={now}
            area="guests"
            onArea={onArea}
            badge={null}
            without={undefined}
            loading={false}
            behind={behind}
          />
        }
      >
        {page}
      </Landscape>
      {rootBack}
    </>
  );
}

type BandProps = Pick<
  ComponentProps<typeof OfflineBandBox>,
  'most' | 'busy' | 'statusRef' | 'retryRef' | 'held' | 'onFitted' | 'onRetry'
> & {
  asOf: string;
  side: number;
  /** Said in place of its first words, once a try has found no connection. */
  status?: string | undefined;
  /** The status it may come to have, so that Try again is the same button once it does. */
  laterStatus?: string | undefined;
  testID?: string;
};

export function Band({
  asOf,
  side,
  status,
  laterStatus,
  onFitted: onMeasured,
  testID = 'demo.guestList.offline',
  ...band
}: BandProps) {
  const { offlineWords, WORDS } = useListWords();
  const words = withStatus(offlineWords(asOf), status);
  const onPlaced = useBandFitted();
  const onFitted = onMeasured ?? onPlaced;

  return (
    <View style={[styles.bandRoom, { paddingHorizontal: side }]}>
      <OfflineBandBox
        words={words}
        later={laterStatus == null ? undefined : withStatus(offlineWords(asOf), laterStatus)}
        retry={WORDS.tryAgain}
        start={tokens.spacePillEnd}
        end={tokens.spaceXs}
        pillPadding={tokens.spacePillEnd}
        least={tokens.sizeHit}
        style={styles.band}
        {...band}
        onFitted={(tall, rows) => onFitted(tall + tokens.spaceXs, rows)}
        testID={testID}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  page: { flex: 1, minWidth: 0, backgroundColor: BOARD.colorPage },
  statusRoom: { backgroundColor: BOARD.colorPage },
  pressed: { opacity: tokens.opacityPressed },
  bar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceSm,
  },
  back: {
    height: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    paddingLeft: tokens.spaceMd,
    paddingRight: tokens.spaceXl,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  ends: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  add: {
    height: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingLeft: tokens.spaceXl,
    paddingRight: 18,
    borderRadius: 22,
    ...jewelFill('violet'),
  },
  addSunk: {
    width: 126,
    height: tokens.sizeHit,
    borderRadius: 22,
    backgroundColor: tokens.colorNeutralFill,
  },
  assistant: {
    height: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXl,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  round: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  bandRoom: { paddingBottom: tokens.spaceXs },
  band: { borderRadius: 14, backgroundImage: BOARD.bandFill },
});
