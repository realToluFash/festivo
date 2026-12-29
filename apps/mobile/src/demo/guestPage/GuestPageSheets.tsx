import { type ReactNode, type Ref, type RefObject, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useKeysUp } from '../../components/keyboardWatch.ts';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { Sheet, SheetScrollView } from '../../components/Sheet.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { WideButton } from '../addingGuests/AddingGuestsParts.tsx';
import { FieldBox, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import type { SampleEvent } from '../events/EventsSample.ts';
import { useArrival } from '../layerHooks.ts';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import { PillWords, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { LayerBody, useKeysAtFoot, useWholeWindow } from '../writeToGuests/WriteLayer.tsx';
import { WhatsAppMark } from './GuestPageParts.tsx';
import { useSpeech } from './GuestPageSpeech.tsx';
import { story } from './guestPageWords.ts';

type Opener = RefObject<ScreenReaderTarget | null>;
const SECONDARY = tokens.colorInkSecondary;
/** What stays in sight of the page over Tell, on a phone. */
const OVER_TELL = 51;

/** What a sheet asks, under the event it is about and read before it. An iPad on its side names the event in its sidebar. */
function Asked({
  title,
  size,
  event,
  heading,
  testID,
}: {
  title: string;
  size: number;
  event: SampleEvent;
  heading?: Ref<TextHandle>;
  testID: string;
}) {
  const { language } = useSpeech();
  const named = useShellLayout() !== 'landscape';
  const ids = { title: `${testID}.titled`, event: `${testID}.named` };

  return (
    <View
      experimental_accessibilityOrder={named ? [ids.title, ids.event] : undefined}
      style={styles.asked}
    >
      {named && (
        <View nativeID={ids.event}>
          <EventNamed event={event} language={language} testID={`${testID}.event`} />
        </View>
      )}
      <View nativeID={ids.title}>
        <Words
          {...(heading != null && { ref: heading })}
          size={size}
          line={1.25}
          weight="bold"
          tracking={-0.01}
          accessible
          accessibilityRole="header"
        >
          {title}
        </Words>
      </View>
    </View>
  );
}

export function ReplaceAsk({
  name,
  event,
  sending,
  onKeep,
  onReplace,
}: {
  name: string;
  event: SampleEvent;
  sending: boolean;
  onKeep: () => void;
  onReplace: () => void;
}) {
  const { t } = useSpeech();
  const heading = useArrival(false);
  const stacked = useStacked();

  return (
    <View style={[StyleSheet.absoluteFill, styles.scrim]}>
      <View
        style={styles.dialog}
        accessibilityViewIsModal
        onAccessibilityEscape={onKeep}
        testID="demo.guestPage.replace"
      >
        <ScrollView bounces={false} contentContainerStyle={styles.inside}>
          <Asked
            title={t('guestList.replaceTitle', { name })}
            size={20}
            event={event}
            heading={heading}
            testID="demo.guestPage.replace"
          />
          <Words size={15} line={1.45} ink={SECONDARY} accessible>
            {t('guestList.replaceLine')}
          </Words>
          <View style={[styles.actions, stacked && styles.actionsStacked]}>
            <View style={!stacked && styles.half}>
              <WideButton
                label={t('guestList.keepIt')}
                kind="tint"
                disabled={sending}
                onPress={onKeep}
                testID="demo.guestPage.replace.keep"
              />
            </View>
            <View style={!stacked && styles.half}>
              <WideButton
                label={t('guestList.replace')}
                kind="main"
                sending={sending}
                onPress={onReplace}
                testID="demo.guestPage.replace.yes"
              />
            </View>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

export function TellSheet({
  open,
  name,
  event,
  email,
  whatsApp,
  sending,
  opener,
  onSend,
  onClose,
}: {
  open: boolean;
  name: string;
  event: SampleEvent;
  email: boolean;
  whatsApp: boolean;
  sending: boolean;
  opener: Opener;
  onSend: () => void;
  onClose: () => void;
}) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const phone = useShellLayout() === 'phone';
  const keysUp = useKeysUp();
  const mark = useMarkSize(15);
  const [note, setNote] = useState('');
  const { top, bottom } = useSafeAreaInsets();
  const keys = useKeysAtFoot();
  const tall = useWholeWindow().height - top - OVER_TELL - Math.max(keys, bottom);
  const over = stacked || (phone && !keysUp);
  const label = story(t, 'noteFor', { name });
  const help = story(t, 'noteHelp');

  const head = (
    <View style={[styles.tellHead, phone && styles.tellHeadUnderHandle, stacked && styles.flush]}>
      <Asked
        title={t('tellGuests.tellName', { name })}
        size={22}
        event={event}
        testID="demo.guestPage.tell"
      />
    </View>
  );
  const foot = (
    <View
      style={[
        styles.tellFoot,
        !phone && styles.tellFootInCard,
        keysUp && !stacked && styles.tellFootRuled,
        stacked && styles.flush,
        { flexDirection: over ? 'column-reverse' : 'row' },
      ]}
    >
      <View style={!over && styles.half}>
        <WideButton
          label={t('tellGuests.notNow')}
          kind="tint"
          disabled={sending}
          onPress={onClose}
          testID="demo.guestPage.tell.notNow"
        />
      </View>
      <View style={!over && styles.half}>
        <WideButton
          label={t('tellGuests.send')}
          kind="main"
          sending={sending}
          onPress={onSend}
          testID="demo.guestPage.tell.send"
        />
      </View>
    </View>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      scrimLabel={t('tellGuests.notNow')}
      held={sending}
      opener={opener}
      testID="demo.guestPage.tell"
    >
      <View style={[styles.shrinks, phone && { height: tall }]}>
        {!stacked && head}
        <LayerBody foot={14} hugs={!phone} testID="demo.guestPage.tell.body">
          <View style={styles.tellBody}>
            {stacked && head}
            <View style={styles.block}>
              <Label>{t('tellGuests.sentBy')}</Label>
              <View style={styles.pills}>
                {email && (
                  <Sent words={t('tellGuests.chipEmail', { count: 1 })}>
                    <Glyph name="mail" size={mark} ink={tokens.colorInk} weight={2.2} />
                  </Sent>
                )}
                {whatsApp && (
                  <Sent words={t('tellGuests.chipWhatsApp', { count: 1 })}>
                    <WhatsAppMark size={mark} ink={tokens.colorInk} />
                  </Sent>
                )}
              </View>
            </View>
            <View style={styles.block}>
              <Label>{t('tellGuests.message')}</Label>
              <View style={styles.message} testID="demo.guestPage.tell.message">
                <Words size={15} line={1.45} accessible>
                  {story(t, 'newLink', { event: event.name })}
                </Words>
              </View>
              <Words size={13} line={1.4} ink={SECONDARY} accessible>
                {story(t, 'ownLanguage')}
              </Words>
            </View>
            <FieldBox>
              <View style={styles.block}>
                <Label>{label}</Label>
                <Words size={13} line={1.4} ink={SECONDARY} accessible>
                  {help}
                </Words>
                <TextField
                  value={note}
                  onChangeText={setNote}
                  multiline
                  style={styles.note}
                  accessibilityLabel={label}
                  accessibilityHint={help}
                  testID="demo.guestPage.tell.note"
                />
              </View>
            </FieldBox>
            {stacked && foot}
          </View>
        </LayerBody>
        {!stacked && foot}
      </View>
    </Sheet>
  );
}

function Label({ children }: { children: string }) {
  return (
    <Words size={15} weight="bold">
      {children}
    </Words>
  );
}

function Sent({ words, children }: { words: string; children: ReactNode }) {
  return (
    <View style={styles.pill} accessible accessibilityLabel={words}>
      {children}
      <PillWords size={13.5} weight="semibold" figures style={styles.shrink}>
        {words}
      </PillWords>
    </View>
  );
}

export function StandInSheet({
  open,
  title,
  opener,
  onClose,
}: {
  open: boolean;
  title: string;
  opener: Opener;
  onClose: () => void;
}) {
  const { t } = useSpeech();

  return (
    <Sheet open={open} onClose={onClose} opener={opener} testID="demo.guestPage.standIn">
      <SheetScrollView contentContainerStyle={styles.sheet}>
        <Words size={22} line={1.2} weight="bold" accessible accessibilityRole="header">
          {title}
        </Words>
        <Words size={15} line={1.45} ink={SECONDARY} accessible>
          {`${title} is not part of this demo. Nothing has changed.`}
        </Words>
        <WideButton
          label={t('switcher.close')}
          kind="tint"
          onPress={onClose}
          testID="demo.guestPage.standIn.close"
        />
      </SheetScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  scrim: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: tokens.spaceXxl,
    backgroundColor: tokens.scrimDialog,
  },
  dialog: {
    width: 320,
    maxWidth: '100%',
    maxHeight: '90%',
    overflow: 'hidden',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  inside: { gap: 6, paddingTop: 20, paddingHorizontal: 20, paddingBottom: 16 },
  actions: { flexDirection: 'row', gap: 10, paddingTop: 10 },
  actionsStacked: { flexDirection: 'column-reverse' },
  half: { flex: 1 },
  asked: { gap: 5 },
  sheet: { gap: 14, padding: tokens.spaceXxl },
  shrinks: { flexShrink: 1, minHeight: 0 },
  tellHead: { paddingTop: 18, paddingHorizontal: tokens.spaceXxl, paddingBottom: 14 },
  tellHeadUnderHandle: { paddingTop: 21 },
  tellBody: { gap: 18, paddingHorizontal: tokens.spaceXxl },
  tellFoot: {
    gap: 10,
    paddingTop: 9,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: 9,
    borderTopWidth: 1,
    borderTopColor: tokens.colorCard,
  },
  flush: { paddingHorizontal: 0, paddingBottom: 0 },
  tellFootInCard: { paddingBottom: 20 },
  tellFootRuled: { borderTopColor: tokens.colorBorder },
  block: { gap: 7 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingLeft: 9,
    paddingRight: 12,
    borderRadius: 16,
    backgroundColor: tokens.colorInset,
  },
  message: { padding: 14, borderRadius: 14, backgroundColor: tokens.colorInset },
  note: { minHeight: 62, maxHeight: 120, marginTop: 5 },
});
