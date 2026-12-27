import { type ReactNode, type RefObject, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { Sheet, SheetScrollView } from '../../components/Sheet.tsx';
import { FocusedScreen } from '../../components/SummaryOverlays.tsx';
import { tokens } from '../../theme/tokens.ts';
import { useArrival } from '../addingGuests/AddingGuestsLayer.tsx';
import { PillWords, WideButton } from '../addingGuests/AddingGuestsParts.tsx';
import { FieldBox, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { WhatsAppMark } from './GuestPageParts.tsx';
import { useSpeech } from './GuestPageSpeech.tsx';
import { story } from './guestPageWords.ts';

type Opener = RefObject<ScreenReaderTarget | null>;
const SECONDARY = tokens.colorInkSecondary;

export function ReplaceAsk({
  name,
  sending,
  onKeep,
  onReplace,
}: {
  name: string;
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
          <Words
            ref={heading}
            size={20}
            line={1.25}
            weight="bold"
            tracking={-0.01}
            accessible
            accessibilityRole="header"
          >
            {t('guestList.replaceTitle', { name })}
          </Words>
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
  event: string;
  email: boolean;
  whatsApp: boolean;
  sending: boolean;
  opener: Opener;
  onSend: () => void;
  onClose: () => void;
}) {
  const { t } = useSpeech();
  const phone = useShellLayout() === 'phone';
  const [note, setNote] = useState('');
  const mark = useMarkSize(15);
  const title = t('tellGuests.tellName', { name });
  const parts = (
    <>
      <View style={styles.block}>
        <Words size={14} weight="semibold">
          {t('tellGuests.sentBy')}
        </Words>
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
        <Words size={14} weight="semibold">
          {t('tellGuests.message')}
        </Words>
        <View style={styles.message} testID="demo.guestPage.tell.message">
          <Words size={15} line={1.45} accessible>
            {story(t, 'newLink', { event })}
          </Words>
        </View>
        <Words size={14} line={1.45} ink={SECONDARY} accessible>
          {t('tellGuests.eachLanguage')}
        </Words>
      </View>
      <FieldBox>
        <View style={styles.block}>
          <Words size={14} weight="semibold">
            {t('tellGuests.noteForGuests')}
          </Words>
          <TextField
            value={note}
            onChangeText={setNote}
            multiline
            style={styles.note}
            accessibilityLabel={t('tellGuests.noteForGuests')}
            accessibilityHint={t('tellGuests.noteHint')}
            testID="demo.guestPage.tell.note"
          />
          <Words size={14} line={1.45} ink={SECONDARY}>
            {t('tellGuests.noteHint')}
          </Words>
        </View>
      </FieldBox>
    </>
  );

  if (!phone)
    return (
      <FocusedScreen
        open={open}
        title={title}
        cancelLabel={t('tellGuests.notNow')}
        verb={{
          label: t('tellGuests.send'),
          on: !sending,
          busy: sending,
          onPress: onSend,
          testID: 'demo.guestPage.tell.send',
        }}
        waits={sending}
        onCancel={onClose}
        cancelTestID="demo.guestPage.tell.notNow"
        opener={opener}
        gap={14}
        testID="demo.guestPage.tell"
      >
        {parts}
      </FocusedScreen>
    );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      held={sending}
      opener={opener}
      testID="demo.guestPage.tell"
    >
      <SheetScrollView contentContainerStyle={styles.sheet}>
        <Words size={22} line={1.2} weight="bold" accessible accessibilityRole="header">
          {title}
        </Words>
        {parts}
        <WideButton
          label={t('tellGuests.send')}
          kind="main"
          sending={sending}
          onPress={onSend}
          testID="demo.guestPage.tell.send"
        />
        <WideButton
          label={t('tellGuests.notNow')}
          kind="tint"
          disabled={sending}
          onPress={onClose}
          testID="demo.guestPage.tell.notNow"
        />
      </SheetScrollView>
    </Sheet>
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

export function MessageSheet({
  open,
  name,
  opener,
  onClose,
}: {
  open: boolean;
  name: string;
  opener: Opener;
  onClose: () => void;
}) {
  const { t } = useSpeech();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const tick = useMarkSize(16);

  return (
    <Sheet open={open} onClose={onClose} opener={opener} testID="demo.guestPage.message">
      <SheetScrollView contentContainerStyle={styles.sheet}>
        <Words size={22} line={1.2} weight="bold" accessible accessibilityRole="header">
          {t('eventMessages.newMessage')}
        </Words>
        <View style={styles.block}>
          <Words size={14} weight="semibold">
            {t('eventMessages.to')}
          </Words>
          <View
            style={[styles.pill, styles.pillOn]}
            accessible
            accessibilityLabel={name}
            accessibilityState={{ selected: true }}
            testID="demo.guestPage.message.to"
          >
            <Glyph name="tick" size={tick} ink={tokens.colorAccent} weight={2.6} />
            <PillWords size={15} weight="semibold" ink={tokens.colorAccent} style={styles.shrink}>
              {name}
            </PillWords>
          </View>
        </View>
        {(
          [
            ['subject', subject, setSubject],
            ['message', message, setMessage],
          ] as const
        ).map(([key, value, onChange]) => (
          <FieldBox key={key}>
            <View style={styles.block}>
              <Words size={14} weight="semibold">
                {t(`eventMessages.${key}`)}
              </Words>
              <TextField
                value={value}
                onChangeText={onChange}
                multiline={key === 'message'}
                style={key === 'message' ? styles.tall : styles.box}
                accessibilityLabel={t(`eventMessages.${key}`)}
                testID={`demo.guestPage.message.${key}`}
              />
            </View>
          </FieldBox>
        ))}
        <WideButton
          label={t('switcher.close')}
          kind="tint"
          onPress={onClose}
          testID="demo.guestPage.message.close"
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
  sheet: { gap: 14, padding: tokens.spaceXxl },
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
  pillOn: { minHeight: 36, borderRadius: 18, backgroundColor: tokens.colorAccentTint },
  message: { padding: 14, borderRadius: 14, backgroundColor: tokens.colorInset },
  note: { minHeight: 52, maxHeight: 120 },
  box: { minHeight: 48 },
  tall: { minHeight: 112, textAlignVertical: 'top' },
});
