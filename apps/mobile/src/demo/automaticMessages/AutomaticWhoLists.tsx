import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import { Hairline, Words } from '../overviewStages/StageMarks.tsx';
import type { Act, Flow } from './automaticFlow.ts';
import { guestLists } from './automaticResend.ts';
import { AutomaticSheet } from './AutomaticSheet.tsx';
import { useWords } from './AutomaticSpeech.tsx';
import { story } from './automaticWords.ts';

const SIDE = 20;

/** Everybody a resend goes to by now and everybody it no longer does, where the card has only their counts. Nothing in it is pressed. */
export function GuestLists({ flow: { who }, act }: { flow: Flow; act: (one: Act) => void }) {
  const { t } = useWords();
  const { says, found } = who?.resend ?? {};
  if (says == null || found == null) return null;

  return (
    <AutomaticSheet
      title={story(t, 'guestLists')}
      list
      onClose={() => act({ do: 'close' })}
      testID="demo.automatic.who.lists"
    >
      {guestLists(t, says, found).map(({ head, names }) => (
        <Fragment key={head}>
          <Words
            size={15}
            weight="bold"
            figures
            accessible
            accessibilityRole="header"
            style={styles.head}
          >
            {head}
          </Words>
          {names.map(({ name, mark }, at) => (
            <View key={at}>
              {at > 0 && <Hairline inset={SIDE} />}
              <View style={styles.row}>
                <Words size={17} accessible>
                  {name}
                  {mark !== '' && (
                    <Words size={17} weight="semibold">
                      {mark}
                    </Words>
                  )}
                </Words>
              </View>
            </View>
          ))}
        </Fragment>
      ))}
    </AutomaticSheet>
  );
}

const styles = StyleSheet.create({
  head: { paddingTop: 16, paddingBottom: 4, paddingHorizontal: SIDE },
  row: { minHeight: 48, justifyContent: 'center', paddingVertical: 6, paddingHorizontal: SIDE },
});
