import { type RefObject, useContext, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { CountryPicker } from '../../components/CountryPicker.tsx';
import { EventNotice } from '../../components/EventNotice.tsx';
import { Field, TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { PhoneCountryRow } from '../../components/PhoneCountryRow.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { TextAction } from '../../components/Summary.tsx';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { type CheckAnswer, type SaveCheck, afterAnswer, holds } from '../guests/AddCheck.ts';
import { IosPicker, PasteListDemo, usePasteList } from '../guests/GuestAdd.tsx';
import { joinPhone, languageOver } from '../guests/GuestEdit.tsx';
import {
  GW,
  NO_NEEDS,
  NW,
  type Needs,
  type NeedsField,
  WEDDING_GROUPS,
} from '../guests/GuestNeeds.ts';
import { useGroupChoice } from '../guests/GuestNeedsParts.tsx';
import { pickOf } from '../guests/GuestNeedsStart.ts';
import { GREET_AS_MAX, greetAsCount, sameNameAs } from '../guests/GuestsModel.ts';
import { type GuestLanguage, type SampleGuest, languageName } from '../guests/GuestsSample.ts';
import { W, say } from '../guests/GuestsWords.ts';
import type { GoesTo } from '../../components/backToField.ts';
import { TipLine } from '../messages/CopyCutParts.tsx';
import { PROPOSED } from '../pagePattern/pagePatternTokens.ts';
import { RepeatingList } from '../repeatingList/RepeatingList.tsx';
import {
  COMPANIONS_MOST,
  type ListDraft,
  added,
  nextKey,
} from '../repeatingList/repeatingListRules.ts';
import { REQUIRED_WORD } from '../requiredFields/requiredFieldsRules.ts';
import {
  Card,
  CardIcon,
  CompanionSummary,
  Count,
  HeldGuest,
  NeedsChoices,
  PickBox,
  PrivateNote,
  QuickWays,
  Shown,
  spokenNeeds,
} from './AddGuestParts.tsx';
import { AddGuestShell, type PrimaryAsk } from './AddGuestShell.tsx';
import {
  AW,
  type AddGuestState,
  type CompanionDraft,
  type FormField,
  type GuestDraft,
  guestOf,
  holdsChange,
  needsNoted,
  newSubmission,
  problemsOf,
  removalLine,
  rowName,
  spokenName,
  startDraft,
  startList,
} from './addGuestRules.ts';
import {
  type CompanionEdit,
  CompanionSheet,
  RefusedSummary,
  kitOf,
  needsChanged,
} from './CompanionSheet.tsx';
import { RefinedAddGuest } from './refinedAdd.ts';
import { useRefusals } from './useRefusals.ts';

/** How the demo answers Add: the add is saved, the phone is offline before it is sent, or its answer never comes. */
type Link = 'online' | 'offline' | 'lost';
type Asking = 'discard' | 'duplicate' | 'companion' | null;

const CHECKS: Partial<Record<AddGuestState, SaveCheck>> = {
  checking: 'checking',
  unconfirmed: 'unconfirmed',
  noResend: 'unconfirmed',
};

const LINKS: readonly { link: Link; label: string }[] = [
  { link: 'online', label: 'Online: Add saves the guest' },
  { link: 'offline', label: 'Offline: Add is not sent' },
  { link: 'lost', label: 'Answer lost: Add may have been saved' },
];

function startEdit(state: AddGuestState, companions: readonly CompanionDraft[]) {
  const at = state === 'companion' ? 0 : state === 'companionBlank' ? 1 : null;
  const one = at == null ? null : (companions[at] ?? null);

  return one == null ? null : { key: one.key, name: one.name, needs: one.needs };
}

/** sc-190516's Add guest on the demo's Guests: five cards, companions as compact rows with their own sheet, and sc-190497's recovery. */
export function AddGuestForm({
  open,
  fresh,
  guests,
  opener,
  onClose,
  onConfirmed,
  onFromContacts,
  onPasted,
  picking,
  onPicked,
  onPickClose,
}: {
  open: boolean;
  /** Opened again from Guests: blank, whatever state the page opened on. */
  fresh: boolean;
  guests: readonly SampleGuest[];
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  /** The guest is known to be saved: back on Guests, which names them. */
  onConfirmed: (guest: SampleGuest) => void;
  onFromContacts: () => void;
  onPasted: (text: string) => void;
  picking: boolean;
  onPicked: () => void;
  onPickClose: () => void;
}) {
  const opensOn = useContext(RefinedAddGuest)?.state ?? 'blank';
  const [state] = useState<AddGuestState>(fresh ? 'blank' : opensOn);
  const [start] = useState(() => startDraft(state));
  const wide = useShellLayout() === 'landscape';
  const atAccessibilitySizes = useAccessibilitySizes();
  const paste = usePasteList(onPasted, false);
  const [name, setName] = useState(start.name);
  const [greetAs, setGreetAs] = useState(start.greetAs);
  const [email, setEmail] = useState(start.email);
  const [country, setCountry] = useState(start.country);
  const [number, setNumber] = useState(start.number);
  const [language, setLanguage] = useState<GuestLanguage | null>(start.language);
  const [needs, setNeeds] = useState<Needs>(start.needs);
  const [list, setList] = useState<ListDraft<CompanionDraft>>(() => startList(state));
  const [edit, setEdit] = useState<CompanionEdit | null>(() => startEdit(state, start.companions));
  const [opened, setOpened] = useState<CompanionEdit | null>(edit);
  const [choosing, setChoosing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [asking, setAsking] = useState<Asking>(
    state === 'discard' || state === 'duplicate' ? state : null,
  );
  const [link, setLink] = useState<Link>(state === 'offline' ? 'offline' : 'online');
  const [failed, setFailed] = useState<{ why: 'offline' | 'refused'; at: number } | null>(
    state === 'offline'
      ? { why: 'offline', at: 0 }
      : state === 'refused' || state === 'refusedSame'
        ? { why: 'refused', at: 0 }
        : null,
  );
  const [check, setCheck] = useState<SaveCheck | null>(CHECKS[state] ?? null);
  const [toTop, setToTop] = useState(0);
  const [submission, setSubmission] = useState(newSubmission);
  const refusals = useRefusals(
    state === 'noName' || state === 'wrong' || state === 'otherRefused' ? problemsOf(start) : {},
  );
  const typedName = name.trim() === '' ? null : name.trim();
  const group = useGroupChoice(
    {
      groups: [...WEDDING_GROUPS],
      pick: pickOf(WEDDING_GROUPS, start.group),
      picking: false,
      typed: '',
      returned: null,
      taken: null,
      needs: NO_NEEDS,
      open: false,
      checked: false,
      companionNeeds: [],
      companionOpen: [],
    },
    typedName,
    'addGuest.group',
  );
  const draft: GuestDraft = {
    name,
    greetAs,
    email,
    country,
    number,
    language,
    group: group.name,
    needs,
    companions: list.items,
  };
  const phone = joinPhone(country, number);
  const held = holds(check);
  const problems = () => problemsOf(draft);
  const kit = kitOf(refusals, problems);

  const saved = (key: string) => onConfirmed(guestOf(draft, key, phone));
  const send = () => {
    if (link === 'offline') {
      setFailed({ why: 'offline', at: (failed?.at ?? 0) + 1 });
      setToTop((now) => now + 1);
      return;
    }
    setFailed(null);
    const key = newSubmission();
    if (link === 'lost') {
      setSubmission(key);
      setCheck('checking');
      setToTop((now) => now + 1);
      return;
    }
    saved(key);
  };
  const add = () => {
    if (refusals.refuse(problems())) return;
    if (group.refusedOnSave()) return;
    if (sameNameAs(guests, name, null) != null) {
      setAsking('duplicate');
      return;
    }
    send();
  };
  const answer = (said: CheckAnswer) => {
    const next = afterAnswer(said);
    if (next === 'confirmed') {
      saved(submission);
      return;
    }
    if (next === 'refused') {
      setCheck(null);
      setLink('online');
      setFailed({ why: 'refused', at: (failed?.at ?? 0) + 1 });
      setToTop((now) => now + 1);
      return;
    }
    setCheck(next);
  };

  const openCompanion = (one: CompanionEdit) => {
    setOpened(one);
    setEdit(one);
  };
  const keepCompanion = () => {
    if (edit == null) return;
    const { key, ...rest } = edit;
    setList((now) =>
      key == null
        ? added(now, { key: nextKey(now), ...rest }, COMPANIONS_MOST)
        : { ...now, items: now.items.map((one) => (one.key === key ? { key, ...rest } : one)) },
    );
    setEdit(null);
  };
  const leaveCompanion = () => {
    if (JSON.stringify(edit) === JSON.stringify(opened)) setEdit(null);
    else setAsking('companion');
  };
  const cancel = () => {
    if (held || holdsChange(draft)) setAsking('discard');
    else onClose();
  };

  const goesTo: GoesTo = useRef(null);
  const stopAsking = () => setAsking(null);
  const ask: PrimaryAsk | null =
    asking == null
      ? null
      : asking === 'duplicate'
        ? {
            title: say.sameName(name.trim()),
            line: W.sameName,
            keep: {
              label: W.changeName,
              onPress: () => {
                goesTo.current = refusals.inputs.name;
                stopAsking();
              },
              goesTo,
              testID: 'addGuest.changeName',
            },
            other: {
              label: W.addAnyway,
              onPress: () => {
                stopAsking();
                send();
              },
              testID: 'addGuest.anyway',
            },
            testID: 'addGuest.duplicate',
          }
        : asking === 'discard' && held
          ? {
              title: W.leaveHeldTitle,
              line: say.leaveHeldLine(name.trim()),
              keep: { label: W.stay, onPress: stopAsking, testID: 'addGuest.stay' },
              other: { label: W.leave, onPress: onClose, testID: 'addGuest.leave' },
              testID: 'addGuest.leaveHeld',
            }
          : {
              title: W.discardTitle,
              line: say.discardLine(asking === 'companion' ? (edit?.name ?? '') : name),
              keep: { label: W.keepEditing, onPress: stopAsking, testID: 'addGuest.keep' },
              other: {
                label: W.discardChanges,
                removes: true,
                onPress: () => {
                  stopAsking();
                  if (asking === 'companion') setEdit(null);
                  else onClose();
                },
                testID: 'addGuest.discard',
              },
              testID: 'addGuest.discardAsk',
            };

  const over = picking
    ? { layer: <IosPicker onClose={onPickClose} onDone={onPicked} />, onClose: onPickClose }
    : choosing
      ? languageOver(
          language,
          (code) => {
            setLanguage(code);
            setChoosing(false);
          },
          () => setChoosing(false),
        )
      : edit != null
        ? {
            layer: (
              <CompanionSheet
                edit={edit}
                onEdit={setEdit}
                onDone={keepCompanion}
                onCancel={leaveCompanion}
                covered={asking != null}
              />
            ),
            onClose: leaveCompanion,
          }
        : group.over;

  const text = (field: FormField, set: (value: string) => void) => ({
    ref: refusals.inputs[field],
    wrong: refusals.lineOf(field) != null,
    onChangeText: (value: string) => {
      set(value);
      refusals.changed(field, value);
    },
    onBlur: () => refusals.left(field, problems()),
    autoCorrect: false,
    testID: `addGuest.${field}`,
  });
  const errorOf = (field: FormField) => ({
    error: refusals.lineOf(field),
    errorAttempt: refusals.attempt,
  });
  const changeNeeds = (next: Needs, field?: NeedsField) => {
    setNeeds(next);
    needsChanged(refusals, next, field);
  };

  return (
    <AddGuestShell
      open={open}
      title={AW.title}
      verb={{ label: AW.add, on: !held, onPress: add, testID: 'addGuest.add' }}
      waits={check === 'checking' || check === 'resending'}
      onCancel={cancel}
      opener={opener}
      ask={ask}
      over={over}
      toTop={toTop}
      scrollEnabled={!dragging}
    >
      {check != null && held ? (
        <HeldGuest
          check={check}
          sent={draft}
          phone={phone}
          resends={state !== 'noResend'}
          onCheckAgain={() => setCheck('checking')}
          onSendAgain={() => setCheck('resending')}
          onAnswer={answer}
        />
      ) : (
        <>
          <RefusedSummary refusals={refusals} />
          {failed != null && (
            <EventNotice
              key={failed.at}
              tone={failed.why === 'offline' ? 'attention' : 'broken'}
              words={failed.why === 'offline' ? W.offline : W.notAdded}
              body={failed.why === 'offline' ? AW.offlineDetail : undefined}
              interrupts
            />
          )}
          <View style={[styles.columns, wide && styles.sideBySide]}>
            <View style={[styles.column, wide && styles.half]}>
              <Card icon="user" heading={AW.who}>
                <Shown refTo={refusals.shown('name')}>
                  <Field label={W.fullName} pill={REQUIRED_WORD} {...errorOf('name')}>
                    <TextField
                      {...text('name', setName)}
                      value={name}
                      autoCapitalize="words"
                      accessibilityLabel={W.fullName}
                    />
                  </Field>
                  <TipLine
                    cut={{ line: AW.nameEnough, tip: [AW.sendsNothing], label: AW.aboutName }}
                    testID="addGuest.name"
                  />
                </Shown>
                <Shown refTo={refusals.shown('greetAs')}>
                  <Field label={W.greetAs} help={W.greetAsHint} {...errorOf('greetAs')}>
                    <TextField
                      {...text('greetAs', setGreetAs)}
                      value={greetAs}
                      autoCapitalize="words"
                      accessibilityLabel={W.greetAs}
                    />
                  </Field>
                  <Count count={greetAsCount(greetAs)} most={GREET_AS_MAX} />
                </Shown>
                <Field
                  label={GW.group}
                  error={group.error}
                  help={group.isNew && group.name != null ? GW.madeOnSave(group.name) : undefined}
                >
                  <PickBox
                    label={GW.group}
                    shown={group.name ?? GW.noGroup}
                    empty={group.name == null}
                    wrong={group.error != null}
                    onOpen={group.onOpen}
                    boxRef={group.fieldRef}
                    testID="addGuest.group"
                  />
                </Field>
              </Card>
              <QuickWays
                onFromContacts={onFromContacts}
                onText={paste.onText}
                nothing={paste.nothing}
              />
              <Card icon="mail" heading={AW.contact}>
                <Shown refTo={refusals.shown('email')}>
                  <Field label={W.emailAddress} {...errorOf('email')}>
                    <TextField
                      {...text('email', setEmail)}
                      value={email}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      accessibilityLabel={W.emailAddress}
                    />
                  </Field>
                </Shown>
                <Shown refTo={refusals.shown('number')}>
                  <Field label={W.mobileNumber} {...errorOf('number')}>
                    <PhoneCountryRow
                      country={country}
                      atAccessibilitySizes={atAccessibilitySizes}
                      picker={
                        <CountryPicker
                          label={`${W.mobileNumber}, country`}
                          value={country}
                          onChange={setCountry}
                          withCallingCode
                          testID="addGuest.country"
                        />
                      }
                      field={
                        <TextField
                          {...text('number', setNumber)}
                          value={number}
                          keyboardType="phone-pad"
                          textContentType="telephoneNumber"
                          accessibilityLabel={W.mobileNumber}
                        />
                      }
                    />
                  </Field>
                </Shown>
                <Field label={W.language} help={W.languageHint}>
                  <PickBox
                    label={W.language}
                    shown={languageName(language) ?? W.notSet}
                    empty={language == null}
                    onOpen={() => setChoosing(true)}
                    testID="addGuest.language"
                  />
                </Field>
              </Card>
            </View>
            <View style={[styles.column, wide && styles.half]}>
              <Card icon="clipboard" heading={NW.needs} aside={needsNoted(needs)}>
                <NeedsChoices
                  needs={needs}
                  onChange={changeNeeds}
                  kit={kit}
                  testID="addGuest.needs"
                />
              </Card>
              <RepeatingList
                lead={<CardIcon name="users" />}
                heading={W.companions}
                draft={list}
                onDraft={setList}
                nameOf={(_, at) => spokenName(list.items, name, at)}
                removedWords={(one) => removalLine(one.name)}
                renderItem={(one, at) => (
                  <Pressable
                    onPress={() =>
                      openCompanion({ key: one.key, name: one.name, needs: one.needs })
                    }
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel={[spokenName(list.items, name, at), spokenNeeds(one.needs)]
                      .filter((words) => words !== '')
                      .join(', ')}
                    testID={`addGuest.companions.${at}.open`}
                  >
                    <View style={styles.grow}>
                      <CompanionSummary name={rowName(one.name, name)} needs={one.needs} />
                    </View>
                    <Glyph
                      name="chevron"
                      size={PROPOSED.sizeChevron}
                      ink={tokens.colorInkSecondary}
                    />
                  </Pressable>
                )}
                addLabel={W.addCompanion}
                onAdd={() => openCompanion({ key: null, name: '', needs: NO_NEEDS })}
                most={COMPANIONS_MOST}
                mostWords={W.companionsMax}
                onDragging={setDragging}
                testID="addGuest.companions"
              />
              <PrivateNote
                note={needs.note}
                onChange={(note) => changeNeeds({ ...needs, note }, 'note')}
                kit={kit}
                testID="addGuest.note"
              />
            </View>
          </View>
          <DemoOnly title="Demo only: what happens to Add">
            {LINKS.map((one) => (
              <TextAction
                key={one.link}
                label={one.label}
                {...(link === one.link ? { glyph: 'tick' as const } : {})}
                onPress={() => setLink(one.link)}
                testID={`addGuest.link.${one.link}`}
              />
            ))}
          </DemoOnly>
          <PasteListDemo onText={paste.onText} />
        </>
      )}
    </AddGuestShell>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  columns: { flexDirection: 'column', alignItems: 'stretch', gap: tokens.spaceLg },
  sideBySide: { flexDirection: 'row', alignItems: 'flex-start' },
  // Both ways round spell the same props out: one left out keeps its old value when the iPad turns back.
  column: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', minWidth: 0, gap: tokens.spaceLg },
  half: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  row: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
});
