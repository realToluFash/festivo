import { type ReactNode, useEffect, useState } from 'react';
import { Animated, Easing, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { type Save, whatYouSent } from '../addGuest/guestFormRules.ts';
import { formSays } from '../addGuest/guestFormWords.ts';
import type { GuestForm } from '../addGuest/useGuestForm.ts';
import { Notice } from '../coverEditor/CoverEditorKit.tsx';
import { Hairline, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { NeedChips, chipsSaid } from './AddingGuestsCompanions.tsx';
import { FormHeading, PlainCard } from './AddingGuestsFormParts.tsx';
import { Card } from './AddingGuestsParts.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

export type Unanswered = Extract<Save, { at: 'checking' | 'retrying' | 'unknown' }>;

const TURN_MS = 1000;
const FADE = 'linear-gradient(180deg, rgba(244,244,247,0) 0px, #F4F4F7 44px)';

/** An answer that never came: being looked up, being tried again, or still not known. */
export function Standing({ save, form }: { save: Unanswered; form: GuestForm }) {
  const { t } = useSpeech();
  const name = save.sent.draft.fullName.trim();

  if (save.at !== 'unknown')
    return <Waiting title={formSays(t, save.at, { name })} line={formSays(t, 'kept')} />;

  return (
    <Notice
      kind="heed"
      whole
      title={formSays(t, 'unknownTitle', { name })}
      words={formSays(t, 'unknownLine')}
      further={save.replays ? formSays(t, 'retryLine') : undefined}
      actions={[
        {
          label: formSays(t, 'checkAgain'),
          onPress: form.checkAgain,
          testID: 'demo.addingGuests.form.checkAgain',
        },
        ...(save.replays
          ? [
              {
                label: formSays(t, 'retrySave'),
                says: formSays(t, 'retrySaid'),
                onPress: form.retry,
                second: true,
                testID: 'demo.addingGuests.form.retry',
              },
            ]
          : []),
      ]}
      testID="demo.addingGuests.form.unknown"
    />
  );
}

function Waiting({ title, line }: { title: string; line: string }) {
  const said = `${title} ${line}`;
  useReadOut(said);

  return (
    <Card style={styles.waiting} testID="demo.addingGuests.form.waiting">
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={said}
        accessibilityState={{ busy: true }}
        style={styles.said}
      >
        <View style={styles.title}>
          <Turning />
          <Wording size={17} weight="bold" style={styles.grow}>
            {title}
          </Wording>
        </View>
        <Wording size={15} line={1.45} ink={tokens.colorInkSecondary}>
          {line}
        </Wording>
      </View>
    </Card>
  );
}

export function Turning({ size = 20, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const side = useMarkSize(size);
  const [turn] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduced) return undefined;
    const run = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: TURN_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    run.start();

    return () => run.stop();
  }, [reduced, turn]);

  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <Animated.View
      style={[
        styles.turning,
        style,
        { width: side, height: side, borderRadius: side / 2, transform: [{ rotate }] },
      ]}
    />
  );
}

/** The details of the save that is out, read only: nothing typed here could turn a retry into another guest. */
export function WhatYouSent({ save }: { save: Unanswered }) {
  const { t } = useSpeech();
  const beside = useShellLayout() === 'landscape';
  const { rows, needs, note, companions } = whatYouSent(t, save.sent.draft);
  const side = beside ? styles.half : styles.whole;

  return (
    <PlainCard rows>
      <FormHeading glyph="clipboard" title={formSays(t, 'whatYouSent')} />
      <View style={[styles.facts, beside && styles.columns]}>
        <View style={side}>
          {rows.map((row, at) => (
            <Ruled key={row.label} rule={at > 0}>
              <Fact {...row} />
            </Ruled>
          ))}
        </View>
        <View style={side}>
          {needs != null && (
            <Ruled rule={!beside}>
              <View
                style={[styles.fact, styles.needs]}
                accessible
                accessibilityLabel={chipsSaid(needs.label, needs.chips)}
              >
                <Label words={needs.label} />
                <NeedChips chips={needs.chips} />
              </View>
            </Ruled>
          )}
          {note != null && (
            <Ruled rule={!beside || needs != null}>
              <Fact label={t('guestNeeds.privateNote')} value={note} />
            </Ruled>
          )}
          {companions.length > 0 && (
            <Ruled rule={!beside || needs != null || note != null}>
              <View style={styles.companions}>
                <Label words={t('guestList.companionsTitle')} heard />
              </View>
              {companions.map(({ words, named, chips }, at) => (
                <Ruled key={at} rule={at > 0}>
                  <View
                    style={[styles.fact, styles.companion]}
                    accessible
                    accessibilityLabel={chipsSaid(words, chips)}
                  >
                    <Wording size={17} ink={named ? tokens.colorInk : tokens.colorInkSecondary}>
                      {words}
                    </Wording>
                    <NeedChips chips={chips} />
                  </View>
                </Ruled>
              ))}
            </Ruled>
          )}
        </View>
      </View>
    </PlainCard>
  );
}

function Ruled({ rule, children }: { rule: boolean; children: ReactNode }) {
  return (
    <View>
      {rule && <Hairline />}
      {children}
    </View>
  );
}

function Label({ words, heard = false }: { words: string; heard?: boolean }) {
  return (
    <Wording size={13} ink={tokens.colorInkSecondary} accessible={heard}>
      {words}
    </Wording>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  const Line = value.includes('@') ? Words : Wording;

  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label}, ${value}`}>
      <Label words={label} />
      <Line size={17}>{value}</Line>
    </View>
  );
}

/** On a phone the details run on under its lower edge, and fade there. */
export function PhoneEdge({ tall }: { tall: number }) {
  if (useShellLayout() !== 'phone') return null;

  return <View style={[styles.edge, { height: tall }]} pointerEvents="none" />;
}

const styles = StyleSheet.create({
  edge: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundImage: FADE },
  grow: { flex: 1, minWidth: 0 },
  waiting: { padding: 15 },
  said: { gap: 8 },
  title: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  turning: {
    marginTop: 2,
    borderWidth: 2,
    borderColor: tokens.colorAccentTint,
    borderTopColor: tokens.colorAccent,
  },
  facts: { paddingTop: 6 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', columnGap: 32 },
  half: { flex: 1, minWidth: 0 },
  whole: { width: '100%' },
  fact: { gap: 2, paddingVertical: 9 },
  needs: { gap: 6 },
  companions: { paddingTop: 9 },
  companion: { gap: 4 },
});
