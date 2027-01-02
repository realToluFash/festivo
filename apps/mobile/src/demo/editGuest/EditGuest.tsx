import { type ReactNode, useEffect, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { backToField } from '../../components/backToField.ts';
import { focusChecked } from '../../components/Field.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import type { GuestDraft } from '../addGuest/guestFormRules.ts';
import { discardLine } from '../addGuest/guestFormWords.ts';
import { Ask } from '../addingGuests/AddingGuestsAsk.tsx';
import { CompanionSheet } from '../addingGuests/AddingGuestsCompanion.tsx';
import { CompanionsCard } from '../addingGuests/AddingGuestsCompanions.tsx';
import { ContactCard, PrivateNote, WhoCard } from '../addingGuests/AddingGuestsFormCards.tsx';
import { FormPage } from '../addingGuests/AddingGuestsFormPage.tsx';
import { GroupPicks, LanguagePicks } from '../addingGuests/AddingGuestsFormPicks.tsx';
import {
  type BodyHandle,
  Layer,
  useFormFoot,
  useGutter,
} from '../addingGuests/AddingGuestsLayer.tsx';
import { NeedsCard } from '../addingGuests/AddingGuestsNeeds.tsx';
import { WideButton } from '../addingGuests/AddingGuestsParts.tsx';
import { SpeechProvider, useSpeech } from '../addingGuests/AddingGuestsSpeech.tsx';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { useReturns } from '../addingGuests/useReturns.ts';
import { Helper, Notice } from '../coverEditor/CoverEditorKit.tsx';
import type { SampleEvent } from '../events/EventsSample.ts';
import { Band } from '../guestList/GuestListFrame.tsx';
import type { Guest } from '../guestList/guestListRules.ts';
import { ListSpeech } from '../guestList/GuestListSpeech.tsx';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';
import { Wording } from '../WholeLine.tsx';
import { Compare } from './EditGuestCompare.tsx';
import type { Compared } from './editGuestRules.ts';
import type { EditStart } from './editGuestStates.ts';
import { editSays } from './editGuestWords.ts';
import { type Answer, type EditForm, useEditGuest } from './useEditGuest.ts';

const FORM = 'demo.editGuest';

interface EditProps {
  start: EditStart;
  event: SampleEvent;
  saved: GuestDraft;
  guests: readonly Guest[];
  offlineAsOf: string | null;
  /** Opened by a press, and not what the link opened. */
  arrives: boolean;
  onRetry: () => void;
  onSave: (draft: GuestDraft, base: GuestDraft) => Answer;
  onClose: () => void;
}

/** Edit guest, over the guest's page. */
export function EditGuest({ language, ...props }: EditProps & { language: Language }) {
  return (
    <SpeechProvider language={language}>
      <ListSpeech language={language}>
        <Edit {...props} />
      </ListSpeech>
    </SpeechProvider>
  );
}

function Edit(props: EditProps) {
  const form = useEditGuest(props);
  const { over, companion } = form;
  const picking = over === 'group' || over === 'language';
  const { title, onFrom } = useReturns(over != null || companion != null);
  useSystemBack(true, form.back);
  const ask =
    over == null || over === 'leaving' || picking ? null : (
      <EditAsk form={form} over={over} onFrom={onFrom} />
    );
  const fields = { ...form, left: form.leftField };

  return (
    <>
      <EditSheet
        {...props}
        form={form}
        covered={picking || companion != null}
        ask={companion == null ? ask : null}
        title={title}
        onFrom={onFrom}
      />
      {companion != null && <CompanionSheet form={fields} edit={companion.edit} ask={ask} />}
      {over === 'group' && <GroupPicks form={fields} />}
      {over === 'language' && <LanguagePicks form={fields} />}
    </>
  );
}

function EditSheet({
  form,
  title,
  onFrom,
  ask,
  covered,
  event,
  offlineAsOf,
  arrives,
  onRetry,
}: EditProps & {
  form: EditForm;
  ask: ReactNode;
  covered: boolean;
  title: ReturnType<typeof useReturns>['title'];
  onFrom: (from: ScreenReaderTarget | null) => void;
}) {
  const { t } = useSpeech();
  const beside = useShellLayout() === 'landscape';
  const side = useGutter().paddingHorizontal;
  const foot = useFormFoot();
  const { draft, marked, start, sending, answer, outcome } = form;
  const fields = { ...form, left: form.leftField };
  const body = useRef<BodyHandle>(null);
  const head = useRef<ViewInstance>(null);
  const needs = useRef<ViewInstance>(null);
  const opensAt = useRef(start.card);

  useEffect(() => {
    if (answer?.was == null) return;
    if (head.current == null) body.current?.toRow(0, false);
    else body.current?.land([head.current], head.current);
  }, [answer]);
  useEffect(() => {
    if (start.cursor == null) return undefined;
    const field = marked.refs[start.cursor];
    const settled = setTimeout(() => focusChecked(field), SETTLED_MS);

    return () => clearTimeout(settled);
  }, [start.cursor, marked.refs]);

  const under = (field: Compared) =>
    form.conflicts.some((one) => one.field === field) ? (
      <Compare form={form} field={field} />
    ) : null;

  return (
    <Layer
      size="form"
      covered={covered}
      arrives={arrives}
      onEscape={form.cancel}
      ask={ask}
      testID={FORM}
    >
      <FormPage
        title={t('guestList.editGuest')}
        titleRef={title}
        headRef={head}
        event={event}
        onCancel={form.cancel}
        waits={sending}
        verb={{
          label: t('guestList.save'),
          busyLabel: sending ? t('guestList.saving') : undefined,
          off: form.left > 0,
          onPress: form.save,
          testID: `${FORM}.save`,
        }}
        marked={marked}
        handle={body}
        foot={foot}
        band={
          offlineAsOf != null && (
            <Band asOf={offlineAsOf} side={side} onRetry={onRetry} testID={`${FORM}.offline`} />
          )
        }
        testID={FORM}
      >
        {(outcome === 'offline' || outcome === 'notSaved') && (
          <NotSaved outcome={outcome} answer={answer} />
        )}
        {form.changed && <ChangedNotice form={form} />}
        <View
          style={[beside ? styles.columns : styles.stack, sending && styles.dimmed]}
          pointerEvents={sending ? 'none' : 'auto'}
          testID={`${FORM}.cards`}
        >
          <View style={[styles.cards, beside ? styles.half : styles.whole]}>
            <WhoCard form={fields} onFrom={onFrom} under={under} adds={false} />
            <ContactCard
              form={fields}
              onFrom={onFrom}
              under={under}
              numberHelp={t('guestList.keepsLink')}
            />
          </View>
          <View style={[styles.cards, beside ? styles.half : styles.whole]}>
            <View
              ref={needs}
              onLayout={() => {
                if (opensAt.current != null) body.current?.land([needs.current], needs.current);
                opensAt.current = null;
              }}
            >
              <NeedsCard
                title={t('guestNeeds.needs')}
                needs={draft.needs}
                marked={marked}
                onPressed={(next) => form.pressed({ needs: next })}
                onTyped={(next) => form.typed({ needs: next })}
                onLeft={form.leftField}
                under={under}
                testID={FORM}
              />
            </View>
            <CompanionsCard form={fields} onFrom={onFrom} under={under('companions')} />
            <PrivateNote
              note={draft.needs.note}
              error={marked.lineOf('note')}
              fieldRef={marked.refs.note}
              blockRef={marked.blocks.note}
              cardRef={marked.cards.note}
              onNote={(note) => form.typed({ needs: { ...draft.needs, note } })}
              onLeft={() => form.leftField('note')}
              under={under('note')}
              testID={FORM}
            />
          </View>
        </View>
      </FormPage>
    </Layer>
  );
}

function NotSaved({ outcome, answer }: { outcome: 'offline' | 'notSaved'; answer: unknown }) {
  const { t } = useSpeech();
  const offline = outcome === 'offline';

  return (
    <View style={styles.notSaved}>
      <Notice
        kind="fail"
        words={t(offline ? 'guestList.offlineRefused' : 'guestList.notSaved')}
        whole
        {...(answer === undefined ? {} : { answer })}
        testID={`${FORM}.notSaved`}
      />
      {offline && (
        <View style={styles.detail}>
          <Helper whole>{t('guestList.offlineRefusedLine')}</Helper>
        </View>
      )}
    </View>
  );
}

/** Somebody else saved this guest first. It says what is still to be chosen, and offers one answer for all of it. */
function ChangedNotice({ form }: { form: EditForm }) {
  const { t } = useSpeech();
  const words = useRef<ViewInstance>(null);
  const pressed = useRef(false);
  const { answer, outcome, conflicts, left } = form;
  useEffect(() => {
    if (answer == null || outcome !== 'changed') return undefined;
    const settled = setTimeout(() => moveScreenReaderFocus(words.current), SETTLED_MS);

    return () => clearTimeout(settled);
  }, [answer, outcome]);
  useEffect(() => {
    if (!pressed.current) return undefined;
    pressed.current = false;
    const settled = setTimeout(() => moveScreenReaderFocus(words.current), SETTLED_MS);

    return () => clearTimeout(settled);
  }, [left]);
  const toChoose = left > 0 ? editSays(t, 'left', { count: left }) : null;
  useReadOut(toChoose, { quietAtMount: true });
  const line = conflicts.length === 0 ? 'carried' : left === 0 ? 'allChosen' : 'choose';
  const rest = (side: 'mine' | 'theirs') => () => {
    pressed.current = true;
    form.chooseRest(side);
  };

  return (
    <View style={styles.changed} testID={`${FORM}.changed`}>
      <NoticeCard
        look="sapphire"
        title={left === 0 ? changedTitle(t('guestList.conflict')) : t('guestList.conflict')}
        place={words}
        testID={`${FORM}.changed.notice`}
      />
      <View style={styles.detail}>
        <Helper whole>{editSays(t, line)}</Helper>
      </View>
      {toChoose != null && (
        <>
          <View style={styles.detail}>
            <Wording size={15} line={1.35} weight="semibold" figures accessible>
              {toChoose}
            </Wording>
          </View>
          <View style={styles.both}>
            <WideButton
              label={t('guestList.useTheirs')}
              kind="tint"
              onPress={rest('theirs')}
              style={styles.each}
              testID={`${FORM}.useTheirs`}
            />
            <WideButton
              label={t('guestList.keepMine')}
              kind="tint"
              onPress={rest('mine')}
              style={styles.each}
              testID={`${FORM}.keepMine`}
            />
          </View>
        </>
      )}
    </View>
  );
}

/** The app’s sentence without its second, which shows a version that is not there once nothing is left to choose. */
function changedTitle(words: string): string {
  return /^.*?[.](?=\s|$)/u.exec(words)?.[0] ?? words;
}

function EditAsk({
  form,
  over,
  onFrom,
}: {
  form: EditForm;
  over: 'duplicate' | 'discard' | 'companionDiscard';
  onFrom: (from: ScreenReaderTarget | null) => void;
}) {
  const { t } = useSpeech();
  const width = useShellLayout() === 'phone' ? 313 : 360;
  const ask = `${FORM}.ask`;

  if (over === 'duplicate')
    return (
      <Ask
        title={t('guestList.duplicate', { name: form.draft.fullName.trim() })}
        line={t('guestList.duplicateLine')}
        keep={{
          label: t('guestList.changeName'),
          onPress: () => {
            onFrom(form.marked.refs.fullName.current);
            form.close();
            backToField(form.marked.refs.fullName);
          },
          testID: `${ask}.change`,
        }}
        other={{
          label: t('guestList.saveAnyway'),
          onPress: form.saveAnyway,
          testID: `${ask}.anyway`,
        }}
        width={width}
        testID={ask}
      />
    );

  return (
    <Ask
      title={t('guestList.discardTitle')}
      line={discardLine(
        t,
        over === 'discard' ? form.firstName : (form.companion?.first.name ?? ''),
      )}
      keep={{ label: t('guestList.keepEditing'), onPress: form.close, testID: `${ask}.keep` }}
      other={{
        label: t('guestList.discard'),
        onPress: over === 'discard' ? form.leave : form.dropCompanion,
        testID: `${ask}.discard`,
      }}
      width={width}
      testID={ask}
    />
  );
}

const styles = StyleSheet.create({
  cards: { gap: 16 },
  stack: { flexDirection: 'column', alignItems: 'stretch', gap: 16 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  whole: { flexGrow: 0, width: '100%' },
  half: { flexGrow: 1, width: '48%' },
  dimmed: { opacity: 0.6 },
  notSaved: { gap: 6 },
  changed: { gap: 8 },
  detail: { paddingHorizontal: 4 },
  both: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  each: { flexGrow: 1, flexBasis: 140 },
});
