import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { useSendingWords } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import type { Marked } from '../addGuest/useShownErrors.ts';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { useFormColumn } from './AddingGuestsColumn.tsx';
import { BarVerb } from './AddingGuestsFormParts.tsx';
import { Bar, type BodyHandle, LayerBody } from './AddingGuestsLayer.tsx';
import { RefusedNotice } from './AddingGuestsNotices.tsx';
import { WideButton } from './AddingGuestsParts.tsx';

interface Verb {
  label: string;
  /** While its save is on its way. */
  busyLabel?: string | undefined;
  /** Nothing to press until the save that is out has its answer. */
  off?: boolean;
  onPress: () => void;
  testID: string;
}

const UNSEEN = 'demo.addingGuests.measured';

/** A form under its bar. Where the bar would leave it too little room over the keys it is one column, as the review is: only Cancel stays in place, the title leads the page and the verb ends it. */
export function FormPage({
  title,
  titleRef,
  onCancel,
  waits = false,
  verb,
  marked,
  handle,
  foot,
  docked = false,
  children,
  testID,
}: {
  title: string;
  titleRef: RefObject<TextHandle | null>;
  onCancel: () => void;
  waits?: boolean;
  /** None where a press in the page is what closes it. */
  verb?: Verb;
  marked?: Marked;
  handle?: RefObject<BodyHandle | null>;
  foot: number;
  /** In a sheet that stands lower than the form it covers. */
  docked?: boolean;
  children: ReactNode;
  testID: string;
}) {
  const own = useRef<BodyHandle>(null);
  const body = handle ?? own;
  const unseen = useRef<TextHandle>(null);
  const tablet = useShellLayout() !== 'phone';
  const { column, measure } = useFormColumn(
    <Bar
      title={title}
      titleRef={unseen}
      onCancel={() => {}}
      end={verb && <BarVerb label={verb.label} onPress={() => {}} testID={UNSEEN} />}
      testID={UNSEEN}
    />,
    docked,
  );
  useLanding(marked, body);

  return (
    <>
      {measure}
      <Bar
        title={column ? null : title}
        titleRef={titleRef}
        onCancel={onCancel}
        ruled={tablet || column}
        waits={waits}
        end={!column && verb && <BarVerb {...verb} />}
        testID={testID}
      />
      {marked && <RefusedNotice marked={marked} pinned testID={testID} />}
      <LayerBody handle={body} foot={foot} testID={`${testID}.body`}>
        <View style={styles.cards}>
          {column && (
            <Wording ref={titleRef} size={17} line={1.35} weight="bold" accessible heading>
              {title}
            </Wording>
          )}
          {marked && <RefusedNotice marked={marked} testID={testID} />}
          {children}
          {column && verb && !verb.off && <EndVerb {...verb} />}
        </View>
      </LayerBody>
    </>
  );
}

function EndVerb({ label, busyLabel, onPress, testID }: Verb) {
  useSendingWords(busyLabel);

  return (
    <WideButton
      label={busyLabel ?? label}
      kind="main"
      sending={busyLabel != null}
      onPress={onPress}
      testID={testID}
    />
  );
}

/** At the accessibility sizes a refused press brings the first field it marks into view with its reason, which can be taller than what the keys leave. */
function useLanding(marked: Marked | undefined, body: RefObject<BodyHandle | null>) {
  const stacked = useStacked();
  const { refusedAt, refs, blocks } = marked ?? {};

  useEffect(() => {
    if (!stacked || refusedAt == null) return;
    const block = blocks?.[refusedAt.first].current ?? null;
    body.current?.land([block, refs?.[refusedAt.first].current ?? null], block);
  }, [stacked, refusedAt, refs, blocks, body]);
}

const styles = StyleSheet.create({
  cards: { gap: 16 },
});
