import { type ReactNode, useContext, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScreenScroll } from '../../components/Screen.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { tokens } from '../../theme/tokens.ts';
import { useFormColumn } from '../addingGuests/AddingGuestsColumn.tsx';
import { BarVerb } from '../addingGuests/AddingGuestsFormParts.tsx';
import { Bar, PageTitle } from '../addingGuests/AddingGuestsLayer.tsx';
import { WideButton } from '../addingGuests/AddingGuestsParts.tsx';
import { SpeechProvider } from '../addingGuests/AddingGuestsSpeech.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import type { SampleEvent } from '../events/EventsSample.ts';
import { useArrival, useRise } from '../layerHooks.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Wording } from '../WholeLine.tsx';
import { LayerBody } from '../writeToGuests/WriteLayer.tsx';
import { useSpeech } from './GuestPageSpeech.tsx';

export const FORM_SIDE = 20;
const EDGE = 37;
const PANEL = 420;
const SHEET = 520;
/** What fades at the foot of a form is not in sight. */
const FADE = 64;
const HUGGED_FOOT = 36;
const UNSEEN = 'demo.guestPage.measured';

export interface Verb {
  label: string;
  off: boolean;
  onPress: () => void;
  testID: string;
}

/** A form over a guest's page: all of a phone, beside the page on an iPad on its side, and as tall as what it asks on an upright one. */
export function FormLayer({
  title,
  event,
  verb,
  waits,
  onCancel,
  under,
  children,
  testID,
}: {
  title: string;
  event: SampleEvent;
  verb: Verb;
  /** No way out while a save is on its way. */
  waits: boolean;
  onCancel: () => void;
  /** What stays under the bar as the form moves. */
  under: ReactNode;
  children: ReactNode;
  testID: string;
}) {
  const { language } = useSpeech();
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const beside = layout === 'landscape';
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const heading = useArrival(false);
  const unseen = useRef<TextHandle>(null);
  const rise = useRise(phone ? height : tokens.motionRise);
  const [more, setMore] = useState(false);
  const about = beside ? undefined : event;
  const cancel = () => {
    if (!waits) onCancel();
  };
  useSystemBack(true, cancel);
  const { column, measure } = useFormColumn(
    <Bar
      title={title}
      titleRef={unseen}
      event={about}
      onCancel={() => {}}
      small
      end={<BarVerb {...verb} onPress={() => {}} testID={UNSEEN} />}
      testID={UNSEEN}
    />,
    false,
  );

  return (
    <SpeechProvider language={language}>
      <View
        style={[
          StyleSheet.absoluteFill,
          !phone && styles.scrim,
          layout === 'portrait' && styles.centred,
        ]}
      >
        <Animated.View
          style={[
            styles.page,
            phone && styles.fill,
            beside && [styles.fill, styles.panel],
            layout === 'portrait' && [styles.card, { maxHeight: height - 2 * EDGE }],
            layout !== 'portrait' && { paddingTop: insets.top },
            { transform: [{ translateY: rise }] },
          ]}
          accessibilityViewIsModal
          onAccessibilityEscape={cancel}
          testID={testID}
        >
          {measure}
          <Bar
            title={column ? null : title}
            titleRef={heading}
            event={about}
            onCancel={cancel}
            waits={waits}
            small
            end={!column && <BarVerb {...verb} />}
            testID={testID}
          />
          <View style={[styles.under, Boolean(under) && styles.underSaid]}>{under}</View>
          <LayerBody
            foot={layout === 'portrait' ? HUGGED_FOOT : tokens.space6xl + insets.bottom}
            hugs={layout === 'portrait'}
            onMore={setMore}
            testID={`${testID}.body`}
          >
            <InSight>
              <View style={styles.body}>
                {column && (
                  <PageTitle event={about} ref={null} testID={testID}>
                    <Wording ref={heading} size={17} line={1.35} weight="bold" accessible heading>
                      {title}
                    </Wording>
                  </PageTitle>
                )}
                {children}
                {column && !verb.off && (
                  <WideButton
                    label={verb.label}
                    kind="main"
                    onPress={verb.onPress}
                    testID={verb.testID}
                  />
                )}
              </View>
            </InSight>
          </LayerBody>
          {more && <View style={styles.fade} pointerEvents="none" testID={`${testID}.fade`} />}
        </Animated.View>
      </View>
    </SpeechProvider>
  );
}

function InSight({ children }: { children: ReactNode }) {
  const scroll = useContext(ScreenScroll);
  const over = useMemo(() => scroll && { ...scroll, bottomInset: FADE }, [scroll]);

  return <ScreenScroll.Provider value={over}>{children}</ScreenScroll.Provider>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { backgroundColor: 'rgba(21,23,28,0.3)' },
  centred: { alignItems: 'center', justifyContent: 'center' },
  // Clipped both ways up, or iOS moves what is inside as an iPad is turned.
  page: { overflow: 'hidden', backgroundColor: LOOK.page },
  panel: { alignSelf: 'flex-end', width: PANEL, boxShadow: '-16px 0 48px rgba(13,13,18,0.22)' },
  card: { width: SHEET, borderRadius: LOOK.radiusLayer, boxShadow: LOOK.layer },
  under: { borderBottomWidth: 1, borderBottomColor: tokens.colorBorder },
  underSaid: { borderBottomColor: BOARD.colorHairline },
  body: { gap: 20, paddingTop: tokens.spaceXl, paddingHorizontal: FORM_SIDE },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: FADE,
    backgroundImage: LOOK.foot,
  },
});
