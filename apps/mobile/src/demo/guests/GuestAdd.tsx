import { formatPhone, phoneE164 } from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { NO_NEEDS, NW, type Needs, firstFailing, needsLines, savedNeeds } from './GuestNeeds.ts';
import {
  NeedsSection,
  useCompanionNeedsRefs,
  useGroupChoice,
  useNeedsRefs,
} from './GuestNeedsParts.tsx';
import { OTHER_COMPANION, addNeedsStart } from './GuestNeedsStart.ts';
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ContactsRaisedDetails } from '../../components/ContactsRaisedDetails.tsx';
import { Field, TextField, focusChecked } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { RadioMark } from '../../components/RadioMark.tsx';
import { readOut, useReadOut } from '../../components/ReadOut.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { Text } from '../../components/Text.tsx';
import { WholeWords } from '../../components/Title.tsx';
import { tokens } from '../../theme/tokens.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { ASK_WIDTH, AlertLine } from '../events/EventEdits.tsx';
import { SearchField } from '../../components/EventsSearch.tsx';
import { LineIcon } from '../../components/AccountCard.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import {
  type AskProps,
  FocusedScreen,
  Row,
  TextAction,
  TurningMark,
} from '../../components/Summary.tsx';
import {
  ASK_OWNER_STATES,
  type AddState,
  CEILING_STATES,
  OVER_LIMIT_STATES,
  RAISED_STATES,
  type PastedState,
  pastedPlanOf,
  pickedCount,
  type ReviewRow,
  type ReviewState,
  START_COUNTRY,
  addHoldsChange,
  addedGuest,
  countryName,
  emailCheck,
  greetAsProblem,
  isIn,
  nameProblem,
  phoneCheck,
  placeholderOf,
  planRoom,
  removeNameOf,
  reviewProblems,
  rowProblems,
  rowToFix,
} from './GuestsModel.ts';
import { Amber, AmberLine } from '../../components/Amber.tsx';
import { DoneLine } from './GuestsParts.tsx';
import { liftLine, lifterOf } from '../limitReached/planLift.ts';
import { CEILING } from '../limitReached/limitRules.ts';
import { GreetAsField } from './GuestGreetAs.tsx';
import {
  type CheckAnswer,
  type SaveCheck,
  afterAnswer,
  cancelAsk,
  checkStartOf,
  confirmedGuest,
  holds,
} from './AddCheck.ts';
import { HeldAdd } from './AddCheckParts.tsx';
import {
  MATCH_WORDS,
  NAME_WORDS,
  type MatchField,
  contactMatches,
  guestToView,
  matchList,
  matchStartOf,
  matchedFields,
  nameOnly,
  peopleNamed,
  stillMatched,
} from './AddMatch.ts';
import type { GoesTo } from '../../components/backToField.ts';
import { LanguageField } from './GuestLanguage.tsx';
import {
  CONTACTS,
  type GuestLanguage,
  LONG_CONTACT_NAME,
  PICKED,
  PICKED_COUNT,
  PLAN,
  PLAN_CEILING,
  PLAN_RAISED,
  PLAN_SAMPLES,
  type SampleGuest,
} from './GuestsSample.ts';
import { W, say } from './GuestsWords.ts';
import { FromContactsButton, GuestIntakeWays } from '../../components/GuestIntakeWays.tsx';
import { TWO_NUMBERS, WORKED, chosenNumber, hasRows, longList, pastedRows } from './PasteList.ts';
import {
  CheckRow,
  GuestField,
  Legend,
  PhoneField,
  SheetBody,
  SheetLayer,
  joinPhone,
  languageOver,
} from './GuestEdit.tsx';

type Opener = RefObject<ScreenReaderTarget | null>;

const ADDING_MS = 1200;
/** pastedTwo: Aunty Bisi's line, the eighth row, holds two numbers. */
const AUNTY_BISI = 'pasted-8';
/** Wider than an iPhone SE leaves beside From contacts, so there Paste takes a line of its own. */

/** A focused screen whose verb is pinned at its foot, over the keys while typing. */
function PinnedScreen({
  open,
  title,
  opener,
  onCancel,
  ask,
  over,
  foot,
  scrollRef,
  children,
  testID,
}: {
  open: boolean;
  title: string;
  opener: Opener;
  onCancel: () => void;
  ask?: AskProps | null;
  over?: { layer: ReactNode; onClose: () => void } | null;
  foot: ReactNode;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  children: ReactNode;
  testID: string;
}) {
  const insets = useSafeAreaInsets();

  return (
    <FocusedScreen
      open={open}
      title={title}
      verb={null}
      onCancel={onCancel}
      cancelTestID={`${testID}.cancel`}
      opener={opener}
      ask={ask ?? null}
      over={over ?? null}
      fills
      testID={testID}
    >
      <ScrollView
        ref={scrollRef}
        style={styles.fill}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      {foot != null && (
        <View style={[styles.foot, { paddingBottom: Math.max(12, insets.bottom > 0 ? 12 : 34) }]}>
          {foot}
        </View>
      )}
    </FocusedScreen>
  );
}

/** sc-171839: the clipboard is read only on the press; a text with no line to read opens nothing, and says so. */
export function usePasteList(onPasted: (text: string) => void, startNothing: boolean) {
  const [nothing, setNothing] = useState(startNothing);
  const onText = (text: string) => {
    if (hasRows(text)) {
      setNothing(false);
      onPasted(text);
      return;
    }
    setNothing(true);
    readOut(W.nothingToPasteList, { interrupts: true });
  };
  return { nothing, onText };
}

/** The demo's stand-ins for a copied list, so each path opens on a simulator with nothing copied. */
export function PasteListDemo({ onText }: { onText: (text: string) => void }) {
  return (
    <DemoOnly title={W.pasteDemoTitle}>
      <TextAction label={W.pasteWorked} onPress={() => onText(WORKED)} />
      <TextAction label={W.pasteTwo} onPress={() => onText(TWO_NUMBERS)} />
      <TextAction label={W.pasteLong} onPress={() => onText(longList(312))} />
      <TextAction label={W.pasteNothing} onPress={() => onText('🙏🏾\n-----')} />
    </DemoOnly>
  );
}

function OrType() {
  return (
    <View
      style={styles.rule}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.ruleLine} />
      <Text size={13} weight="semibold" accessible={false} style={styles.secondary}>
        {W.orType}
      </Text>
      <View style={styles.ruleLine} />
    </View>
  );
}

const BIMPE = { name: 'Bimpe Adeyemi', email: 'bimpe.adeyemi@gmail.com', number: '7700 900877' };
const LUCAS = { name: 'Lucas Moreau', email: 'lucas.moreau@orange.fr', language: 'fr' } as const;
const NAME_FOCUS_STARTS: readonly (AddState | null)[] = ['added', 'addRefused'];

/** Add guest (sc-1468, sc-3785): From contacts first, then the fields, Add guest at the top right as the app has it. */
export function AddGuest({
  open,
  start,
  guests,
  opener,
  onClose,
  onAdded,
  onConfirmed,
  onFromContacts,
  onPasted,
  picking,
  onPicked,
  onPickClose,
  onView,
}: {
  open: boolean;
  start: AddState | null;
  guests: readonly SampleGuest[];
  opener: Opener;
  onClose: () => void;
  onAdded: (guest: SampleGuest) => void;
  /** sc-190497: the check found the first submission saved: back on Guests with it listed once. */
  onConfirmed: (guest: SampleGuest) => void;
  onFromContacts: () => void;
  /** sc-171839: the copied text, once it has a line to read. */
  onPasted: (text: string) => void;
  /** iOS's own picker, over this screen. */
  picking: boolean;
  onPicked: () => void;
  onPickClose: () => void;
  /** sc-202199: View guest details on the name warning, with the name typed; this form stays mounted, closed, until the way back. */
  onView: (guest: SampleGuest, typed: string) => void;
}) {
  const paste = usePasteList(onPasted, start === 'pasteListNothing');
  const kept = start === 'addNotAdded' || start === 'addOffline';
  const [checkStart] = useState(() => checkStartOf(start));
  const sent = checkStart?.sent ?? null;
  const [check, setCheck] = useState<SaveCheck | null>(
    checkStart?.check === 'refused' ? null : (checkStart?.check ?? null),
  );
  const held = holds(check);
  const [match] = useState(() => matchStartOf(start));
  const draft = sent ?? match?.draft ?? null;
  const onList = matchList(start, guests);
  const lucas = start === 'languageAdd';
  const [name, setName] = useState(
    draft != null
      ? draft.name
      : start === 'addDuplicate'
        ? 'Marta Silva'
        : kept
          ? BIMPE.name
          : lucas
            ? LUCAS.name
            : start === 'addGroupNeeds' || start === 'addOtherTick'
              ? 'Abena Owusu'
              : start === 'addDiscard'
                ? BIMPE.name
                : '',
  );
  const [email, setEmail] = useState(
    draft != null
      ? draft.email
      : start === 'addDuplicate'
        ? 'm.silva@gmail.com'
        : kept
          ? BIMPE.email
          : lucas
            ? LUCAS.email
            : '',
  );
  const [greetAs, setGreetAs] = useState('');
  const [language, setLanguage] = useState<GuestLanguage | null>(lucas ? LUCAS.language : null);
  const [choosing, setChoosing] = useState(false);
  const [country, setCountry] = useState(START_COUNTRY);
  const [number, setNumber] = useState(
    draft != null ? draft.number : start === 'addRefused' ? '7700 90' : kept ? BIMPE.number : '',
  );
  const [companions, setCompanions] = useState<string[]>(() =>
    draft != null ? [...draft.companions] : start === 'addOtherTick' ? [OTHER_COMPANION] : [],
  );
  const [checked, setChecked] = useState(start === 'addRefused');
  const matching = () =>
    matchedFields(
      contactMatches(onList, { name, email, number, country }),
      peopleNamed(onList, name).length > 0,
    );
  const [found, setMatched] = useState<readonly MatchField[]>(() =>
    start === 'addDuplicate' || match?.open === true ? matching() : [],
  );
  const named = peopleNamed(onList, name);
  const matched = stillMatched(found, named);
  // Cleared, not only hidden: left in `found`, the warning would come back as another listed name is typed.
  if (matched !== found) setMatched(matched);
  const viewed = guestToView(matched, named);
  const [failed, setFailed] = useState<'notAdded' | 'offline' | null>(
    start === 'addNotAdded' || checkStart?.check === 'refused'
      ? 'notAdded'
      : start === 'addOffline'
        ? 'offline'
        : null,
  );
  const answer = (said: CheckAnswer) => {
    const next = afterAnswer(said);
    if (next === 'confirmed') {
      if (sent != null) onConfirmed(confirmedGuest(sent, `added-${Date.now()}`));
      return;
    }
    if (next === 'refused') {
      setCheck(null);
      setFailed('notAdded');
      return;
    }
    setCheck(next);
  };
  const [added, setAdded] = useState<string | null>(start === 'added' ? BIMPE.name : null);
  const [discarding, setDiscarding] = useState(start === 'addDiscard');
  const [gn] = useState(() => addNeedsStart(start, guests));
  const group = useGroupChoice(gn, name.trim() === '' ? null : name.trim(), 'guests.add.group');
  const [needs, setNeeds] = useState<Needs>(gn.needs);
  const [needsOpen, setNeedsOpen] = useState(gn.open);
  const [needsChecked, setNeedsChecked] = useState(gn.checked);
  const [companionNeeds, setCompanionNeeds] = useState<Needs[]>(gn.companionNeeds);
  const [companionOpen, setCompanionOpen] = useState<number[]>(gn.companionOpen);
  const needsRefs = useNeedsRefs();
  const companionRefs = useCompanionNeedsRefs();
  const lines = needsChecked ? needsLines(needs) : {};
  const refused = start === 'androidRefused';
  const nameRef = useRef<TextInputInstance>(null);
  const greetAsRef = useRef<TextInputInstance>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const numberRef = useRef<TextInputInstance>(null);
  const errors = {
    name: checked ? nameProblem(name) : null,
    greetAs: checked ? greetAsProblem(greetAs) : null,
    email: checked ? emailCheck(email) : null,
    phone: checked ? phoneCheck(number, country) : null,
  };
  const add = (anyway = false) => {
    const guestLines = needsLines(needs);
    const theirLines = companionNeeds.map(needsLines);
    const failing =
      [
        nameProblem(name),
        greetAsProblem(greetAs),
        emailCheck(email),
        phoneCheck(number, country),
      ].filter((one) => one != null).length +
      Object.keys(guestLines).length +
      theirLines.reduce((sum, one) => sum + Object.keys(one).length, 0);
    const theirs = theirLines.flatMap((one, at) => (Object.keys(one).length > 0 ? [at] : []));
    setChecked(true);
    setNeedsChecked(true);
    if (failing > 0) readOut(NW.toFix(failing), { interrupts: true });
    if (Object.keys(guestLines).length > 0) setNeedsOpen(true);
    if (theirs.length > 0) setCompanionOpen([...new Set([...companionOpen, ...theirs])]);
    if (nameProblem(name) != null) return focusChecked(nameRef);
    if (greetAsProblem(greetAs) != null) return focusChecked(greetAsRef);
    if (emailCheck(email) != null) return focusChecked(emailRef);
    if (phoneCheck(number, country) != null) return focusChecked(numberRef);
    const first = firstFailing([guestLines, ...theirLines]);
    if (first != null) {
      setTimeout(
        () =>
          focusChecked(
            first.at === 0 ? needsRefs[first.field] : companionRefs(first.at - 1)[first.field],
          ),
        300,
      );
      return;
    }
    if (group.refusedOnSave()) return;
    const matches = anyway ? [] : matching();
    setMatched(matches);
    if (matches.length > 0) return;
    setFailed(null);
    const mobile = phoneE164(number, country);
    const made = addedGuest(`added-${Date.now()}`, {
      name,
      email,
      phone: mobile == null ? joinPhone(country, number) : formatPhone(mobile),
      language,
      companions,
      greetAs,
    });
    onAdded({
      ...made,
      group: group.name,
      needs: savedNeeds(needs),
      companions: made.companions.map((c, at) => ({
        ...c,
        needs: savedNeeds(companionNeeds[at] ?? NO_NEEDS),
      })),
    });
    setAdded(name.trim());
    setName('');
    setGreetAs('');
    setEmail('');
    setNumber('');
    setLanguage(null);
    setCompanions([]);
    setChecked(false);
    group.reset();
    setNeeds(NO_NEEDS);
    setNeedsOpen(false);
    setNeedsChecked(false);
    setCompanionNeeds([]);
    setCompanionOpen([]);
    focusChecked(nameRef);
  };

  const changed = addHoldsChange({
    texts: [name, greetAs, email, number],
    country,
    language,
    companions: companions.length,
    needs: JSON.stringify(needs) !== JSON.stringify(NO_NEEDS),
    group: group.name != null,
  });
  const asks = cancelAsk(held, changed);
  const matchWords = MATCH_WORDS[match?.locale ?? 'en'];
  const nameWords = NAME_WORDS[match?.locale ?? 'en'];
  const fieldRefs = { name: nameRef, email: emailRef, mobile: numberRef };
  const goesTo: GoesTo = useRef(null);
  const [firstMatched] = matched;
  const matchAsk: AskProps | null =
    firstMatched == null
      ? null
      : {
          ...(nameOnly(matched)
            ? {
                title: nameWords.title(name.trim()),
                line: nameWords.line,
                body:
                  viewed == null ? undefined : (
                    <View style={styles.view}>
                      <TextAction
                        label={nameWords.view}
                        onPress={() => onView(viewed, name.trim())}
                        wraps
                        testID="guests.add.view"
                      />
                    </View>
                  ),
                keep: { label: nameWords.change, testID: 'guests.add.changeName' },
                confirm: { label: nameWords.anyway, testID: 'guests.add.anyway' },
              }
            : {
                title: matchWords.title,
                line: matched.map((field) => matchWords.fields[field]).join('\n'),
                keep: { label: matchWords.back, testID: 'guests.add.backToEditing' },
                confirm: { label: matchWords.anyway, testID: 'guests.add.anyway' },
              }),
          onKeep: () => {
            goesTo.current = fieldRefs[firstMatched];
            setMatched([]);
          },
          goesTo,
          onConfirm: () => add(true),
          testID: 'guests.add.match',
        };
  const discard: AskProps | null = !discarding
    ? null
    : asks === 'leaveHeld'
      ? {
          title: W.leaveHeldTitle,
          line: say.leaveHeldLine(sent?.name ?? name.trim()),
          keep: { label: W.stay, testID: 'guests.add.stay' },
          confirm: { label: W.leave, testID: 'guests.add.leave' },
          onKeep: () => setDiscarding(false),
          onConfirm: () => {
            setDiscarding(false);
            onClose();
          },
          width: ASK_WIDTH,
        }
      : {
          title: W.discardTitle,
          line: say.discardLine(name.trim()),
          keep: { label: W.keepEditing, testID: 'guests.add.keep' },
          confirm: { label: W.discardChanges, removes: true, testID: 'guests.add.discard' },
          onKeep: () => setDiscarding(false),
          onConfirm: () => {
            setDiscarding(false);
            onClose();
          },
          width: ASK_WIDTH,
        };

  return (
    <FocusedScreen
      open={open}
      title={W.addGuest}
      verb={{ label: W.addGuest, on: !held, onPress: () => add(), testID: 'guests.add.do' }}
      waits={check === 'checking' || check === 'resending'}
      onCancel={() => (asks == null ? onClose() : setDiscarding(true))}
      cancelTestID="guests.add.cancel"
      opener={opener}
      ask={discard ?? matchAsk}
      over={
        picking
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
            : group.over
      }
      testID="guests.add"
    >
      {held && sent != null && check != null && (
        <HeldAdd
          check={check}
          sent={sent}
          resends={checkStart?.resends ?? false}
          onCheckAgain={() => setCheck('checking')}
          onSendAgain={() => setCheck('resending')}
          onAnswer={answer}
        />
      )}
      {!held && added != null && <DoneLine text={say.added(added)} />}
      {!held && failed === 'notAdded' && <AlertLine text={W.notAdded} />}
      {!held && (
        <>
          {failed === 'offline' && (
            <View style={styles.tight}>
              <AlertLine text={W.offline} />
              <AmberLine text={W.offlineLine} />
            </View>
          )}
          <View style={styles.tight}>
            <GuestIntakeWays
              contacts={
                <FromContactsButton
                  label={W.fromContacts}
                  onPress={onFromContacts}
                  testID="guests.add.fromContacts"
                />
              }
              label={W.pasteList}
              onText={paste.onText}
              notice={paste.nothing ? W.nothingToPasteList : null}
              testID="guests.add.pasteList"
            />
            <Text size={14} weight="medium" style={[styles.secondary, styles.lines]}>
              {W.fromContactsLine}
            </Text>
            <PasteListDemo onText={paste.onText} />
          </View>
          {refused && (
            <Amber title={null} testID="guests.add.refusedContacts">
              <AmberLine text={W.refusedContacts} ink />
            </Amber>
          )}
          <OrType />
          <GuestField
            label={W.fullName}
            value={name}
            onChange={setName}
            error={errors.name}
            autoFocus={NAME_FOCUS_STARTS.includes(start)}
            fieldRef={nameRef}
            testID="guests.add.name"
          />
          <GreetAsField
            value={greetAs}
            onChange={setGreetAs}
            error={errors.greetAs}
            fieldRef={greetAsRef}
            testID="guests.add.greetAs"
          />
          {group.field}
          <GuestField
            label={W.emailAddress}
            value={email}
            onChange={setEmail}
            error={errors.email}
            optional
            keyboard="email-address"
            autoFocus={start === 'addMatchReturned'}
            fieldRef={emailRef}
            testID="guests.add.email"
          />
          <PhoneField
            country={country}
            number={number}
            onCountry={setCountry}
            onNumber={setNumber}
            error={errors.phone}
            fieldRef={numberRef}
            testID="guests.add.phone"
          />
          <LanguageField
            value={language}
            chose={null}
            onOpen={() => setChoosing(true)}
            testID="guests.add.language"
          />
          <NeedsSection
            title={NW.needs}
            needs={needs}
            onChange={setNeeds}
            open={needsOpen}
            onToggle={() => setNeedsOpen(!needsOpen)}
            lines={lines}
            refs={needsRefs}
            testID="guests.add.needs"
          />
          <View style={styles.tight}>
            <Legend
              text={W.companions}
              line={companions.length === 0 ? say.noneYet(0) : say.ofTen(companions.length)}
            />
            {companions.map((c, index) => (
              <View key={`${index}`} style={styles.companionBlock}>
                <Field label={say.companionNameOf(index + 1, companions.length)}>
                  <View style={styles.companion}>
                    <View style={styles.grow}>
                      <TextField
                        value={c}
                        placeholder={placeholderOf(companions, name, index)}
                        autoCapitalize="words"
                        autoCorrect={false}
                        onChangeText={(text) =>
                          setCompanions(companions.map((one, i) => (i === index ? text : one)))
                        }
                        accessibilityLabel={say.companionNameOf(index + 1, companions.length)}
                        testID={`guests.add.companion.${index}`}
                      />
                    </View>
                    <TextAction
                      label={W.remove}
                      onPress={() => {
                        setCompanions(companions.filter((_, at) => at !== index));
                        setCompanionNeeds(companionNeeds.filter((_, at) => at !== index));
                        setCompanionOpen(
                          companionOpen
                            .filter((at) => at !== index)
                            .map((at) => (at > index ? at - 1 : at)),
                        );
                      }}
                      accessibilityLabel={removeNameOf(
                        companions,
                        name,
                        index,
                        say.companionNameOf(index + 1, companions.length),
                      )}
                      testID={`guests.add.companion.${index}.remove`}
                    />
                  </View>
                </Field>
                <NeedsSection
                  title={NW.theirNeeds}
                  needs={companionNeeds[index] ?? NO_NEEDS}
                  onChange={(next) =>
                    setCompanionNeeds(
                      companions.map((_, at) =>
                        at === index ? next : (companionNeeds[at] ?? NO_NEEDS),
                      ),
                    )
                  }
                  open={companionOpen.includes(index)}
                  onToggle={() =>
                    setCompanionOpen(
                      companionOpen.includes(index)
                        ? companionOpen.filter((at) => at !== index)
                        : [...companionOpen, index],
                    )
                  }
                  lines={needsChecked ? needsLines(companionNeeds[index] ?? NO_NEEDS) : {}}
                  refs={companionRefs(index)}
                  testID={`guests.add.companion.${index}.needs`}
                />
              </View>
            ))}
            {companions.length < 10 && (
              <TextAction
                label={W.addCompanion}
                glyph="plus"
                onPress={() => setCompanions([...companions, ''])}
                testID="guests.add.addCompanion"
              />
            )}
          </View>
        </>
      )}
    </FocusedScreen>
  );
}

/** iOS draws its own picker, many at once and with no permission: the demo stands in for it. */
export function IosPicker({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  return (
    <SheetLayer onClose={onClose} label={W.cancel}>
      <SheetBody title="Contacts" close={W.cancel} onClose={onClose}>
        {CONTACTS.map((c) => (
          <Row key={c.name} title={c.name} line={c.number} lead={<LineIcon name="user" />} />
        ))}
        <DemoOnly title="Drawn by iOS (the system contact picker, many at once). No Contacts permission; Soirely sees only the people picked.">
          <Pill
            label={`Done (${PICKED_COUNT})`}
            kind="secondary"
            height={tokens.sizeHit}
            onPress={onDone}
            testID="guests.picker.done"
          />
        </DemoOnly>
      </SheetBody>
    </SheetLayer>
  );
}

/** Android, after the Contacts permission: Choose people, each ticked one sent, Review pinned at the foot. */
export function ChoosePeople({
  open,
  start,
  opener,
  onClose,
  onReview,
}: {
  open: boolean;
  start: AddState | null;
  opener: Opener;
  onClose: () => void;
  onReview: () => void;
}) {
  const none = start === 'androidNone';
  const [typed, setTyped] = useState('');
  const [ticked, setTicked] = useState<boolean[]>(() => CONTACTS.map((c) => !none && c.ticked));
  const [tried, setTried] = useState(none);
  const offScreen = none ? 0 : PICKED_COUNT - CONTACTS.filter((c) => c.ticked).length;
  const count = offScreen + ticked.filter(Boolean).length;
  useReadOut(say.picked(count));
  const review = () => {
    if (count === 0) {
      setTried(true);
      return;
    }
    onReview();
  };

  return (
    <PinnedScreen
      open={open}
      title={W.choosePeople}
      opener={opener}
      onCancel={onClose}
      foot={
        <View style={styles.footParts}>
          {tried && count === 0 && <AlertLine text={W.tickOne} />}
          <Pill label={say.review(count)} onPress={review} testID="guests.android.review" />
        </View>
      }
      testID="guests.android"
    >
      <SearchField
        typed={typed}
        off={false}
        width={null}
        onTyped={setTyped}
        onSearch={() => undefined}
        onClear={() => setTyped('')}
        label={W.searchContacts}
        testID="guests.android.search"
      />
      <Text size={15} weight="semibold" style={styles.figures}>
        {say.picked(count)}
      </Text>
      <Text size={14} weight="medium" style={[styles.secondary, styles.lines]}>
        {W.onlyTicked}
      </Text>
      <View>
        {CONTACTS.map((c, index) =>
          c.name.toLowerCase().includes(typed.trim().toLowerCase()) ? (
            <CheckRow
              key={c.name}
              label={c.name}
              line={c.number}
              on={ticked[index] === true}
              onPress={() => setTicked(ticked.map((one, i) => (i === index ? !one : one)))}
              testID={`guests.android.${index}`}
            />
          ) : null,
        )}
      </View>
    </PinnedScreen>
  );
}

function startRows(start: ReviewState | null): ReviewRow[] {
  const picked = isIn(RAISED_STATES, start)
    ? PICKED.filter((p) => (PLAN_RAISED.rows as readonly string[]).includes(p.key))
    : PICKED;
  return picked.map((p) => ({
    key: p.key,
    name: start === 'reviewLongName' && p.name === '' ? LONG_CONTACT_NAME : p.name,
    country: p.country,
    number: p.number,
    saved: p.e164,
    unreadable: p.unreadable,
    email: p.email ?? '',
    listed: p.listed,
    numberAt: 0,
    places: 0,
  }));
}

/** Past the limit: the person's way past the plan, by whether they can change it (sc-3930). */
function PlanWay({ asks, asked, onAsk }: { asks: boolean; asked: boolean; onAsk: () => void }) {
  if (!asks) return <AmberLine ink text={W.planInApp} />;
  if (asked) return <DoneLine text={W.ownerAsked} size={14.5} />;

  return (
    <Pill
      label={W.askOwner}
      kind="secondary"
      height={tokens.sizeHitPhonePrimary}
      onPress={onAsk}
      testID="guests.review.askOwner"
    />
  );
}

/** The count under the wall's title: the plan's, support's raise, or the ceiling's, which names no plan. */
function figureOf(after: number, raised: boolean, ceiling: boolean): string {
  if (raised) return say.peopleOfRaised(after);
  if (ceiling) return say.peopleOfCeiling(after);
  return say.peopleOf(after);
}

function Stepper({
  count,
  onChange,
  name,
}: {
  count: number;
  onChange: (count: number) => void;
  name: string;
}) {
  const { fontScale } = useWindowDimensions();
  const [room, setRoom] = useState<number | undefined>(undefined);

  return (
    <View style={styles.stepper}>
      <View style={styles.grow} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
        <WholeWords size={15} start={15 * fontScale} room={room} weight="medium">
          {W.places}
        </WholeWords>
      </View>
      <Pressable
        onPress={count > 0 ? () => onChange(count - 1) : undefined}
        disabled={count === 0}
        style={({ pressed }) => [styles.round, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityState={{ disabled: count === 0 }}
        accessibilityLabel={`${W.fewer}, ${name}`}
      >
        <View
          style={[
            styles.minus,
            { backgroundColor: count > 0 ? tokens.colorAccentText : tokens.colorInkTertiary },
          ]}
        />
      </Pressable>
      <Text
        size={17}
        weight="bold"
        style={[styles.figures, styles.stepCount]}
        accessibilityLabel={`${W.places}, ${count}`}
      >
        {String(count)}
      </Text>
      <Pressable
        onPress={() => onChange(count + 1)}
        style={({ pressed }) => [styles.round, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${W.more}, ${name}`}
      >
        <Glyph name="plus" size={18} ink={tokens.colorAccentText} weight={2.4} />
      </Pressable>
    </View>
  );
}

function Pills({ fix, listed }: { fix: boolean; listed: boolean }) {
  return (
    <>
      {fix && (
        <View style={[styles.pill, styles.pillFix]}>
          <Glyph name="alert" size={13} ink={tokens.colorBroken} weight={2.4} />
          <Text size={12.5} weight="semibold" style={styles.broken}>
            {W.toFix}
          </Text>
        </View>
      )}
      {listed && (
        <View style={[styles.pill, styles.pillListed]}>
          <Glyph name="alert" size={13} ink={tokens.colorAttentionText} weight={2.4} />
          <Text size={12.5} weight="semibold" style={styles.attention}>
            {W.onList}
          </Text>
        </View>
      )}
    </>
  );
}

/** A contact's numbers by their labels; a pasted line's by where they came in it (sc-171839). */
function numbersOf(row: ReviewRow | undefined): readonly { label: string; number: string }[] {
  if (row?.numbers != null)
    return row.numbers.map((number, index) => ({ label: say.inTheLine(index + 1), number }));
  return PICKED.find((p) => p.key === row?.key)?.numbers ?? [];
}

/** sc-171839: Pasted list opens on the rows read from the copied text, or as a state draws it. */
export interface PastedStart {
  text: string;
  start: PastedState | null;
}

function pastedStart(pasted: PastedStart) {
  const read = pastedRows(pasted.text);
  const rows = pasted.start === 'pastedRemoved' ? [] : read.rows;
  return { rows, over: read.over };
}

/** The review list (sc-7579): a card each, its problem on the card; nothing is added until Add, then every row or none. As Pasted list, the same list read from a copied text (sc-171839). */
export function ReviewList({
  open,
  start,
  pasted = null,
  opener,
  onClose,
  onAdded,
  onPickAgain,
}: {
  open: boolean;
  start: ReviewState | null;
  pasted?: PastedStart | null;
  opener: Opener;
  onClose: () => void;
  onAdded: (count: number) => void;
  onPickAgain: () => void;
}) {
  const [read] = useState(() => (pasted == null ? null : pastedStart(pasted)));
  const [rows, setRows] = useState<ReviewRow[]>(() =>
    read != null ? read.rows : start === 'allRemoved' ? [] : startRows(start),
  );
  const [count, setCount] = useState(() =>
    read != null ? read.rows.length : start === 'allRemoved' ? 0 : pickedCount(start),
  );
  const [pressed, setPressed] = useState(start === 'reviewPressed');
  const [adding, setAdding] = useState(start === 'adding');
  const [failed, setFailed] = useState<'failed' | 'offline' | null>(
    start === 'contactsFailed' ? 'failed' : start === 'contactsOffline' ? 'offline' : null,
  );
  const limitAt = pasted == null ? start : pastedPlanOf(pasted.start);
  const [refused, setRefused] = useState(
    limitAt === 'limitRefused' || limitAt === 'limitRefusedRaised' || limitAt === 'ceilingRefused',
  );
  const [choosing, setChoosing] = useState<string | null>(
    start === 'chooseNumber' ? 'kofi' : pasted?.start === 'pastedTwo' ? AUNTY_BISI : null,
  );
  const [discarding, setDiscarding] = useState(
    start === 'contactsDiscard' || pasted?.start === 'pastedDiscard',
  );
  const asks = isIn(ASK_OWNER_STATES, limitAt);
  const [asked, setAsked] = useState(limitAt === 'ownerAsked');
  const fields = useRef<Partial<Record<string, TextInputInstance | null>>>({});
  const cards = useRef<Partial<Record<string, ViewInstance | null>>>({});
  const scroll = useRef<ScrollViewInstance>(null);
  const problems = reviewProblems(rows);
  const raised = isIn(RAISED_STATES, limitAt);
  const ceiling = isIn(CEILING_STATES, limitAt);
  const sample =
    limitAt === 'roomLeft'
      ? PLAN_SAMPLES.roomLeft
      : raised
        ? PLAN_RAISED
        : ceiling
          ? read != null
            ? PLAN_CEILING.pasted
            : PLAN_CEILING.picked
          : isIn(OVER_LIMIT_STATES, limitAt)
            ? read != null
              ? PLAN_SAMPLES.pasted
              : PLAN_SAMPLES.overLimit
            : null;
  const limit = raised ? PLAN_RAISED.limit : ceiling ? CEILING : PLAN.limit;
  const places = rows.reduce((sum, row) => sum + row.places, 0) + (sample?.places ?? 0);
  const plan = sample == null ? null : planRoom(sample.listed, count + places, limit);
  /** sc-181860: the lowest plan with room for them all, named after the ways past; a raised limit and the ceiling name none. */
  const lift =
    plan == null || raised || ceiling
      ? null
      : liftLine('people', lifterOf('people', 'free', plan.after));

  useEffect(() => {
    if (!adding || start === 'adding') return;
    const wait = setTimeout(() => onAdded(count), ADDING_MS);
    return () => clearTimeout(wait);
  }, [adding, start, count, onAdded]);

  const firstProblem = () => {
    const row = rows.find(rowToFix) ?? rows.find((one) => one.listed);
    if (row == null) return;
    const card = cards.current[row.key];
    card?.measureLayout(scroll.current as never, (_x, y) =>
      scroll.current?.scrollTo({ y: Math.max(0, y - 12) }),
    );
    const p = rowProblems(row);
    const which = p.name != null ? 'name' : p.number ? 'phone' : p.email != null ? 'email' : 'name';
    const field = fields.current[`${row.key}.${which}`];
    if (field != null) focusChecked({ current: field });
  };
  const fieldRef = (key: string): RefObject<TextInputInstance | null> => ({
    get current() {
      return fields.current[key] ?? null;
    },
    set current(node) {
      fields.current[key] = node;
    },
  });
  const add = () => {
    if (problems.fix > 0) {
      setPressed(true);
      firstProblem();
      return;
    }
    if (plan?.over === true) {
      setRefused(true);
      return;
    }
    setFailed(null);
    setAdding(true);
  };
  const change = (key: string, next: Partial<ReviewRow>) =>
    setRows(rows.map((row) => (row.key === key ? { ...row, ...next } : row)));
  const remove = (key: string) => {
    setRows(rows.filter((row) => row.key !== key));
    setCount(Math.max(0, count - 1));
  };
  const discard: AskProps | null = discarding
    ? {
        title: read != null ? say.discardPasted(count) : say.discardPicked(count),
        line: read != null ? W.discardPastedLine : W.discardPickedLine,
        keep: { label: W.keepReviewing, testID: 'guests.review.keep' },
        confirm: { label: W.discard, removes: true, testID: 'guests.review.discard' },
        onKeep: () => setDiscarding(false),
        onConfirm: onClose,
        width: ASK_WIDTH,
      }
    : null;
  const choosingRow = rows.find((row) => row.key === choosing);
  const chosenAt = choosingRow?.numberAt ?? 0;

  const foot =
    rows.length === 0 ? null : (
      <View style={styles.footParts}>
        {pressed && problems.fix > 0 && <AlertLine text={say.fixRows(problems.fix)} />}
        {plan != null && !plan.over && <RoomLeft room={plan.room} />}
        {plan?.over === true && (
          <Amber
            title={raised ? say.raisedTitle : ceiling ? say.ceilingTitle : W.planAllows}
            testID="guests.review.limit"
          >
            {raised && <AmberLine ink text={say.raisedUntil} />}
            <Text size={14} weight="medium" style={[styles.secondary, styles.figures]}>
              {figureOf(plan.after, raised, ceiling)}
            </Text>
            <AmberLine ink text={say.makeRoom(sample?.listed ?? 0, plan.after - limit)} />
            <AmberLine ink text={`· ${W.removeRows}`} />
            <AmberLine ink text={`· ${W.removeOnWeb}`} />
            {lift != null && <AmberLine ink text={lift} />}
            {!ceiling && <PlanWay asks={asks} asked={asked} onAsk={() => setAsked(true)} />}
          </Amber>
        )}
        {adding ? (
          <View
            style={styles.busy}
            accessible
            accessibilityRole="button"
            accessibilityState={{ busy: true, disabled: true }}
            accessibilityLabel={say.adding(count)}
          >
            <TurningMark side={18} />
            <Text size={16} weight="semibold" accessible={false} style={styles.white}>
              {say.adding(count)}
            </Text>
          </View>
        ) : (
          <Pill
            label={read != null && count === 1 ? W.addGuest : say.addMany(count)}
            onPress={add}
            testID="guests.review.add"
          />
        )}
      </View>
    );

  return (
    <PinnedScreen
      open={open}
      title={read != null ? W.pastedList : W.fromContacts}
      opener={opener}
      onCancel={() => (rows.length > 0 ? setDiscarding(true) : onClose())}
      ask={discard}
      over={
        choosing != null
          ? {
              layer: (
                <SheetLayer onClose={() => setChoosing(null)} label={W.cancel}>
                  <SheetBody
                    title={W.chooseNumber}
                    close={W.cancel}
                    onClose={() => setChoosing(null)}
                  >
                    <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
                      {W.onlyChosen}
                    </Text>
                    <View accessibilityRole="radiogroup">
                      {numbersOf(choosingRow).map((n, index) => (
                        <Pressable
                          key={n.number}
                          onPress={() => {
                            const [, ...rest] = n.number.split(' ');
                            change(
                              choosingRow?.key ?? '',
                              read != null
                                ? { numberAt: index, ...chosenNumber(n.number) }
                                : { numberAt: index, number: rest.join(' '), saved: n.number },
                            );
                          }}
                          style={({ pressed: down }) => [styles.numberRow, down && styles.pressed]}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: chosenAt === index }}
                          accessibilityLabel={`${n.number}, ${n.label}`}
                          testID={`guests.review.number.${index}`}
                        >
                          <LineIcon name="phone" />
                          <View style={styles.grow}>
                            <Text
                              size={16}
                              weight="semibold"
                              accessible={false}
                              style={styles.figures}
                            >
                              {n.number}
                            </Text>
                            <Text
                              size={14}
                              weight="medium"
                              accessible={false}
                              style={styles.secondary}
                            >
                              {n.label}
                            </Text>
                          </View>
                          <RadioMark on={chosenAt === index} />
                        </Pressable>
                      ))}
                    </View>
                    <Pill
                      label={W.useThisNumber}
                      onPress={() => setChoosing(null)}
                      testID="guests.review.number.use"
                    />
                  </SheetBody>
                </SheetLayer>
              ),
              onClose: () => setChoosing(null),
            }
          : refused
            ? {
                layer: (
                  <SheetLayer onClose={() => setRefused(false)} label={W.backToList} alert>
                    <SheetBody
                      title={W.notAddedTitle}
                      close={W.backToList}
                      onClose={() => setRefused(false)}
                    >
                      <Refused
                        after={plan?.after ?? 0}
                        people={count}
                        companions={places}
                        listed={sample?.listed ?? 0}
                        raised={raised}
                        ceiling={ceiling}
                        lift={lift}
                        way={
                          ceiling ? null : (
                            <PlanWay asks={asks} asked={asked} onAsk={() => setAsked(true)} />
                          )
                        }
                      />
                      <Pill
                        label={W.backToList}
                        onPress={() => setRefused(false)}
                        testID="guests.review.backToList"
                      />
                    </SheetBody>
                  </SheetLayer>
                ),
                onClose: () => setRefused(false),
              }
            : null
      }
      foot={foot}
      scrollRef={scroll}
      testID="guests.review"
    >
      {rows.length === 0 ? (
        <View style={styles.removed}>
          <Text size={17} weight="semibold" style={styles.lines}>
            {read != null ? W.pastedAllRemoved : W.allRemoved}
          </Text>
          {read == null && (
            <Pill
              label={W.pickFromContacts}
              kind="secondary"
              glyph="users"
              height={48}
              full={false}
              onPress={onPickAgain}
              testID="guests.review.pickAgain"
            />
          )}
        </View>
      ) : (
        <>
          {failed === 'failed' && (
            <View style={styles.tight}>
              <AlertLine text={W.notAdded} />
              <AmberLine text={W.everyoneKept} />
            </View>
          )}
          {failed === 'offline' && (
            <View style={styles.tight}>
              <AlertLine text={W.offline} />
              <AmberLine text={W.offlineKept} />
            </View>
          )}
          <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
            {read != null ? say.fromYourPaste(count) : say.fromYourContacts(count)}
          </Text>
          {start === 'over250' && (
            <Amber title={W.only250}>
              <AmberLine text={say.firstOf(312)} />
            </Amber>
          )}
          {read?.over != null && (
            <Amber title={null} testID="guests.review.over250">
              <AmberLine ink text={say.pastedOver(read.over.last)} />
            </Amber>
          )}
          {(problems.fix > 0 || problems.listed > 0) && (
            <Pressable
              onPress={firstProblem}
              style={({ pressed: down }) => [styles.summary, down && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={say.problems(problems.fix, problems.listed)}
              testID="guests.review.problems"
            >
              <Glyph name="alert" size={16} ink={tokens.colorBroken} weight={2.2} />
              <Text size={14.5} weight="semibold" accessible={false} style={styles.grow}>
                {say.problems(problems.fix, problems.listed)}
              </Text>
              <Glyph name="chevron" size={15} ink={tokens.colorInkTertiary} weight={2.3} />
            </Pressable>
          )}
          {rows.map((row, index) => {
            const problem = rowProblems(row);
            const fix = rowToFix(row);
            const named = row.name.trim() === '' ? W.fullName : row.name;
            const numbers = numbersOf(row);
            return (
              <View
                key={row.key}
                ref={(node) => {
                  cards.current[row.key] = node;
                }}
                style={[styles.card, fix && styles.cardFix]}
                testID={`guests.review.${row.key}`}
              >
                <View style={styles.cardTop}>
                  <Text size={13} weight="semibold" style={[styles.secondary, styles.figures]}>
                    {say.ofPicked(index + 1, count)}
                  </Text>
                  <Pills fix={fix} listed={row.listed} />
                  <View style={styles.grow} />
                  <TextAction
                    label={W.remove}
                    plain
                    onPress={() => remove(row.key)}
                    accessibilityLabel={`${W.remove} ${named}`}
                    testID={`guests.review.${row.key}.remove`}
                  />
                </View>
                <GuestField
                  label={W.fullName}
                  value={row.name}
                  onChange={(name) => change(row.key, { name })}
                  error={problem.name}
                  grows
                  fieldRef={fieldRef(`${row.key}.name`)}
                  testID={`guests.review.${row.key}.name`}
                />
                <PhoneField
                  country={row.country}
                  number={row.number}
                  onCountry={(country) => change(row.key, { country })}
                  onNumber={(number) =>
                    change(row.key, {
                      number,
                      unreadable: row.unreadable && phoneCheck(number, row.country) != null,
                    })
                  }
                  error={problem.number ? say.unreadable(countryName(row.country)) : null}
                  {...(row.saved != null && !problem.number
                    ? { help: say.savedAs(row.saved) }
                    : {})}
                  fieldRef={fieldRef(`${row.key}.phone`)}
                  testID={`guests.review.${row.key}.phone`}
                />
                {numbers.length > 1 && (
                  <View>
                    <Text size={13.5} weight="medium" style={[styles.secondary, styles.figures]}>
                      {read != null
                        ? say.lineNumberOf(row.numberAt + 1, numbers.length)
                        : say.numberOf(
                            numbers[row.numberAt]?.label ?? '',
                            row.numberAt + 1,
                            numbers.length,
                          )}
                    </Text>
                    <TextAction
                      label={W.chooseAnother}
                      onPress={() => setChoosing(row.key)}
                      testID={`guests.review.${row.key}.choose`}
                    />
                  </View>
                )}
                {problem.number && (
                  <TextAction
                    label={W.clearNumber}
                    onPress={() => change(row.key, { number: '', saved: null })}
                    testID={`guests.review.${row.key}.clear`}
                  />
                )}
                <GuestField
                  label={W.emailAddress}
                  value={row.email}
                  onChange={(email) => change(row.key, { email })}
                  error={problem.email}
                  optional
                  keyboard="email-address"
                  fieldRef={fieldRef(`${row.key}.email`)}
                  testID={`guests.review.${row.key}.email`}
                />
                {problem.email != null && (
                  <TextAction
                    label={W.clearEmail}
                    onPress={() => change(row.key, { email: '' })}
                    testID={`guests.review.${row.key}.clearEmail`}
                  />
                )}
                {row.listed && (
                  <Text size={13.5} weight="medium" style={[styles.attention, styles.small]}>
                    {say.stillAdded(named)}
                  </Text>
                )}
                <Stepper
                  count={row.places}
                  onChange={(places) => change(row.key, { places })}
                  name={named}
                />
              </View>
            );
          })}
        </>
      )}
    </PinnedScreen>
  );
}

function RoomLeft({ room }: { room: number }) {
  useReadOut(say.roomFor(room));

  return (
    <Text size={15} weight="semibold" style={styles.figures} testID="guests.review.room">
      {say.roomFor(room)}
    </Text>
  );
}

function Refused({
  after,
  people,
  companions,
  listed,
  raised,
  ceiling,
  lift,
  way,
}: {
  after: number;
  people: number;
  companions: number;
  listed: number;
  raised: boolean;
  ceiling: boolean;
  lift: string | null;
  way: ReactNode;
}) {
  const notAdded = say.notAddedLine(people, companions, listed);
  useReadOut(raised ? `${notAdded} ${say.raisedTitle}. ${say.raisedUntil}` : notAdded);

  return (
    <View style={styles.tight} accessibilityRole="alert">
      <Text size={16} weight="semibold" style={styles.lines}>
        {notAdded}
      </Text>
      {raised && <ContactsRaisedDetails title={say.raisedTitle} line={say.raisedUntil} />}
      <Text size={14} weight="medium" style={[styles.secondary, styles.figures]}>
        {figureOf(after, raised, ceiling)}
      </Text>
      <DoneLine text={W.listKept} size={14.5} />
      <AmberLine ink text={`· ${W.removeRows}`} />
      <AmberLine ink text={`· ${W.removeOnWeb}`} />
      {lift != null && <AmberLine ink text={lift} />}
      {way}
    </View>
  );
}

const styles = StyleSheet.create({
  view: { alignItems: 'flex-start' },
  fill: { flexGrow: 1, flexShrink: 1 },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  white: { color: tokens.colorInkOnDark },
  broken: { color: tokens.colorBroken },
  attention: { color: tokens.colorAttentionText },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  lines: { lineHeight: 15 * 1.45 },
  small: { lineHeight: 13.5 * 1.4 },
  tight: { gap: 6 },
  body: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.space5xl,
  },
  foot: {
    gap: 8,
    paddingTop: 12,
    paddingHorizontal: tokens.spaceXxl,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  footParts: { gap: 8 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ruleLine: { flex: 1, height: 1, backgroundColor: tokens.colorBorder },
  companion: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  companionBlock: { gap: 4 },
  stepper: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center', gap: 10 },
  round: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    borderWidth: 1.5,
    borderColor: tokens.colorControlBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  minus: { width: 14, height: 2.4, borderRadius: 1.2 },
  stepCount: { minWidth: 24, textAlign: 'center' },
  pill: {
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    borderRadius: 12,
  },
  pillFix: { backgroundColor: tokens.colorBrokenTint },
  pillListed: { backgroundColor: tokens.colorAttentionTint },
  card: {
    gap: 8,
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  cardFix: { borderWidth: 1.5, borderColor: tokens.colorBroken },
  cardTop: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  summary: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
  },
  busy: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: 26,
    backgroundColor: tokens.colorAccent,
    opacity: 0.8,
  },
  removed: { paddingTop: 140, gap: 14, alignItems: 'flex-start' },
  numberRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
