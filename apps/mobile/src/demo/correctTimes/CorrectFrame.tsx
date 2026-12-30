import { type ReactNode, type RefObject, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSendingWords } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { useFormColumn } from '../addingGuests/AddingGuestsColumn.tsx';
import { BarVerb } from '../addingGuests/AddingGuestsFormParts.tsx';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import type { Verb } from '../replyBy/ReplyByFrame.tsx';
import { Wording } from '../WholeLine.tsx';
import { type BodyHandle, LayerBody, Over, useKeysAtFoot } from '../writeToGuests/WriteLayer.tsx';
import { SheetBar, WideButton } from '../writeToGuests/WriteParts.tsx';

const SIDE = 20;
const FOOT = 24;
const DIALOG = 540;
const NOTHING = () => undefined;

export const SHEET = 'demo.hours.sheet';

export function CorrectFrame({
  title,
  cancel,
  verb,
  onClose,
  over,
  heading,
  body,
  children,
}: {
  title: string;
  cancel: string;
  verb: Verb;
  onClose: () => void;
  over: 'question' | 'picker' | null;
  heading: RefObject<TextHandle | null>;
  body: RefObject<BodyHandle | null>;
  children: ReactNode;
}) {
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const { bottom } = useSafeAreaInsets();
  const keys = useKeysAtFoot();
  const stacked = useStacked();
  const unseen = useRef<TextHandle>(null);
  const [more, setMore] = useState(false);
  const waits = verb.busyLabel != null;
  const [wide, setWide] = useState(0);
  const turns = { all: [verb.label, verb.saving], wide: Math.max(0, wide - 2 * SIDE) };
  const bar = (seen: boolean, whole: boolean) => (
    <SheetBar
      title={title}
      titleRef={seen ? heading : unseen}
      titled={whole}
      back={cancel}
      onBack={seen ? onClose : NOTHING}
      waits={waits}
      end={
        whole && (
          <BarVerb
            {...verb}
            turns={turns}
            busyLabel={seen ? verb.busyLabel : undefined}
            onPress={seen ? verb.onPress : NOTHING}
            testID={seen ? `${SHEET}.save` : `${SHEET}.measured.save`}
          />
        )
      }
      stacked={stacked}
      gutter={SIDE}
      testID={seen ? SHEET : `${SHEET}.measured`}
    />
  );
  const { column, measure } = useFormColumn(bar(false, true), true);
  useSendingWords(column ? verb.busyLabel : undefined);
  const foot = phone && keys === 0 ? FOOT + bottom : FOOT;

  return (
    <Over
      form="panel"
      dialog={DIALOG}
      covered={over != null}
      onClose={onClose}
      head={
        <>
          <View onLayout={({ nativeEvent }) => setWide(nativeEvent.layout.width)} />
          {measure}
          {bar(true, !column)}
          {layout === 'landscape' && <View style={styles.rule} />}
        </>
      }
      testID={SHEET}
    >
      <LayerBody
        handle={body}
        hugs={layout !== 'landscape'}
        foot={foot}
        onMore={setMore}
        testID={`${SHEET}.body`}
      >
        <View style={[styles.body, styles[layout]]}>
          {column && (
            <Wording ref={heading} size={17} line={1.35} weight="bold" accessible heading>
              {title}
            </Wording>
          )}
          {children}
          {column && (
            <WideButton
              label={verb.busyLabel ?? verb.label}
              turns={turns}
              kind={verb.off || waits ? 'off' : 'main'}
              onPress={verb.onPress}
              testID={`${SHEET}.save`}
            />
          )}
        </View>
      </LayerBody>
      <View
        style={{ marginBottom: layout === 'landscape' ? keys : 0 }}
        testID={`${SHEET}.overKeys`}
      />
      <MoreFade on="page" shown={more && keys === 0} />
    </Over>
  );
}

const styles = StyleSheet.create({
  rule: { height: 1, backgroundColor: LOOK.hair },
  body: { gap: 16, paddingHorizontal: SIDE },
  phone: { paddingTop: 8 },
  landscape: { paddingTop: 16 },
  portrait: { paddingTop: 12 },
});
