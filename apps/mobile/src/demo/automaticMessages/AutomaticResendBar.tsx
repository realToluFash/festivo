import { useLayoutEffect, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { Measured } from '../../components/Measured.tsx';
import { Words, useTextScale } from '../overviewStages/StageMarks.tsx';
import { LinkButton, WideButton } from '../writeToGuests/WriteParts.tsx';
import { marksOver } from './AutomaticParts.tsx';
import {
  CLOSER,
  type ResendWords,
  chargeFit,
  chargeParts,
  nobodyWords,
  resendWords,
} from './automaticResend.ts';
import { useWords } from './AutomaticSpeech.tsx';
import type { Resend } from './automaticWhoFlow.ts';
import { ON_ITS_WAY } from './AutomaticWhoGuest.tsx';
import type { ReviewGuard } from './useReviewGuard.ts';

export const CARD_MOST = 520;
const SLOT = { charge: 21, send: 52 };

/** What a review's Send takes, Send and Change it, over the end of its page. What is not there leaves its place empty, so that Change it stays where it was. */
export function ResendBar({
  resend: { says, found, waits },
  guard,
  measured,
}: {
  resend: Resend;
  guard: ReviewGuard;
  /** Laid out for its height alone. */
  measured: boolean;
}) {
  const speech = useWords();
  const nobody = says.people.length === 0;
  const words = resendWords(speech, says, found, null);

  return (
    <View style={styles.bar} {...(!measured && guard.touches)}>
      <View style={styles.charge}>
        {!nobody && words.charge != null && (
          <Words
            size={14}
            line={1.45}
            weight="semibold"
            figures
            accessible
            testID={measured ? undefined : 'demo.automatic.resend.charge'}
          >
            {words.charge}
          </Words>
        )}
      </View>
      {nobody ? (
        <View style={styles.noSend} />
      ) : (
        <Send words={words} checking={waits?.for === 'check'} guard={guard} measured={measured} />
      )}
      <ChangeIt resend={says} guard={guard} measured={measured} />
    </View>
  );
}

/** The same at the end of the card. What Send takes is said again there where the card's own line of it has gone out of sight. */
export function ResendEnd({
  resend: { says, waits },
  words,
  guard,
  again,
  onLayout,
  onWraps,
}: {
  resend: Resend;
  words: ResendWords;
  guard: ReviewGuard;
  again: boolean;
  onLayout: (event: LayoutChangeEvent) => void;
  /** Told whether the charge has its unit on a line of its own. */
  onWraps: (wraps: boolean) => void;
}) {
  const nobody = says.people.length === 0;
  const over = marksOver(useTextScale());
  const [wraps, setWraps] = useState(false);
  const charge = again && !nobody ? words.charge : null;
  const lined = charge != null && over && chargeParts(charge).amount !== '';

  return (
    <View style={styles.end} onLayout={onLayout}>
      {charge != null &&
        (lined ? (
          <ChargeLines
            words={charge}
            onWraps={(now) => {
              setWraps(now);
              onWraps(now);
            }}
          />
        ) : (
          <Words
            size={14}
            line={1.45}
            weight="semibold"
            figures
            accessible
            testID="demo.automatic.resend.charge"
          >
            {charge}
          </Words>
        ))}
      {!nobody && (
        <Send
          words={words}
          checking={waits?.for === 'check'}
          guard={guard}
          measured={false}
          beside={lined && wraps}
        />
      )}
      <ChangeIt resend={says} guard={guard} measured={false} />
    </View>
  );
}

function Send({
  words,
  checking,
  guard,
  measured,
  beside = false,
}: {
  words: ResendWords;
  checking: boolean;
  guard: ReviewGuard;
  measured: boolean;
  /** Its glyph stands beside its first line even at the largest text. */
  beside?: boolean;
}) {
  const over = marksOver(useTextScale());

  return (
    <WideButton
      label={words.send}
      kind="main"
      glyph="plane"
      tall
      over={over && !beside}
      starts={beside}
      described={words.described}
      dim={checking ? ON_ITS_WAY : undefined}
      onPress={guard.send}
      testID={`demo.automatic.resend.send${measured ? '.measured' : ''}`}
    />
  );
}

function ChangeIt({
  resend,
  guard,
  measured,
}: {
  resend: Resend['says'];
  guard: ReviewGuard;
  measured: boolean;
}) {
  const speech = useWords();
  const nobody = resend.people.length === 0 ? nobodyWords(speech, resend) : null;

  return (
    <LinkButton
      label={speech.t('eventMessages.changeIt')}
      hint={nobody == null ? undefined : `${nobody.guidance} ${nobody.leads}`}
      onPress={guard.meant({ do: 'who', act: { do: 'resendBack' } })}
      style={styles.change}
      testID={`demo.automatic.resend.change${measured ? '.measured' : ''}`}
    />
  );
}

/** The charge at the largest text: its label, then the amount with its unit on one line, their letters a little closer where that is all it takes, and the unit whole on a third where it is not. */
function ChargeLines({ words, onWraps }: { words: string; onWraps: (wraps: boolean) => void }) {
  const scale = useTextScale();
  const [room, setRoom] = useState(0);
  const { label, amount, unit } = chargeParts(words);
  const look = { size: 14, line: 1.25, weight: 'semibold', figures: true } as const;
  const [wide, setWide] = useState(0);
  const pair = `${amount}\u00a0${unit}`;
  const fit = chargeFit({ wide, room, size: 14 * scale, letters: pair.length });
  const tell = (nextWide: number, nextRoom: number) => {
    if (nextWide > 0 && nextRoom > 0)
      onWraps(
        chargeFit({ wide: nextWide, room: nextRoom, size: 14 * scale, letters: pair.length }) ===
          'apart',
      );
  };
  // Without its lines, Send and the page's end are as they are for any other charge.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => () => onWraps(false), []);

  return (
    <View
      style={styles.lines}
      accessible
      accessibilityLabel={words}
      onLayout={({ nativeEvent: { layout } }) => {
        setRoom(layout.width);
        tell(wide, layout.width);
      }}
      testID="demo.automatic.resend.charge"
    >
      <Measured>
        <View style={styles.unbounded}>
          <View
            key={pair}
            style={styles.natural}
            testID="demo.automatic.resend.pair"
            onLayout={({ nativeEvent: { layout } }) => {
              setWide(layout.width);
              tell(layout.width, room);
            }}
          >
            <Words {...look}>{pair}</Words>
          </View>
        </View>
      </Measured>
      {label !== '' && <Words {...look}>{label}</Words>}
      {fit === 'apart' ? (
        <>
          <Words {...look}>{amount}</Words>
          <Words {...look}>{unit}</Words>
        </>
      ) : (
        <Words {...look} tracking={fit === 'closer' ? CLOSER : 0}>
          {pair}
        </Words>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: 4 },
  charge: {
    minHeight: SLOT.charge,
    justifyContent: 'flex-end',
    marginBottom: 4,
    paddingHorizontal: 4,
  },
  noSend: { minHeight: SLOT.send },
  change: { paddingHorizontal: 4 },
  end: { gap: 4, paddingTop: 4 },
  lines: { paddingBottom: 2 },
  unbounded: { width: 4000, flexDirection: 'row' },
  natural: { flexShrink: 0 },
});
