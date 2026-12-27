import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { focusChecked } from '../../components/Field.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { tokens } from '../../theme/tokens.ts';
import { type Sent, waits } from '../addGuest/guestFormRules.ts';
import type { FormStart } from '../addGuest/guestFormStates.ts';
import { type GuestForm, useGuestForm } from '../addGuest/useGuestForm.ts';
import type { Guest } from '../guestList/guestListRules.ts';
import { CompanionSheet } from './AddingGuestsCompanion.tsx';
import { CompanionsCard } from './AddingGuestsCompanions.tsx';
import { FormAsk } from './AddingGuestsFormAsk.tsx';
import { ContactCard, PrivateNote, WaysCard, WhoCard } from './AddingGuestsFormCards.tsx';
import { BarVerb } from './AddingGuestsFormParts.tsx';
import { GroupPicks, LanguagePicks } from './AddingGuestsFormPicks.tsx';
import { Bar, type BodyHandle, Layer, LayerBody } from './AddingGuestsLayer.tsx';
import { NeedsCard } from './AddingGuestsNeeds.tsx';
import { NotSaved, RefusedNotice } from './AddingGuestsNotices.tsx';
import { PhoneEdge, Standing, WhatYouSent } from './AddingGuestsSent.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

const FORM = 'demo.addingGuests.form';
const EDGE = 72;

interface FormProps {
  start: FormStart;
  event: string;
  guests: readonly Guest[];
  /** Access to contacts was refused on an older Android: one person at a time. */
  refused: boolean;
  covered: boolean;
  away: boolean;
  arrives: boolean;
  onAdded: (sent: Sent) => void;
  onLeft: () => void;
  onContacts: () => void;
  onPaste: () => void;
}

/** Add guest, for every demo that opens it. Its rules, states and words are in `addGuest/`. */
export function AddGuestForm(props: FormProps) {
  const { covered, away } = props;
  const form = useGuestForm(props);
  const { over, companion } = form;
  const under = covered || over != null || companion != null;
  const { title, onFrom } = useReturns(under || away);
  useSystemBack(!covered && !away, form.back);

  return (
    <>
      <FormSheet {...props} form={form} covered={under} title={title} onFrom={onFrom} />
      {companion != null && <CompanionSheet form={form} edit={companion.edit} />}
      {over === 'group' && <GroupPicks form={form} />}
      {over === 'language' && <LanguagePicks form={form} />}
      <FormAsk form={form} onFrom={onFrom} />
    </>
  );
}

function FormSheet({
  form,
  title,
  onFrom,
  refused,
  covered,
  away,
  arrives,
  onContacts,
  onPaste,
}: FormProps & {
  form: GuestForm;
  title: RefObject<TextHandle | null>;
  onFrom: (from: ScreenReaderTarget | null) => void;
}) {
  const { t } = useSpeech();
  const layout = useShellLayout();
  const beside = layout === 'landscape';
  const insets = useSafeAreaInsets();
  const { draft, marked, save, start } = form;
  const unanswered =
    save.at === 'checking' || save.at === 'retrying' || save.at === 'unknown' ? save : null;
  const sending = save.at === 'sending';
  const trouble = save.at === 'form' ? save.trouble : null;
  const body = useRef<BodyHandle>(null);
  const shows = unanswered == null ? trouble : 'sent';
  const showed = useRef(shows);

  useEffect(() => {
    if (showed.current !== shows && shows != null) body.current?.toRow(0, false);
    showed.current = shows;
  }, [shows]);
  useEffect(() => {
    if (start.cursor == null) return undefined;
    const field = marked.refs[start.cursor];
    const settled = setTimeout(() => focusChecked(field), SETTLED_MS);

    return () => clearTimeout(settled);
  }, [start.cursor, marked.refs]);

  return (
    <Layer
      size="form"
      covered={covered}
      away={away}
      arrives={arrives}
      onEscape={form.cancel}
      testID={FORM}
    >
      <Bar
        title={t('guestList.addGuest')}
        titleRef={title}
        onCancel={form.cancel}
        ruled={layout !== 'phone'}
        waits={waits(save)}
        end={
          <BarVerb
            label={t('account.add')}
            busyLabel={sending ? t('contacts.adding') : undefined}
            off={unanswered != null}
            onPress={form.add}
            testID={`${FORM}.add`}
          />
        }
        testID={FORM}
      />
      <RefusedNotice marked={marked} pinned testID={FORM} />
      <LayerBody
        handle={body}
        foot={unanswered == null ? tokens.space5xl : EDGE + Math.max(insets.bottom, 16)}
        testID={`${FORM}.body`}
      >
        <View style={styles.cards}>
          <RefusedNotice marked={marked} testID={FORM} />
          {trouble != null && <NotSaved trouble={trouble} answer={form.answer} />}
          {unanswered != null && <Standing save={unanswered} form={form} />}
          {unanswered != null && <WhatYouSent save={unanswered} />}
          {unanswered == null && (
            <View
              style={[beside ? styles.columns : styles.stack, sending && styles.dimmed]}
              pointerEvents={sending ? 'none' : 'auto'}
              testID={`${FORM}.cards`}
            >
              <View style={[styles.cards, beside ? styles.half : styles.whole]}>
                <WhoCard form={form} onFrom={onFrom} startsTip={start.open === 'tip'} />
                <WaysCard refused={refused} onContacts={onContacts} onPaste={onPaste} />
                <ContactCard form={form} onFrom={onFrom} />
              </View>
              <View style={[styles.cards, beside ? styles.half : styles.whole]}>
                <NeedsCard
                  title={t('guestNeeds.needs')}
                  needs={draft.needs}
                  marked={marked}
                  startsAll={start.open === 'allergens'}
                  onPressed={(needs) => form.pressed({ needs })}
                  onTyped={(needs) => form.typed({ needs })}
                  onLeft={form.left}
                  testID={FORM}
                />
                <CompanionsCard form={form} onFrom={onFrom} />
                <PrivateNote
                  note={draft.needs.note}
                  error={marked.lineOf('note')}
                  fieldRef={marked.refs.note}
                  onNote={(note) => form.typed({ needs: { ...draft.needs, note } })}
                  onLeft={() => form.left('note')}
                  testID={FORM}
                />
              </View>
            </View>
          )}
        </View>
      </LayerBody>
      {unanswered != null && <PhoneEdge tall={EDGE} />}
    </Layer>
  );
}

/** The screen reader goes to the title as the form arrives, and back to what opened a sheet as the sheet goes. */
function useReturns(covered: boolean) {
  const title = useRef<TextHandle>(null);
  const from = useRef<ScreenReaderTarget | null>(null);
  const onFrom = useCallback((view: ScreenReaderTarget | null) => {
    from.current = view;
  }, []);

  useEffect(() => {
    if (covered) return undefined;
    const move = setTimeout(() => {
      moveScreenReaderFocus(from.current ?? title.current);
      from.current = null;
    }, SETTLED_MS);

    return () => clearTimeout(move);
  }, [covered]);

  return { title, onFrom };
}

const styles = StyleSheet.create({
  cards: { gap: 16 },
  stack: { flexDirection: 'column', alignItems: 'stretch', gap: 16 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  whole: { flexGrow: 0, width: '100%' },
  half: { flexGrow: 1, width: '48%' },
  dimmed: { opacity: 0.6 },
});
