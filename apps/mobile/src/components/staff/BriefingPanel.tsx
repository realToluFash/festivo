import { ApiError, type MyNight, STAFF_RULES_MAXIMUM, type StaffEntry } from '@soirely/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '../../api.ts';
import { dateLocale } from '../../i18n/index.ts';
import { useFieldRefusal } from '../../kit/fieldRefusal.ts';
import { headingOf, weekdayOf } from '../../kit/myNight.ts';
import {
  keysUpScroll,
  noteBoxTallest,
  sheetRoomAboveKeys,
  sidewaysRulesBox,
} from '../../kit/noteBox.ts';
import { shiftLine } from '../../kit/staffRoster.ts';
import {
  BRIEFING_WORDS,
  countLine,
  fitRules,
  noteOf,
  withShifts,
} from '../../kit/staffBriefing.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { PrimaryButton, QuietButton, SecondaryButton } from '../Buttons.tsx';
import { Field, FieldError } from '../Field.tsx';
import { Glyph } from '../Glyph.tsx';
import { useKeyboardTopAhead } from '../keyboardWatch.ts';
import { ListPicker } from '../ListPicker.tsx';
import { NoteBox } from '../EventEdits.tsx';
import { BoxField } from '../MomentPick.tsx';
import { Card, Shift, YourLead } from '../MyNightScreen.tsx';
import { readOut } from '../ReadOut.tsx';
import { SHEET_GRABBER_STRIP, SheetActions, SheetScrollView } from '../Sheet.tsx';
import { Skeleton } from '../Skeleton.tsx';
import { Text } from '../Text.tsx';
import { BriefMark } from './BriefingCard.tsx';
import {
  type BriefingCopy,
  CopiedTrail,
  CopyActs,
  CopyOutcomeLines,
  copyTrail,
  offersCopy,
} from './BriefingCopy.tsx';

export type BriefingSide =
  { kind: 'copy' } | { kind: 'rules'; editing: boolean } | { kind: 'preview'; id: string };

function say(words: string): void {
  readOut(words, { interrupts: true });
}

/** The briefing's panel (sc-95654): docked beside the roster on a tablet on its side, a centred dialog upright, and on a phone a bottom sheet whose whole content, heading and all, scrolls (sc-138190). One body for each. */
export function BriefingPanel({
  eventId,
  side,
  people,
  rules,
  acts,
  onSide,
  copying,
  onRules,
  onClose,
  docked,
  phone,
}: {
  eventId: string;
  side: BriefingSide;
  people: readonly StaffEntry[];
  rules: string | null;
  /** staff.manage, on an event not yet finished. */
  acts: boolean;
  onSide: (side: BriefingSide) => void;
  /** Copy link's state, shared with the roster's changed rows. */
  copying: BriefingCopy;
  onRules: (rules: string | null) => void;
  onClose: () => void;
  /** Beside the roster, the panel fills the frame; upright it sizes to its content. */
  docked: boolean;
  phone: boolean;
}) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const room = sheetRoomAboveKeys(useKeyboardTopAhead(), insets.top);
  const { width, height } = useLayout();
  const sideways = phone && width > height && side.kind === 'rules' && side.editing && room != null;
  const [frame, setFrame] = useState<number | null>(null);
  const [reveal, setReveal] = useState<{ y: number; jump: boolean } | null>(null);
  const revealAt = useCallback((y: number, jump = false) => setReveal({ y, jump }), []);
  const title =
    side.kind === 'copy'
      ? t('briefing.copyTitle')
      : side.kind === 'rules'
        ? t('briefing.rules')
        : t('briefing.previewAs');

  const top = (
    <View style={styles.top}>
      <View style={styles.shrink}>
        <Text size={12} weight="semibold" style={styles.eyebrow}>
          {t('briefing.card').toLocaleUpperCase(i18n.language)}
        </Text>
        <Text size={tokens.typeTitleSection.size} weight="bold" accessibilityRole="header">
          {title}
        </Text>
      </View>
      <QuietButton label={t('briefing.close')} onPress={onClose} testID="briefing.close" />
    </View>
  );
  const body = (
    <>
      {side.kind === 'copy' && (
        <CopyList people={people} acts={acts} state={copying} onClose={onClose} phone={phone} />
      )}
      {side.kind === 'rules' && (
        <Rules
          eventId={eventId}
          rules={rules ?? ''}
          editing={side.editing}
          acts={acts}
          phone={phone}
          room={room}
          sideways={sideways}
          frame={frame}
          onReveal={revealAt}
          onEdit={(editing) => onSide({ kind: 'rules', editing })}
          onRules={onRules}
        />
      )}
      {side.kind === 'preview' && (
        <Preview
          eventId={eventId}
          people={people}
          id={side.id}
          onPick={(id) => onSide({ kind: 'preview', id })}
        />
      )}
    </>
  );

  if (phone)
    return (
      <SheetScrollView
        holdsHeading
        reveal={reveal}
        onLayout={(event) => setFrame(event.nativeEvent.layout.height)}
        style={styles.shrink}
        contentContainerStyle={[styles.phoneBody, sideways && styles.phoneBodyTight]}
        testID="briefing.panel"
      >
        {!sideways && top}
        {body}
      </SheetScrollView>
    );

  return (
    <View style={[styles.panel, docked && styles.panelDocked]} testID="briefing.panel">
      {top}
      <ScrollView contentContainerStyle={styles.body}>{body}</ScrollView>
    </View>
  );
}

function CopyList({
  people,
  acts,
  state,
  onClose,
  phone,
}: {
  people: readonly StaffEntry[];
  acts: boolean;
  state: BriefingCopy;
  onClose: () => void;
  phone: boolean;
}) {
  const { t } = useTranslation();
  const listed = withShifts(people);

  if (listed.length === 0)
    return (
      <View style={styles.empty} testID="briefing.nobody">
        <Text size={17} weight="semibold" accessibilityRole="header">
          {t('briefing.nobody')}
        </Text>
        <SecondaryButton
          label={t('briefing.giveShift')}
          onPress={onClose}
          testID="briefing.giveShift"
        />
      </View>
    );

  const locale = dateLocale();

  return (
    <View style={styles.list}>
      <Text size={15} style={styles.secondary}>
        {t('briefing.copySub')}
      </Text>
      {state.over && (
        <Text size={15} weight="semibold" style={styles.attention} testID="briefing.over">
          {t('eventEnd.alreadyOver')}
        </Text>
      )}
      {listed.map((one) => {
        const note = noteOf(one, t)?.line;
        const trail = copyTrail(t, one.briefingCopy, locale);
        const line = [one.job?.name, shiftLine(t, one, locale), one.station?.name]
          .filter(Boolean)
          .join(' · ');

        return (
          <View
            key={one.id}
            style={[styles.copyRow, phone ? styles.copyRowPhone : styles.copyRowTablet]}
            testID={`briefing.copy.row.${one.id}`}
          >
            <View style={styles.shrink}>
              <Text size={17} weight="semibold">
                {one.fullName}
              </Text>
              <Text size={15} style={styles.secondary}>
                {line}
              </Text>
              <View style={styles.inline}>
                <BriefMark briefing={one.briefing} />
                <Text size={14} weight="semibold" style={styles.shrink}>
                  {[t(BRIEFING_WORDS[one.briefing]), note].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {trail != null && <CopiedTrail trail={trail} />}
              <CopyOutcomeLines one={one} state={state} />
            </View>
            {offersCopy(one, acts, state) && (
              <CopyActs
                one={one}
                state={state}
                copyTestID={`briefing.copy.${one.id}`}
                markTestID={`briefing.mark.${one.id}`}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

function Rules({
  eventId,
  rules,
  editing,
  acts,
  phone,
  room,
  sideways,
  frame,
  onReveal,
  onEdit,
  onRules,
}: {
  eventId: string;
  rules: string;
  editing: boolean;
  acts: boolean;
  phone: boolean;
  /** How tall the phone's sheet shows, the keys' share taken off. */
  room: number | null;
  /** On a phone on its side with the keys up, the count and the buttons sit beside the box. */
  sideways: boolean;
  /** How tall the phone's sheet's scroll is. */
  frame?: number | null;
  /** Scrolls the phone's sheet to a point in its content, at once with `jump`. */
  onReveal?: (y: number, jump?: boolean) => void;
  onEdit: (editing: boolean) => void;
  onRules: (rules: string | null) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(rules);
  const [cut, setCut] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const [wrong, setWrong] = useState<string | null>(null);
  const [boxTop, setBoxTop] = useState(0);
  const was = useRef(editing);
  const feet = useRef<{ list: number; box: number; actions: number } | null>(null);
  const [keysCame, setKeysCame] = useState(0);
  const revealed = useRef(0);
  const keysUp = room != null;
  const [wereUp, setWereUp] = useState(keysUp);
  if (keysUp !== wereUp) {
    setWereUp(keysUp);
    if (keysUp) setKeysCame((came) => came + 1);
  }

  useEffect(() => {
    const owed = keysCame !== revealed.current && keysUp && phone && editing;
    if (!owed || frame == null || onReveal == null) return;
    // The sheet and the box take their keys-up sizes in the same pass; their layouts land a frame later.
    const settled = setTimeout(() => {
      const at = feet.current;
      if (at == null) return;
      revealed.current = keysCame;
      onReveal(
        keysUpScroll({ frame, boxFoot: at.list + at.box, actionsFoot: at.list + at.actions }),
      );
    }, 50);

    return () => clearTimeout(settled);
  }, [keysCame, keysUp, phone, editing, frame, onReveal]);

  function measured(part: 'list' | 'box' | 'actions', foot: number): void {
    feet.current = { list: 0, box: 0, actions: 0, ...feet.current, [part]: foot };
  }

  useEffect(() => {
    if (editing && !was.current) {
      setDraft(rules);
      setCut(false);
      setWrong(null);
    }
    was.current = editing;
  }, [editing, rules]);

  function typed(next: string): void {
    const fitted = fitRules(draft, next);
    setDraft(fitted.text);
    setCut(fitted.cut);
    if (sideways) setWrong(null);
    if (fitted.cut) say(t('briefing.cut', { max: STAFF_RULES_MAXIMUM }));
  }

  // The rules replace the box, and the offset the keys left would hide Saved above them.
  function leave(): void {
    onEdit(false);
    onReveal?.(0, true);
  }

  async function save(): Promise<void> {
    if (saving) return;
    setSaving(true);
    setWrong(null);
    try {
      onRules(await api.saveHouseRules(eventId, draft));
      setSaved(true);
      setCut(false);
      leave();
      say(t('briefing.saved'));
    } catch (error) {
      const field =
        error instanceof ApiError && error.code === 'validation_failed'
          ? error.fieldErrors().rules
          : undefined;
      setWrong(field ?? t('briefing.notSaved'));
      reportRefusal();
    } finally {
      setSaving(false);
    }
  }

  const count = countLine(draft, t);
  const atLimit = count?.limit === true;
  useEffect(() => {
    if (atLimit) say(t('briefing.atLimit', { max: STAFF_RULES_MAXIMUM }));
  }, [atLimit, t]);

  if (!editing)
    return (
      <View style={styles.list} testID="briefing.rules.view">
        {saved && (
          <View style={styles.saved} testID="briefing.rules.saved">
            <Glyph name="tick" size={16} ink={tokens.colorAccentText} weight={2.6} />
            <Text size={15} weight="semibold" style={[styles.accent, styles.shrink]}>
              {t('briefing.saved')}
            </Text>
          </View>
        )}
        {rules === '' && (
          <Text size={17} weight="semibold" testID="briefing.rules.none">
            {t('briefing.rulesNone')}
          </Text>
        )}
        <Text size={15} style={styles.secondary}>
          {t('briefing.rulesWhere')}
        </Text>
        {rules !== '' && (
          <Text size={17} testID="briefing.rules.text">
            {rules}
          </Text>
        )}
        {acts && (
          <SecondaryButton
            label={t('briefing.editRules')}
            onPress={() => {
              setSaved(false);
              onEdit(true);
            }}
            testID="briefing.rules.edit"
          />
        )}
      </View>
    );

  const wrongAside = sideways ? wrong : null;
  const cutShown = cut && wrongAside == null;
  const countShown = wrongAside == null && !(sideways && cut) ? count : null;
  const box = phone ? (
    <NoteBox
      value={draft}
      wrong={wrong != null}
      onChangeText={typed}
      submitting={saving}
      onLayout={(event) => setBoxTop(event.nativeEvent.layout.y)}
      tallest={
        sideways && room != null
          ? sidewaysRulesBox(room, SHEET_GRABBER_STRIP, tokens.spaceSm, boxTop)
          : noteBoxTallest(room)
      }
      accessibilityLabel={t('briefing.rules')}
      testID="briefing.rules.box"
    />
  ) : (
    <BoxField
      value={draft}
      wrong={wrong != null}
      onChangeText={typed}
      submitting={saving}
      multiline
      accessibilityLabel={t('briefing.rules')}
      testID="briefing.rules.box"
    />
  );
  const cancel = (
    <QuietButton label={t('briefing.cancel')} onPress={leave} testID="briefing.rules.cancel" />
  );
  const confirm = (
    <PrimaryButton
      label={t('briefing.save')}
      busy={saving}
      onPress={() => void save()}
      testID="briefing.rules.save"
    />
  );

  return (
    <View
      style={[styles.list, sideways && styles.sideways]}
      onLayout={(event) => measured('list', event.nativeEvent.layout.y)}
      testID="briefing.rules.editing"
    >
      <View
        style={sideways && styles.grow}
        onLayout={({ nativeEvent: { layout } }) => measured('box', layout.y + layout.height)}
      >
        <Field
          label={t('briefing.rules')}
          error={wrong}
          errorAttempt={errorAttempt}
          errorAside={sideways}
          help={phone && !sideways ? t('briefing.rulesWhere') : undefined}
        >
          {box}
        </Field>
      </View>
      {!phone && (
        <Text size={15} style={styles.secondary}>
          {t('briefing.rulesWhere')}
        </Text>
      )}
      <View
        style={[styles.list, sideways && styles.sidewaysActs]}
        onLayout={({ nativeEvent: { layout } }) => measured('actions', layout.y + layout.height)}
      >
        {wrongAside != null && (
          <View testID="briefing.rules.notSaved">
            <FieldError message={wrongAside} attempt={errorAttempt} />
          </View>
        )}
        {countShown != null && (
          <View style={styles.missed} testID="briefing.rules.count">
            {countShown.limit && <Glyph name="warn" size={16} ink={tokens.colorAttentionText} />}
            <Text
              size={14}
              weight={phone ? 'regular' : 'semibold'}
              style={[countShown.limit ? styles.attention : styles.secondary, styles.shrink]}
            >
              {countShown.words}
            </Text>
          </View>
        )}
        {cutShown && (
          <View style={styles.missed} testID="briefing.rules.cut">
            <Glyph name="warn" size={16} ink={tokens.colorAttentionText} />
            <Text size={14} weight="semibold" style={[styles.attention, styles.shrink]}>
              {t('briefing.cut', { max: STAFF_RULES_MAXIMUM })}
            </Text>
          </View>
        )}
        {phone ? (
          <SheetActions>
            {confirm}
            {cancel}
          </SheetActions>
        ) : (
          <View style={styles.actions}>
            {cancel}
            {confirm}
          </View>
        )}
      </View>
    </View>
  );
}

type Previewed = { key: string; kind: 'shown'; night: MyNight } | { key: string; kind: 'failed' };

function Preview({
  eventId,
  people,
  id,
  onPick,
}: {
  eventId: string;
  people: readonly StaffEntry[];
  id: string;
  onPick: (id: string) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const one = people.find((person) => person.id === id) ?? people[0];
  const [answered, setAnswered] = useState<Previewed | null>(null);
  const [round, setRound] = useState(0);
  const oneId = one?.id;
  const key = `${oneId}:${round}`;
  const shown = answered?.key === key ? answered : null;

  useEffect(() => {
    if (oneId == null) return undefined;
    let current = true;
    api.previewStaffNight(eventId, oneId).then(
      (night) => current && setAnswered({ key, kind: 'shown', night }),
      () => current && setAnswered({ key, kind: 'failed' }),
    );

    return () => {
      current = false;
    };
  }, [eventId, key, oneId]);

  if (one == null) return null;

  return (
    <View style={styles.list} testID="briefing.preview.panel">
      <Field label={t('briefing.previewWho')}>
        <ListPicker
          label={t('briefing.previewWho')}
          searchLabel={t('briefing.previewSearch')}
          choices={people.map((person) => ({ code: person.id, name: person.fullName }))}
          value={one.id}
          onChange={onPick}
          testID="briefing.preview.who"
        />
      </Field>
      <View style={styles.banner}>
        <Glyph name="eye" size={16} ink={tokens.colorAttentionText} />
        <Text size={14} weight="semibold" style={[styles.attention, styles.shrink]}>
          {t('briefing.previewBanner')}
        </Text>
      </View>
      {shown == null && (
        <Skeleton shape="rows" rowHeight={64} rows={2} words={t('briefing.previewLoading')} />
      )}
      {shown?.kind === 'failed' && (
        <View style={styles.list}>
          <View style={styles.missed}>
            <Glyph name="alert" size={16} ink={tokens.colorBrokenText} />
            <Text size={15} weight="semibold" style={styles.broken}>
              {t('staffLink.notIssued')}
            </Text>
          </View>
          <SecondaryButton
            label={t('staffRoster.tryAgain')}
            onPress={() => setRound((n) => n + 1)}
            testID="briefing.preview.retry"
          />
        </View>
      )}
      {shown?.kind === 'shown' && (
        <View style={styles.phone} testID="briefing.preview.page">
          {shown.night.shift == null ? (
            <Text size={17} weight="semibold">
              {t('briefing.previewNoShift', {
                day: weekdayOf(shown.night.doorsAt, locale),
              })}
            </Text>
          ) : (
            <>
              <Text size={20} weight="bold">
                {`${t('myNight.onTonight')} ${headingOf(shown.night)}`}
              </Text>
              <Shift night={shown.night} shift={shown.night.shift} />
              <Card title={t('myNight.yourLead')}>
                <YourLead lead={shown.night.lead} callable={false} />
              </Card>
            </>
          )}
          {shown.night.rules != null && (
            <Card title={t('myNight.beforeYouStart')}>
              <Text size={17}>{shown.night.rules}</Text>
            </Card>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flexShrink: 1,
    minHeight: 0,
    backgroundColor: tokens.colorCard,
    gap: tokens.spaceMd,
  },
  panelDocked: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  eyebrow: { color: tokens.colorInkSecondary, letterSpacing: 1 },
  body: { gap: tokens.spaceLg, paddingBottom: tokens.spaceXl },
  phoneBodyTight: { paddingVertical: tokens.spaceSm },
  phoneBody: {
    gap: tokens.spaceLg,
    paddingVertical: tokens.space3xl,
    paddingHorizontal: tokens.spaceXl,
  },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttentionText },
  accent: { color: tokens.colorAccentText },
  broken: { color: tokens.colorBrokenText, flexShrink: 1 },
  shrink: { flexShrink: 1 },
  list: { gap: tokens.spaceMd },
  sideways: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXl },
  sidewaysActs: { flexBasis: 280, flexShrink: 1, gap: tokens.spaceSm },
  grow: { flex: 1, minWidth: 0 },
  empty: { gap: tokens.spaceMd, alignItems: 'flex-start' },
  copyRow: { gap: tokens.spaceMd, borderColor: tokens.colorBorder },
  copyRowPhone: { paddingTop: tokens.spaceMd, borderTopWidth: 1 },
  copyRowTablet: {
    paddingBottom: tokens.spaceMd,
    borderBottomWidth: 1,
  },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm, alignItems: 'center' },
  missed: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceXs,
  },
  held: { gap: tokens.spaceSm },
  saved: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorAttentionTint,
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: tokens.spaceMd },
  phone: {
    width: '100%',
    maxWidth: 390,
    alignSelf: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardLarge,
    backgroundColor: tokens.colorPage,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
});
