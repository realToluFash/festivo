import { type ReactNode, type RefObject, useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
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
import { type Sent, waits } from '../addGuest/guestFormRules.ts';
import type { FormStart } from '../addGuest/guestFormStates.ts';
import { type GuestForm, useGuestForm } from '../addGuest/useGuestForm.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import type { Guest } from '../guestList/guestListRules.ts';
import type { Reply } from './addingGuestsRules.ts';
import { CompanionSheet } from './AddingGuestsCompanion.tsx';
import { CompanionsCard } from './AddingGuestsCompanions.tsx';
import { FormAsk } from './AddingGuestsFormAsk.tsx';
import { ContactCard, PrivateNote, WaysCard, WhoCard } from './AddingGuestsFormCards.tsx';
import { FormPage } from './AddingGuestsFormPage.tsx';
import { GroupPicks, LanguagePicks } from './AddingGuestsFormPicks.tsx';
import { type BodyHandle, Layer, useFormFoot } from './AddingGuestsLayer.tsx';
import { NeedsCard } from './AddingGuestsNeeds.tsx';
import { NotSaved } from './AddingGuestsNotices.tsx';
import { PhoneEdge, Standing, WhatYouSent } from './AddingGuestsSent.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

const FORM = 'demo.addingGuests.form';
const EDGE = 72;

interface FormProps {
  start: FormStart;
  event: string;
  /** The same event, for the line over the title. The open form covers it in an iPad's sidebar too. */
  named: SampleEvent;
  guests: readonly Guest[];
  /** What a save is answered where the link that opened the form names no answer. */
  unasked: () => Reply;
  /** Access to contacts was refused on an older Android: one person at a time. */
  refused: boolean;
  covered: boolean;
  away: boolean;
  arrives: boolean;
  onAdded: (sent: Sent) => void;
  /** With the save nobody confirmed, where that is what was left. */
  onLeft: (unconfirmed: Sent | null) => void;
  onContacts: () => void;
  onPaste: () => void;
}

/** Add guest, for every demo that opens it. Its rules, states and words are in `addGuest/`. */
export function AddGuestForm(props: FormProps) {
  const { covered, away } = props;
  const form = useGuestForm(props);
  const { over, companion } = form;
  const picking = over === 'group' || over === 'language';
  const { title, onFrom } = useReturns(covered || away || over != null || companion != null);
  useSystemBack(!covered && !away, form.back);
  const ask = over == null || picking ? null : <FormAsk form={form} over={over} onFrom={onFrom} />;

  return (
    <>
      <FormSheet
        {...props}
        form={form}
        covered={covered || picking || companion != null}
        ask={companion == null ? ask : null}
        title={title}
        onFrom={onFrom}
      />
      {companion != null && <CompanionSheet form={form} edit={companion.edit} ask={ask} />}
      {over === 'group' && <GroupPicks form={form} />}
      {over === 'language' && <LanguagePicks form={form} />}
    </>
  );
}

function FormSheet({
  form,
  title,
  onFrom,
  ask,
  named,
  refused,
  covered,
  away,
  arrives,
  onContacts,
  onPaste,
}: FormProps & {
  form: GuestForm;
  ask: ReactNode;
  title: RefObject<TextHandle | null>;
  onFrom: (from: ScreenReaderTarget | null) => void;
}) {
  const { t } = useSpeech();
  const beside = useShellLayout() === 'landscape';
  const insets = useSafeAreaInsets();
  const foot = useFormFoot();
  const { draft, marked, save, start } = form;
  const unanswered =
    save.at === 'checking' || save.at === 'retrying' || save.at === 'unknown' ? save : null;
  const sending = save.at === 'sending';
  const trouble = save.at === 'form' ? save.trouble : null;
  const body = useRef<BodyHandle>(null);
  const head = useRef<ViewInstance>(null);
  const shows = unanswered == null ? trouble : 'sent';
  const showed = useRef(shows);

  useEffect(() => {
    // In one column the event is over the title: from the title on, what the save came to is in sight.
    if (showed.current !== shows && shows != null) {
      if (head.current == null) body.current?.toRow(0, false);
      else body.current?.land([head.current], head.current);
    }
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
      ask={ask}
      testID={FORM}
    >
      <FormPage
        title={t('guestList.addGuest')}
        titleRef={title}
        headRef={head}
        event={named}
        onCancel={form.cancel}
        waits={waits(save)}
        verb={{
          label: t('account.add'),
          busyLabel: sending ? t('contacts.adding') : undefined,
          off: unanswered != null,
          onPress: form.add,
          testID: `${FORM}.add`,
        }}
        marked={marked}
        handle={body}
        foot={unanswered == null ? foot : EDGE + Math.max(insets.bottom, 16)}
        testID={FORM}
      >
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
              <OpensAt on={start.card === 'needs'} body={body}>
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
              </OpensAt>
              <OpensAt on={start.card === 'companions'} body={body}>
                <CompanionsCard form={form} onFrom={onFrom} />
              </OpensAt>
              <PrivateNote
                note={draft.needs.note}
                error={marked.lineOf('note')}
                fieldRef={marked.refs.note}
                blockRef={marked.blocks.note}
                cardRef={marked.cards.note}
                onNote={(note) => form.typed({ needs: { ...draft.needs, note } })}
                onLeft={() => form.left('note')}
                testID={FORM}
              />
            </View>
          </View>
        )}
      </FormPage>
      {unanswered != null && <PhoneEdge tall={EDGE} />}
    </Layer>
  );
}

/** The card the link opens on, brought under the bar the first time it is laid out. */
function OpensAt({
  on,
  body,
  children,
}: {
  on: boolean;
  body: RefObject<BodyHandle | null>;
  children: ReactNode;
}) {
  const card = useRef<ViewInstance>(null);
  const waits = useRef(on);

  return (
    <View
      ref={card}
      onLayout={() => {
        if (waits.current) body.current?.land([card.current], card.current);
        waits.current = false;
      }}
    >
      {children}
    </View>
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
