import * as Linking from 'expo-linking';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useKeysUp } from '../../components/keyboardWatch.ts';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { Sheet, SHEET_GRABBER_STRIP } from '../../components/Sheet.tsx';
import { tokens } from '../../theme/tokens.ts';
import { WideButton } from '../addingGuests/AddingGuestsParts.tsx';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { FieldBox } from '../coverEditor/CoverEditorKit.tsx';
import type { SampleEvent } from '../events/EventsSample.ts';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import {
  AtFirstLine,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { OverviewStagesScreen } from '../overviewStages/StageScreen.tsx';
import { arriveAs, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { Pressable } from '../pressedRow.tsx';
import { LayerBody, useKeysAtFoot, useWholeWindow } from '../writeToGuests/WriteLayer.tsx';
import { type HelpGlyph, MessageMark } from '../writeToGuests/WriteParts.tsx';
import {
  TELL_FIGURES,
  type TellFigures,
  type TellState,
  WAS_TO_SATURDAY,
  movedIn,
  opensTell,
} from './tellStates.ts';
import { newDatesWords } from './newDatesWords.ts';

const SECONDARY = tokens.colorInkSecondary;
/** What stays in sight of the page over the sheet, on a phone. */
const OVER_TELL = 51;
/** Less than this and the heading and the credits scroll with the rest: kept in place they would leave the note no room. */
const LEAST_KEPT = 440;
/** A link closes whatever sheet is open as it arrives, this one's own included. */
const AFTER_LINK_MS = 600;

interface Asked {
  state: TellState;
  language: Language;
}

export function TellNewDatesScreen({ state, language }: Asked) {
  const [times, setTimes] = useState(0);
  useEffect(() => {
    const link = Linking.addEventListener('url', ({ url }) => {
      if (opensTell(url, state)) setTimes((before) => before + 1);
    });

    return () => link.remove();
  }, [state]);

  return <OverMovedDates key={times} state={state} language={language} />;
}

function OverMovedDates({ state, language }: Asked) {
  const [event] = useState(() => {
    arriveAs('planning', (told) => movedIn(state, told));

    return Object.values(visitNow().events)[0]?.told.event ?? null;
  });
  if (event == null) return null;

  return (
    <OverviewStagesScreen
      state="planning"
      atEnd={false}
      event={event.id}
      language={language}
      over={<TellSheet figures={TELL_FIGURES[state]} event={event} language={language} />}
    />
  );
}

/** Tell guests about the moved dates, asking those who said yes to the old ones whether they can still come (D6). */
function TellSheet({
  figures,
  event,
  language,
}: {
  figures: TellFigures;
  event: SampleEvent;
  language: Language;
}) {
  const { t, own, longDays } = newDatesWords(language);
  const { layout, tell } = useShell();
  const phone = layout === 'phone';
  const stacked = useStacked();
  const keysUp = useKeysUp();
  const mark = useMarkSize(16);
  const info = useMarkSize(15);
  const { top, bottom } = useSafeAreaInsets();
  const keys = useKeysAtFoot();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const wait = setTimeout(() => setOpen(true), AFTER_LINK_MS);

    return () => clearTimeout(wait);
  }, []);
  const [who, setWho] = useState(false);
  const [under, setUnder] = useState(false);
  const [note, setNote] = useState('');
  const tall = useWholeWindow().height - top - OVER_TELL - Math.max(keys, bottom);
  const together = stacked || (keysUp && tall < LEAST_KEPT);
  const { guests, email, sms, whatsApp, credits, balance, longer, unreached } = figures;
  const noteLabel = t('tellGuests.noteForGuests');
  const noteHint = t('tellGuests.noteHint');
  const opener = useRef<ScreenReaderTarget>(null);
  const close = () => setOpen(false);

  const head = (
    <View
      style={[
        styles.head,
        phone && styles.headUnderHandle,
        together && styles.flush,
        phone && together && styles.headBelowHandle,
        !together && under && styles.headRuled,
      ]}
    >
      <EventNamed event={event} language={language} testID="demo.tellNewDates.event" />
      <Words
        size={24}
        line={1.15}
        weight="bold"
        tracking={-0.02}
        accessible
        accessibilityRole="header"
      >
        {t('tellGuests.tellTitle', { count: guests })}
      </Words>
    </View>
  );
  const cost = (
    <View style={styles.cost} testID="demo.tellNewDates.credits">
      <AtFirstLine on words={14} line={1.35} mark={info}>
        <MessageMark name="coin" size={info} />
      </AtFirstLine>
      <View style={[styles.shrink, styles.costWords]}>
        <Words size={14} line={1.35} weight="semibold" figures accessible>
          {t(sms > 0 ? 'eventMessages.textsAndWhatsAppUse' : 'eventMessages.whatsAppUse', {
            count: credits,
          })}
        </Words>
        {longer != null && (
          <Words size={13} line={1.4} figures accessible testID="demo.tellNewDates.longer">
            {`${own('longer', { count: longer.texts })} ${own('extra', { count: longer.credits })}`}
          </Words>
        )}
        <Words size={13} line={1.4} ink={SECONDARY} figures accessible>
          {t('tellGuests.balanceAfter', { count: balance - credits })}
        </Words>
      </View>
    </View>
  );
  const foot = (
    <View style={[styles.foot, !phone && styles.footInCard, together && styles.footWithRest]}>
      {together && (
        <View style={styles.toWhom} testID="demo.tellNewDates.toWhom">
          <EventNamed event={event} language={language} testID="demo.tellNewDates.eventBySend" />
          <Words size={15} weight="bold" figures accessible>
            {t('eventMessages.guests', { count: guests })}
          </Words>
        </View>
      )}
      {cost}
      <View style={[styles.buttons, stacked && styles.buttonsStacked]}>
        <View style={!stacked && styles.half}>
          <WideButton
            label={t('tellGuests.notNow')}
            kind="tint"
            onPress={close}
            testID="demo.tellNewDates.notNow"
          />
        </View>
        <View style={!stacked && styles.half}>
          <WideButton
            label={t('tellGuests.send')}
            kind="main"
            onPress={() => {
              close();
              tell(t('tellGuests.sendingTo', { count: guests }));
            }}
            testID="demo.tellNewDates.send"
          />
        </View>
      </View>
    </View>
  );

  return (
    <Sheet
      open={open}
      onClose={close}
      opener={opener}
      scrimLabel={t('tellGuests.notNow')}
      testID="demo.tellNewDates"
    >
      <View
        style={[styles.shrinks, phone && { height: tall }, phone && together && styles.belowHandle]}
      >
        {!together && head}
        <LayerBody
          foot={14}
          hugs={!phone}
          onScrolled={(y) => setUnder(y > 1)}
          testID="demo.tellNewDates.body"
        >
          <View style={[styles.body, !phone && styles.bodyInCard]}>
            {together && head}
            <Words size={15} ink={SECONDARY} accessible>
              {t('tellGuests.whoChange')}
            </Words>
            <View style={styles.block}>
              <Heading>{t('tellGuests.sentBy')}</Heading>
              <View style={styles.pills}>
                <Channel
                  mark="email"
                  size={mark}
                  words={t('tellGuests.chipEmail', { count: email })}
                />
                {sms > 0 && (
                  <Channel mark="sms" size={mark} words={t('tellGuests.chipSms', { count: sms })} />
                )}
                <Channel
                  mark="whatsapp"
                  size={mark}
                  words={t('tellGuests.chipWhatsApp', { count: whatsApp })}
                />
              </View>
              <View style={styles.cannot}>
                <View style={styles.cannotWords}>
                  <Glyph name="info" size={info} ink={SECONDARY} weight={2.1} />
                  <Words size={14} figures accessible style={styles.shrink}>
                    {t('tellGuests.cannotBeReached', { count: unreached.length })}
                  </Words>
                </View>
                {!who && (
                  <Pressable
                    onPress={() => setWho(true)}
                    style={({ pressed }) => [styles.seeWho, pressed && styles.pressed]}
                    accessibilityRole="button"
                    testID="demo.tellNewDates.seeWho"
                  >
                    <Words size={14} weight="semibold" ink={tokens.colorAccent}>
                      {t('tellGuests.seeWho')}
                    </Words>
                  </Pressable>
                )}
              </View>
              {who &&
                unreached.map(({ name, why }) => (
                  <View key={name} accessible style={styles.unreached}>
                    <Words size={15} weight="semibold">
                      {name}
                    </Words>
                    <Words size={13} line={1.4} ink={SECONDARY}>
                      {why.map((one) => t(`eventMessages.${one}`)).join(' · ')}
                    </Words>
                  </View>
                ))}
            </View>
            <View style={styles.block}>
              <Heading>{t('tellGuests.message')}</Heading>
              <View style={styles.message} accessible testID="demo.tellNewDates.message">
                <Words size={16} line={1.45}>
                  {own('moved', {
                    now: longDays(event),
                    was: longDays({ ...event, endsAt: WAS_TO_SATURDAY }),
                  })}
                </Words>
                <Words size={16} line={1.45}>
                  {own('question')}
                </Words>
              </View>
              <Help>{sms > 0 ? `${own('whoAsked')} ${own('inTexts')}` : own('whoAsked')}</Help>
              <Help>{t('tellGuests.eachLanguage')}</Help>
            </View>
            <FieldBox>
              <View style={styles.block}>
                <Words size={15} weight="bold">
                  {noteLabel}
                  <Words size={15} ink={SECONDARY}>{`\u00a0· ${t('eventForm.optional')}`}</Words>
                </Words>
                <Help>{noteHint}</Help>
                <TextField
                  value={note}
                  onChangeText={setNote}
                  multiline
                  style={styles.note}
                  accessibilityLabel={`${noteLabel}, ${t('eventForm.optional')}`}
                  accessibilityHint={noteHint}
                  testID="demo.tellNewDates.note"
                />
              </View>
            </FieldBox>
            {together && foot}
          </View>
        </LayerBody>
        {!together && foot}
      </View>
    </Sheet>
  );
}

function Heading({ children }: { children: string }) {
  return (
    <Words size={15} weight="bold" accessible accessibilityRole="header">
      {children}
    </Words>
  );
}

function Help({ children }: { children: ReactNode }) {
  return (
    <Words size={13} line={1.4} ink={SECONDARY} accessible>
      {children}
    </Words>
  );
}

function Channel({ mark, size, words }: { mark: HelpGlyph; size: number; words: string }) {
  return (
    <View style={styles.pill} accessible accessibilityLabel={words}>
      <MessageMark name={mark} size={size} ink={tokens.colorInk} weight={2.1} />
      <PillWords size={14} weight="semibold" figures style={styles.shrink}>
        {words}
      </PillWords>
    </View>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  shrinks: { flexShrink: 1, minHeight: 0 },
  pressed: { opacity: tokens.opacityPressed },
  head: {
    gap: 2,
    paddingTop: 22,
    paddingHorizontal: tokens.space3xl,
    paddingBottom: tokens.spaceLg,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorCard,
  },
  headUnderHandle: { paddingHorizontal: tokens.spaceXxl },
  headRuled: { borderBottomColor: tokens.colorBorder },
  flush: { paddingHorizontal: 0, paddingBottom: 0 },
  belowHandle: { paddingTop: SHEET_GRABBER_STRIP },
  headBelowHandle: { paddingTop: tokens.spaceXxs },
  body: { gap: tokens.spaceXl, paddingHorizontal: tokens.spaceXxl, paddingTop: tokens.spaceXxs },
  bodyInCard: { paddingHorizontal: tokens.space3xl },
  block: { gap: tokens.spaceSm },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  pill: {
    maxWidth: '100%',
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: 18,
    backgroundColor: tokens.colorNeutralFill,
  },
  cannot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 },
  cannotWords: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  seeWho: { minHeight: tokens.sizeHit, justifyContent: 'center', paddingHorizontal: 4 },
  unreached: { paddingBottom: tokens.spaceXs },
  message: { padding: 14, borderRadius: 14, backgroundColor: tokens.colorNeutralFill },
  note: { minHeight: 64, maxHeight: 120 },
  foot: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: 9,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  footInCard: { paddingHorizontal: tokens.space3xl, paddingBottom: 20 },
  footWithRest: { paddingHorizontal: 0, borderTopWidth: 0, paddingTop: 0 },
  toWhom: { gap: 2 },
  cost: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  costWords: { gap: 2 },
  buttons: { flexDirection: 'row', gap: 10 },
  buttonsStacked: { flexDirection: 'column-reverse' },
  half: { flex: 1 },
});
