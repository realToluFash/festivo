import { setStringAsync } from 'expo-clipboard';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, QuietButton, SecondaryButton } from '../../components/Buttons.tsx';
import { NoteBox } from '../../components/EventEdits.tsx';
import { Field, FieldError, TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { ListPicker } from '../../components/ListPicker.tsx';
import { readOut } from '../../components/ReadOut.tsx';
import {
  SHEET_GRABBER_STRIP,
  Sheet,
  SheetActions,
  SheetScrollView,
} from '../../components/Sheet.tsx';
import { Skeleton } from '../../components/Skeleton.tsx';
import { ShapeMark } from '../../components/StatusMark.tsx';
import { PageToast } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { useKeyboardTopAhead } from '../../components/keyboardWatch.ts';
import { sheetRoomAboveKeys, sidewaysRulesBox } from '../../kit/noteBox.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { NoticeLines, UnreachableMark, noticeWords } from '../shiftNotices/ShiftNotices.tsx';
import { SW, afterResend, reachTallyOf, stateWordOf } from '../shiftNotices/shiftNoticesModel.ts';
import { StatusShape } from '../staffLink/StaffLinkScreen.tsx';
import { refusalOf } from '../messages/SoirelyStop.ts';
import { StopNotice, StopRefusalLine } from '../messages/SoirelyStopParts.tsx';
import { type OnRoster, shiftWithMore } from '../staffLink/StaffRosterModel.ts';
import {
  type Brief,
  type BriefingStart,
  type BriefingState,
  type Check,
  type Person,
  type Side,
  type Target,
  BW,
  ISSUE_MS,
  SAMPLE_LINK,
  afterBriefCopy,
  afterBriefMark,
  briefingStart,
  checkOf,
  countLine,
  dueAll,
  dueChanged,
  fitRules,
  noMobileFor,
  noteOf,
  offersOf,
  onShift,
  pressBriefingSend,
  QUIET_ENDS,
  resultLines,
  sendTo,
  stoppedFor,
} from './briefingModel.ts';

const BRIEFS: readonly Brief[] = ['read', 'sent', 'changed', 'none'];

export interface BriefingParts {
  card: ReactNode;
  row: (
    one: OnRoster,
  ) => { words: string; below: ReactNode; after: ReactNode; cant: boolean } | null;
  panels: ReactNode;
  demo: ReactNode;
  restart: () => void;
  /** The roster's people with their briefing, and the way a change to them is kept (sc-4333's notices). */
  people: Person[];
  commit: (next: Person[]) => void;
}

const NO_BRIEF = {
  brief: 'none',
  heldText: false,
  waitText: false,
  channel: 'sms',
  briefCopy: null,
} as const;

type Extra = Pick<Person, 'brief' | 'heldText' | 'waitText' | 'channel' | 'briefCopy'>;

function extrasOf(people: readonly Person[]): Record<string, Extra> {
  return Object.fromEntries(
    people.map((one) => [
      one.id,
      {
        brief: one.brief,
        heldText: one.heldText,
        waitText: one.waitText,
        channel: one.channel,
        briefCopy: one.briefCopy,
      },
    ]),
  );
}

/** The briefing on the roster (sc-3917, on a phone sc-138190): the card above it, its mark and buttons on each row, and its panels docked on a tablet on its side, centred upright, and a bottom sheet that scrolls on a phone. The roster keeps each row's link status; a briefing copy or send hands its change back through `hold`. */
export function useBriefing(
  state: string | null,
  first: BriefingStart | null,
  roster: readonly OnRoster[],
  hold: (next: Person[]) => void,
  fresh: () => BriefingStart = () => briefingStart(state as BriefingState),
): BriefingParts | null {
  const [opening] = useState(() => first ?? briefingStart('populated'));
  const [extras, setExtras] = useState(() => extrasOf(opening.people));
  const [side, setSide] = useState<Side>(opening.side);
  const [rules, setRules] = useState(opening.rules);
  const [draft, setDraft] = useState<string>(opening.draft ?? opening.rules);
  const [cut, setCut] = useState(opening.cut);
  const [saved, setSaved] = useState(opening.saved);
  const [notSaved, setNotSaved] = useState(false);
  const [savingRules, setSavingRules] = useState(false);
  const [busy, setBusy] = useState(opening.busy);
  const [missed, setMissed] = useState(opening.missed);
  const [handHeld, setHandHeld] = useState(opening.handHeld);
  const [checkAt, setCheckAt] = useState(opening.checkAt);
  const [stuck, setStuck] = useState(opening.checkAt === 'loading');
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [result, setResult] = useState(opening.result);
  const [clipFails, setClipFails] = useState(opening.copy === 'refused');
  const [toast, setToast] = useState<string | null>(null);
  const [soirelyStop, setSoirelyStop] = useState(opening.soirelyStop);
  const [stopRefusedAt, setStopRefusedAt] = useState<Target | null>(null);
  const opener = useRef<ViewInstance | null>(null);
  const { kind, width, height } = useLayout();
  const insets = useSafeAreaInsets();
  const room = sheetRoomAboveKeys(useKeyboardTopAhead(), insets.top);

  useEffect(() => {
    if (side?.kind !== 'check' || checkAt !== 'loading' || stuck) return undefined;
    const timer = setTimeout(() => setCheckAt('shown'), ISSUE_MS);
    return () => clearTimeout(timer);
  }, [side, checkAt, stuck]);

  if (state == null || first == null) return null;

  const people: Person[] = roster.map((one) => ({ ...one, ...(extras[one.id] ?? NO_BRIEF) }));
  const manage = first.access === 'manage';
  const offers = offersOf(first);
  const { acts, sends } = offers;
  const all = dueAll(people);
  const changed = dueChanged(people);
  const { tally, unreachable } = reachTallyOf(people);
  const shown = (id: string) => people.find((one) => one.id === id) as Person;
  const sidewaysRoom =
    kind === 'phone' && width > height && side?.kind === 'rules' && side.editing ? room : null;

  function commit(next: Person[]) {
    setExtras(extrasOf(next));
    hold(next);
  }

  function restart() {
    const again = fresh();
    setExtras(extrasOf(again.people));
    setSide(again.side);
    setRules(again.rules);
    setDraft(again.draft ?? again.rules);
    setCut(again.cut);
    setSaved(again.saved);
    setNotSaved(false);
    setBusy(again.busy);
    setMissed(again.missed);
    setHandHeld(again.handHeld);
    setCheckAt(again.checkAt);
    setStuck(again.checkAt === 'loading');
    setSending(false);
    setSendFailed(false);
    setResult(again.result);
    setClipFails(again.copy === 'refused');
    setToast(null);
    setSoirelyStop(again.soirelyStop);
    setStopRefusedAt(null);
  }

  function say(words: string, shownToo = false) {
    readOut(words);
    if (shownToo) setToast(words);
  }

  function open(next: Side) {
    setSaved(false);
    setCut(false);
    if (next?.kind === 'check') {
      setStuck(false);
      setSendFailed(false);
      setCheckAt('loading');
    }
    setSide(next);
  }

  function askSend(target: Target) {
    const pressed = pressBriefingSend(soirelyStop, target);
    setSoirelyStop(pressed.soirelyStop);
    setStopRefusedAt(pressed.refusedAt);
    if (pressed.check == null) {
      setResult(null);
      return;
    }
    open({ kind: 'check', target: pressed.check });
  }

  function change(id: string, to: (one: Person) => Person) {
    commit(people.map((one) => (one.id === id ? to(one) : one)));
  }

  async function copy(id: string) {
    if (busy != null) return;
    setBusy(id);
    setMissed(null);
    if (handHeld?.id === id) setHandHeld(null);
    if (first?.copy === 'slow') return;
    await new Promise((resolve) => setTimeout(resolve, ISSUE_MS));
    if (first?.copy === 'notIssued') {
      setBusy(null);
      setMissed(id);
      say(BW.notCopied);
      return;
    }
    const refused =
      clipFails ||
      (await setStringAsync(SAMPLE_LINK).then(
        () => false,
        () => true,
      ));
    setBusy(null);
    change(id, afterBriefCopy);
    if (!refused) {
      say(BW.copied, true);
      return;
    }
    setHandHeld({ id, url: SAMPLE_LINK });
    say(BW.refused);
  }

  function mark(id: string) {
    change(id, afterBriefMark);
    if (handHeld?.id === id) setHandHeld(null);
    say(BW.marked(shown(id).name), true);
  }

  const target = side?.kind === 'check' ? side.target : null;
  const due =
    target == null
      ? []
      : target === 'all'
        ? all
        : target === 'changed'
          ? changed
          : people.filter((one) => one.id === target);
  const costs =
    target == null
      ? null
      : checkOf(due, noMobileFor(people, target), first.balance, {
          stopped: stoppedFor(people, target),
          quiet: first.quiet,
        });
  const verb =
    target === 'all'
      ? BW.sendAll(costs?.people ?? 0)
      : target === 'changed'
        ? BW.sendChanged(costs?.people ?? 0)
        : BW.sendAgain;

  function sendNow() {
    if (costs == null || sending || checkAt !== 'shown') return;
    setSending(true);
    setTimeout(() => {
      setSending(false);
      if (first?.sendFails === true) {
        setSendFailed(true);
        say(BW.sendFailed);
        return;
      }
      const sent = sendTo(people, due, costs);
      const held = new Set([...sent.held, ...sent.waits]);
      commit(
        afterResend(
          sent.people,
          due.map((one) => one.id).filter((id) => !held.has(id)),
        ),
      );
      setSide(null);
      const lines = resultLines(
        sent.sent,
        costs.noMobile,
        sent.held.length,
        costs.stopped,
        sent.waits.length,
      );
      setResult({ lines, held: sent.held });
      say(lines.join(' '));
    }, ISSUE_MS);
  }

  function typed(next: string) {
    const fitted = fitRules(draft, next);
    setDraft(fitted.text);
    if (sidewaysRoom != null) setNotSaved(false);
    if (fitted.cut) {
      setCut(true);
      say(BW.cut);
    } else if (cut) setCut(false);
  }

  const card = (
    <View style={styles.card} testID="briefing.card">
      <Text size={tokens.typeTitleSection.size} weight="bold" accessibilityRole="header">
        {BW.card}
      </Text>
      <Text size={15} style={styles.secondary}>
        {BW.cardLine}
      </Text>
      {!manage && (
        <View style={styles.inline} testID="briefing.readOnly">
          <Glyph name="lock" size={16} ink={tokens.colorInkSecondary} />
          <Text size={15} weight="medium" style={[styles.secondary, styles.shrink]}>
            {BW.lock}
          </Text>
        </View>
      )}
      <View
        style={styles.tally}
        accessible
        accessibilityLabel={tallyWords(tally, unreachable)}
        testID="briefing.tally"
      >
        {BRIEFS.map((brief) => (
          <View key={brief} style={styles.inline}>
            <BriefMark brief={brief} />
            <Text size={15} weight="medium" accessible={false}>
              {BW.tally[brief]}
            </Text>
            <Text size={15} weight="bold" accessible={false}>
              {String(tally[brief])}
            </Text>
          </View>
        ))}
        {unreachable > 0 && (
          <View style={styles.inline} testID="briefing.tally.unreachable">
            <UnreachableMark />
            <Text size={15} weight="medium" accessible={false} style={styles.attention}>
              {SW.cantWord}
            </Text>
            <Text size={15} weight="bold" accessible={false}>
              {String(unreachable)}
            </Text>
          </View>
        )}
      </View>
      {acts && sends && <StopNotice stop={soirelyStop} testID="briefing.soirelyStop.notice" />}
      {acts && (
        <View style={styles.acts}>
          {sends && all.length > 0 && (
            <PrimaryButton
              label={BW.sendAll(all.length)}
              onPress={() => askSend('all')}
              paired
              testID="briefing.send"
            />
          )}
          {sends && changed.length > 0 && (
            <SecondaryButton
              label={BW.sendChanged(changed.length)}
              onPress={() => askSend('changed')}
              paired
              testID="briefing.changed"
            />
          )}
          {(stopRefusedAt === 'all' || stopRefusedAt === 'changed') && (
            <View style={styles.wholeRow}>
              <StopRefusalLine
                refusal={refusalOf('briefing')}
                press={soirelyStop?.refused ?? 0}
                testID="briefing.soirelyStop.refused"
              />
            </View>
          )}
          <SecondaryButton
            ref={opener}
            label={BW.copy}
            onPress={() => open({ kind: 'copy' })}
            paired
            testID="briefing.copy"
          />
        </View>
      )}
      <View style={styles.acts}>
        <QuietButton
          label={offers.rules}
          onPress={() => open({ kind: 'rules', editing: false })}
          testID="briefing.rules"
        />
        <QuietButton
          label={offers.preview}
          onPress={() => open({ kind: 'preview', id: onShift(people)[0]?.id ?? 'chinedu' })}
          testID="briefing.preview"
        />
      </View>
      {result != null && (
        <View style={styles.result} testID="briefing.result">
          <View style={styles.inline}>
            <Glyph name="tick" size={18} ink={tokens.colorAccentText} />
            <Text size={15} weight="semibold" style={styles.shrink}>
              {result.lines.join(' ')}
            </Text>
          </View>
          {result.held.map((id) => (
            <CopyRow
              key={id}
              one={shown(id)}
              acts={acts}
              busy={busy === id}
              missed={missed === id}
              handHeld={handHeld?.id === id ? handHeld.url : null}
              onCopy={() => void copy(id)}
              onMark={() => mark(id)}
              brief={false}
            />
          ))}
          <QuietButton
            label={BW.dismiss}
            onPress={() => setResult(null)}
            testID="briefing.result.dismiss"
          />
        </View>
      )}
    </View>
  );

  function row(onRoster: OnRoster) {
    const one = shown(onRoster.id);
    const unreachable = stateWordOf(one);
    const word = unreachable ?? BW.tally[one.brief];
    const note = noteOf(one);
    const heard = [word, note, noticeWords(one)].filter(Boolean).join('. ');
    const rowActs = acts && one.brief === 'changed' && one.mobile != null;
    const after = (
      <>
        {rowActs && (
          <View style={styles.rowActs}>
            {sends && !one.heldText && !one.waitText && one.stopped !== true && (
              <SecondaryButton
                label={BW.sendAgain}
                accessibilityLabel={BW.forBriefing(BW.sendAgain, one.name)}
                onPress={() => askSend(one.id)}
                paired
                testID={`briefing.row.${one.id}.again`}
              />
            )}
            <SecondaryButton
              label={BW.copy}
              accessibilityLabel={BW.forBriefing(BW.copy, one.name)}
              off={busy === one.id}
              onPress={() => void copy(one.id)}
              paired
              testID={`briefing.row.${one.id}.copy`}
            />
            {one.briefCopy != null && !one.briefCopy.marked && (
              <QuietButton
                label={BW.markSent}
                onPress={() => mark(one.id)}
                testID={`briefing.row.${one.id}.mark`}
              />
            )}
          </View>
        )}
        {stopRefusedAt === one.id && (
          <StopRefusalLine
            refusal={refusalOf('briefing')}
            press={soirelyStop?.refused ?? 0}
            testID={`briefing.row.${one.id}.soirelyStop.refused`}
          />
        )}
        {missed === one.id && one.brief === 'changed' && <Missed />}
        {handHeld?.id === one.id && side?.kind !== 'copy' && result == null && (
          <View style={styles.rowActs}>
            <HandHeld one={one} url={handHeld.url} />
          </View>
        )}
      </>
    );

    return {
      words: heard,
      cant: one.cant != null,
      below: (
        <>
          <View style={styles.inline} testID={`briefing.row.${one.id}`}>
            {unreachable == null ? <BriefMark brief={one.brief} /> : <UnreachableMark />}
            <Text
              size={14}
              weight="semibold"
              accessible={false}
              style={[styles.shrink, unreachable != null && styles.attention]}
            >
              {word}
            </Text>
          </View>
          {note != null && (
            <Text
              size={14}
              weight="medium"
              accessible={false}
              style={styles.secondary}
              testID={`briefing.row.${one.id}.note`}
            >
              {note}
            </Text>
          )}
          <NoticeLines one={one} />
          {one.briefCopy != null && one.brief === 'changed' && <CopiedLine one={one} />}
        </>
      ),
      after,
    };
  }

  const panels = (
    <>
      <Sheet
        open={side != null}
        onClose={() => setSide(null)}
        scrimLabel={BW.close}
        held={sending}
        opener={opener}
        docked
        testID="briefing.sheet"
      >
        <Panels phone={kind === 'phone'} tight={sidewaysRoom != null}>
          {side?.kind === 'copy' && (
            <CopyPanel
              people={people}
              loading={first.loading}
              acts={acts}
              busy={busy}
              missed={missed}
              handHeld={handHeld}
              onCopy={(id) => void copy(id)}
              onMark={mark}
              onClose={() => setSide(null)}
            />
          )}
          {side?.kind === 'rules' && (
            <RulesPanel
              rules={rules}
              draft={side.editing ? draft : null}
              room={sidewaysRoom}
              manage={acts}
              cut={cut}
              saved={saved}
              failed={notSaved}
              saving={savingRules}
              onEdit={() => {
                setDraft(rules);
                setSaved(false);
                setNotSaved(false);
                setSide({ kind: 'rules', editing: true });
              }}
              onType={typed}
              onSave={() => {
                if (first.saveFails) {
                  if (savingRules) return;
                  setNotSaved(false);
                  setSavingRules(true);
                  setTimeout(() => {
                    setSavingRules(false);
                    setNotSaved(true);
                  }, ISSUE_MS);
                  return;
                }
                setRules(draft.trim());
                setSaved(true);
                setSide({ kind: 'rules', editing: false });
                say(BW.saved);
              }}
              onCancel={() => {
                setCut(false);
                setNotSaved(false);
                setSide({ kind: 'rules', editing: false });
              }}
              onClose={() => setSide(null)}
            />
          )}
          {side?.kind === 'preview' && (
            <PreviewPanel
              people={people}
              one={shown(side.id)}
              rules={rules}
              onPick={(id) => setSide({ kind: 'preview', id })}
              onClose={() => setSide(null)}
            />
          )}
          {side?.kind === 'check' && costs != null && (
            <CheckPanel
              costs={costs}
              at={checkAt}
              verb={verb}
              billing={first.billing}
              sending={sending}
              failed={sendFailed}
              onRetry={() => setCheckAt('loading')}
              onSend={sendNow}
              onCopy={() => setSide({ kind: 'copy' })}
              onAsk={() => setToast(`${BW.askOwner} has its own design (sc-3963).`)}
              onCancel={() => setSide(null)}
            />
          )}
        </Panels>
      </Sheet>
      {toast != null && (
        <PageToast
          words={toast}
          onClose={() => setToast(null)}
          bottom={insets.bottom + tokens.spaceXl}
        />
      )}
    </>
  );

  const demo = (
    <SecondaryButton
      label={clipFails ? 'The clipboard refuses · on' : 'The clipboard refuses'}
      onPress={() => setClipFails(!clipFails)}
      testID="briefing.demo.clipboard"
    />
  );

  return { card, row, panels, demo, restart, people, commit };
}

/** On a phone the panel scrolls under its grabber, so with the keys up every line of it, the count and Save changes among them, can be reached (sc-138190). */
function Panels({
  phone,
  tight,
  children,
}: {
  phone: boolean;
  tight: boolean;
  children: ReactNode;
}) {
  if (!phone) return <View style={styles.sheet}>{children}</View>;

  return (
    <SheetScrollView
      holdsHeading
      style={styles.shrink}
      contentContainerStyle={[styles.sheet, styles.sheetPhone, tight && styles.sheetTight]}
    >
      {children}
    </SheetScrollView>
  );
}

function tallyWords(tally: Record<Brief, number>, unreachable: number): string {
  return [
    ...BRIEFS.map((brief) => `${BW.tally[brief]} ${tally[brief]}`),
    ...(unreachable > 0 ? [`${SW.cantWord} ${unreachable}`] : []),
  ].join(', ');
}

/** sc-4333's four marks, told apart by shape: a filled tick, an open tick, a dashed ring and a heavy amber ring. */
export function BriefMark({ brief, side = 16 }: { brief: Brief; side?: number }) {
  const round = { width: side, height: side, borderRadius: side / 2 };
  if (brief === 'read') return <ShapeMark kind="yes" side={side} ink={tokens.colorAccent} />;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.ring,
        round,
        brief === 'none' && styles.ringDashed,
        brief === 'changed' && styles.ringHeavy,
      ]}
    >
      {brief === 'sent' && (
        <Glyph name="tick" size={Math.round(side * 0.6)} ink={tokens.colorAccent} weight={3.4} />
      )}
    </View>
  );
}

function CopiedLine({ one }: { one: Person }) {
  if (one.briefCopy == null) return null;

  return (
    <View style={styles.inline}>
      <StatusShape shape={one.briefCopy.marked ? 'sent' : 'copied'} side={14} />
      <Text size={14} style={[styles.secondary, styles.shrink]}>
        {one.briefCopy.marked ? BW.markedBy(one.briefCopy.trail) : BW.copiedBy(one.briefCopy.trail)}
      </Text>
    </View>
  );
}

function Missed() {
  return (
    <View style={[styles.inline, styles.rowActs]}>
      <Glyph name="alert" size={16} ink={tokens.colorBrokenText} />
      <Text size={14} weight="semibold" style={[styles.broken, styles.shrink]}>
        {BW.notCopied}
      </Text>
    </View>
  );
}

/** The issued link the clipboard refused, to copy by hand. */
function HandHeld({ one, url }: { one: Person; url: string }) {
  return (
    <View style={styles.held}>
      <View style={styles.inline}>
        <Glyph name="alert" size={16} ink={tokens.colorBrokenText} />
        <Text size={14} weight="semibold" style={[styles.broken, styles.shrink]}>
          {BW.refused}
        </Text>
      </View>
      <Field label={BW.linkFor(one.name)}>
        <TextField
          value={url}
          accessibilityLabel={BW.linkFor(one.name)}
          submitting
          selectTextOnFocus
          testID={`briefing.held.${one.id}`}
        />
      </Field>
    </View>
  );
}

function CopyRow({
  one,
  acts,
  busy,
  missed,
  handHeld,
  onCopy,
  onMark,
  brief = true,
}: {
  one: Person;
  acts: boolean;
  busy: boolean;
  missed: boolean;
  handHeld: string | null;
  onCopy: () => void;
  onMark: () => void;
  brief?: boolean;
}) {
  const note = noteOf(one);

  return (
    <View style={styles.copyRow} testID={`briefing.copy.${one.id}`}>
      <Text size={16} weight="semibold">
        {one.name}
      </Text>
      {brief && (
        <View style={styles.inline}>
          <Text size={14} style={[styles.secondary, styles.shrink]}>
            {[one.job, shiftWithMore(one), one.station].filter(Boolean).join(' · ')}
          </Text>
          <View style={styles.pill}>
            <Text size={12} weight="semibold" style={styles.secondary}>
              {BW.notBuilt}
            </Text>
          </View>
        </View>
      )}
      {brief && (
        <View style={styles.inline}>
          <BriefMark brief={one.brief} side={14} />
          <Text size={14} weight="semibold" style={styles.shrink}>
            {[BW.tally[one.brief], note].filter(Boolean).join(' · ')}
          </Text>
        </View>
      )}
      <CopiedLine one={one} />
      {missed && <Missed />}
      {handHeld != null && <HandHeld one={one} url={handHeld} />}
      {acts && one.mobile != null && (
        <View style={styles.acts}>
          <SecondaryButton
            label={BW.copy}
            accessibilityLabel={`${BW.copy}: ${one.name}`}
            off={busy}
            onPress={onCopy}
            paired
            testID={`briefing.copy.${one.id}.copy`}
          />
          {one.briefCopy != null && !one.briefCopy.marked && (
            <QuietButton
              label={BW.markSent}
              onPress={onMark}
              testID={`briefing.copy.${one.id}.mark`}
            />
          )}
        </View>
      )}
    </View>
  );
}

function PanelHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <View style={styles.panelHead}>
      <View style={styles.shrink}>
        <Text size={12} weight="semibold" style={styles.eyebrow}>
          {BW.card.toUpperCase()}
        </Text>
        <Text size={tokens.typeTitleSection.size} weight="bold" accessibilityRole="header">
          {title}
        </Text>
      </View>
      <QuietButton label={BW.close} onPress={onClose} testID="briefing.close" />
    </View>
  );
}

function CopyPanel({
  people,
  loading,
  acts,
  busy,
  missed,
  handHeld,
  onCopy,
  onMark,
  onClose,
}: {
  people: readonly Person[];
  loading: boolean;
  acts: boolean;
  busy: string | null;
  missed: string | null;
  handHeld: { id: string; url: string } | null;
  onCopy: (id: string) => void;
  onMark: (id: string) => void;
  onClose: () => void;
}) {
  const listed = onShift(people);

  return (
    <>
      <PanelHead title={BW.copyTitle} onClose={onClose} />
      {loading ? (
        <Skeleton shape="rows" rowHeight={64} rows={4} words={BW.loading} />
      ) : listed.length === 0 ? (
        <View style={styles.empty}>
          <Text size={17} weight="semibold">
            {BW.nobody}
          </Text>
          <SecondaryButton
            label={BW.giveShift}
            onPress={onClose}
            testID="briefing.copy.giveShift"
          />
        </View>
      ) : (
        <>
          <Text size={15} style={styles.secondary}>
            {BW.copyLine}
          </Text>
          {listed.map((one) => (
            <CopyRow
              key={one.id}
              one={one}
              acts={acts}
              busy={busy === one.id}
              missed={missed === one.id}
              handHeld={handHeld?.id === one.id ? handHeld.url : null}
              onCopy={() => onCopy(one.id)}
              onMark={() => onMark(one.id)}
            />
          ))}
        </>
      )}
    </>
  );
}

function RulesPanel({
  rules,
  draft,
  room,
  manage,
  cut,
  saved,
  failed,
  saving,
  onEdit,
  onType,
  onSave,
  onCancel,
  onClose,
}: {
  rules: string;
  draft: string | null;
  /** The room above the keys on a phone on its side while the rules are edited, where the count and the buttons sit beside the box; null elsewhere. */
  room: number | null;
  manage: boolean;
  cut: boolean;
  saved: boolean;
  /** Save changes was refused: the line goes under the box, or on a phone on its side with the keys up, in the count's place above Save changes until the next keystroke (sc-138190). */
  failed: boolean;
  saving: boolean;
  onEdit: () => void;
  onType: (next: string) => void;
  onSave: () => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  const count = draft == null ? null : countLine(draft);
  const phone = useLayout().kind === 'phone';
  const [labelTop, setLabelTop] = useState<number | null>(null);
  const sideways =
    room != null && labelTop != null
      ? sidewaysRulesBox(room, SHEET_GRABBER_STRIP, tokens.spaceSm, labelTop)
      : null;
  const notSavedAside = failed && sideways != null;
  const save = (
    <PrimaryButton
      label={BW.save}
      busy={saving}
      onPress={onSave}
      paired={!phone}
      testID="briefing.rules.save"
    />
  );

  return (
    <>
      {sideways == null && <PanelHead title={BW.rules} onClose={onClose} />}
      {saved && sideways == null && (
        <View style={styles.inline}>
          <Glyph name="tick" size={16} ink={tokens.colorAccentText} />
          <Text size={15} weight="semibold" style={[styles.accent, styles.shrink]}>
            {BW.saved}
          </Text>
        </View>
      )}
      {draft == null ? (
        <>
          {rules === '' ? (
            <Text size={17} weight="semibold">
              {BW.rulesNone}
            </Text>
          ) : null}
          <Text size={15} style={styles.secondary}>
            {BW.rulesWhere}
          </Text>
          {rules !== '' && <Text size={16}>{rules}</Text>}
          {manage && (
            <SecondaryButton label={BW.editRules} onPress={onEdit} testID="briefing.rules.edit" />
          )}
        </>
      ) : (
        <View style={[styles.editing, sideways != null && styles.sideways]}>
          <View style={sideways != null && styles.grow}>
            <Field
              label={BW.rules}
              error={failed && sideways == null ? BW.notSaved : null}
              help={sideways == null ? BW.rulesWhere : undefined}
            >
              <NoteBox
                value={draft}
                wrong={failed}
                onChangeText={onType}
                onLayout={(event) => setLabelTop(event.nativeEvent.layout.y)}
                accessibilityLabel={BW.rules}
                tallest={sideways}
                testID="briefing.rules.box"
              />
            </Field>
          </View>
          <View style={[styles.editing, sideways != null && styles.sidewaysActs]}>
            {notSavedAside && (
              <View testID="briefing.rules.notSaved">
                <FieldError message={BW.notSaved} />
              </View>
            )}
            {!notSavedAside && count != null && !(sideways != null && cut) && (
              <View style={styles.inline} testID="briefing.rules.count">
                {count.limit && <Glyph name="warn" size={16} ink={tokens.colorAttentionText} />}
                <Text size={14} style={count.limit ? styles.attention : styles.secondary}>
                  {count.words}
                </Text>
              </View>
            )}
            {!notSavedAside && cut && (
              <View style={styles.inline}>
                <Glyph name="warn" size={16} ink={tokens.colorAttentionText} />
                <Text size={14} weight="semibold" style={[styles.attention, styles.shrink]}>
                  {BW.cut}
                </Text>
              </View>
            )}
            <SheetActions>
              {phone && save}
              <QuietButton
                label={BW.cancel}
                onPress={onCancel}
                inset={!phone}
                testID="briefing.rules.cancel"
              />
              {!phone && save}
            </SheetActions>
          </View>
        </View>
      )}
    </>
  );
}

function PreviewPanel({
  people,
  one,
  rules,
  onPick,
  onClose,
}: {
  people: readonly Person[];
  one: Person;
  rules: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <>
      <PanelHead title={BW.previewAs} onClose={onClose} />
      <Field label={BW.previewWho}>
        <ListPicker
          label={BW.previewWho}
          searchLabel={BW.previewSearch}
          choices={people.map((person) => ({ code: person.id, name: person.name }))}
          value={one.id}
          onChange={onPick}
          testID="briefing.preview.who"
        />
      </Field>
      <View style={styles.banner}>
        <Glyph name="eye" size={16} ink={tokens.colorAttentionText} />
        <Text size={14} weight="semibold" style={[styles.attention, styles.shrink]}>
          {BW.previewBanner}
        </Text>
      </View>
      <View style={styles.phone} testID="briefing.preview.page">
        {one.shift == null ? (
          <Text size={17} weight="semibold">
            {BW.previewNoShift('Saturday')}
          </Text>
        ) : (
          <>
            <Text size={20} weight="bold">
              {`${BW.onTonight} ${one.station ?? one.job ?? ''}`}
            </Text>
            <View style={styles.phoneCard}>
              <Text size={13} weight="semibold" style={styles.secondary}>
                {BW.yourShift}
              </Text>
              <Text size={17} weight="bold">
                {one.job ?? ''}
              </Text>
              <Text size={15}>{one.shift}</Text>
            </View>
            <View style={styles.phoneCard}>
              <Text size={13} weight="semibold" style={styles.secondary}>
                {BW.yourLead}
              </Text>
              <Text size={17} weight="bold">
                {one.id === 'ifeoma' ? BW.noLead : `Ifeoma Nduka · ${BW.floorLead}`}
              </Text>
            </View>
          </>
        )}
        {rules !== '' && (
          <View style={styles.phoneCard}>
            <Text size={13} weight="semibold" style={styles.secondary}>
              {BW.beforeYouStart}
            </Text>
            <Text size={15}>{rules}</Text>
          </View>
        )}
      </View>
    </>
  );
}

function CheckPanel({
  costs,
  at,
  verb,
  billing,
  sending,
  failed,
  onRetry,
  onSend,
  onCopy,
  onAsk,
  onCancel,
}: {
  costs: Check;
  at: 'loading' | 'shown' | 'failed';
  verb: string;
  billing: boolean;
  sending: boolean;
  failed: boolean;
  onRetry: () => void;
  onSend: () => void;
  onCopy: () => void;
  onAsk: () => void;
  onCancel: () => void;
}) {
  const short = costs.smsWaits + costs.whatsAppWaits > 0;
  const phone = useLayout().kind === 'phone';
  const cancel = (
    <QuietButton
      label={BW.cancel}
      onPress={onCancel}
      off={sending}
      inset={!phone}
      testID="briefing.check.cancel"
    />
  );
  const copy = (
    <SecondaryButton
      label={BW.copy}
      onPress={onCopy}
      off={sending}
      paired={!phone}
      stacked={phone}
      testID="briefing.check.copy"
    />
  );
  const send = (
    <PrimaryButton
      label={verb}
      busy={sending}
      off={at !== 'shown'}
      onPress={onSend}
      paired={!phone}
      testID="briefing.check.send"
    />
  );

  return (
    <>
      <Text size={tokens.typeTitleSection.size} weight="bold" accessibilityRole="header">
        {BW.checkTitle}
      </Text>
      {at === 'loading' ? (
        <Text size={15} style={styles.secondary} testID="briefing.check.working">
          {BW.working}
        </Text>
      ) : at === 'failed' ? (
        <View style={styles.empty} testID="briefing.check.failed">
          <Text size={15} weight="semibold" style={styles.broken}>
            {BW.costFailed}
          </Text>
          <SecondaryButton label={BW.tryAgain} onPress={onRetry} testID="briefing.check.retry" />
        </View>
      ) : (
        <>
          <Text size={16} weight="semibold">
            {BW.people(costs.people)}
          </Text>
          {costs.noMobile > 0 && (
            <Text size={15} style={styles.secondary}>
              {BW.noMobileCount(costs.noMobile)}
            </Text>
          )}
          <View style={styles.credits} testID="briefing.check.credits">
            {costs.sms.n > 0 && <Text size={15}>{BW.smsLine(costs.sms.n, costs.sms.credits)}</Text>}
            {costs.whatsApp != null && costs.whatsApp.n > 0 && (
              <Text size={15}>{BW.whatsAppLine(costs.whatsApp.n, costs.whatsApp.credits)}</Text>
            )}
            <Text size={15} weight="semibold">
              {BW.totalLine(costs.credits)}
            </Text>
            <Text size={15} style={styles.secondary}>
              {BW.after(costs.after)}
            </Text>
            {costs.whatsAppWaits > 0 && <Waits words={BW.whatsAppWaits(costs.whatsAppWaits)} />}
            {costs.smsWaits > 0 && <Waits words={BW.smsWaits(costs.smsWaits)} />}
            {short &&
              (billing ? (
                <Text size={15} style={styles.secondary}>
                  {BW.notInApp}
                </Text>
              ) : (
                <QuietButton label={BW.askOwner} onPress={onAsk} testID="briefing.check.ask" />
              ))}
          </View>
          {costs.quiet > 0 && (
            <Text size={15} style={styles.secondary} testID="briefing.check.quiet">
              {BW.quiet(costs.quiet, QUIET_ENDS)}
            </Text>
          )}
          {failed && (
            <Text size={15} weight="semibold" style={styles.broken}>
              {BW.sendFailed}
            </Text>
          )}
        </>
      )}
      <SheetActions>
        {phone ? (
          <>
            {send}
            {copy}
            {cancel}
          </>
        ) : (
          <>
            {cancel}
            {copy}
            {send}
          </>
        )}
      </SheetActions>
    </>
  );
}

function Waits({ words }: { words: string }) {
  return (
    <View style={styles.inline}>
      <Glyph name="clock" size={16} ink={tokens.colorAttentionText} />
      <Text size={15} weight="semibold" style={[styles.attention, styles.shrink]}>
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: tokens.spaceMd,
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusCardLarge,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  tally: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: tokens.spaceXl,
    rowGap: tokens.spaceSm,
  },
  inline: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, flexWrap: 'wrap' },
  acts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceMd },
  wholeRow: { flexBasis: '100%' },
  below: { gap: tokens.spaceXs, paddingTop: tokens.spaceXs },
  rowActs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
    paddingBottom: tokens.spaceMd,
  },
  result: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorInset,
  },
  ring: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: tokens.colorAccent,
  },
  ringDashed: { borderStyle: 'dashed', borderColor: tokens.colorInkSecondary },
  ringHeavy: { borderWidth: 4, borderColor: tokens.colorAttention },
  sheet: { flexShrink: 1, gap: tokens.spaceLg, padding: tokens.space3xl },
  sheetPhone: { flexShrink: 0, paddingHorizontal: tokens.spaceXl },
  sheetTight: { paddingVertical: tokens.spaceSm },
  sideways: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXl },
  sidewaysActs: { flexBasis: 280, flexShrink: 1, gap: tokens.spaceSm },
  editing: { gap: tokens.spaceLg },
  panelHead: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  eyebrow: { color: tokens.colorInkSecondary, letterSpacing: 1 },
  copyRow: {
    gap: tokens.spaceXs,
    paddingTop: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  pill: {
    paddingHorizontal: tokens.spaceSm,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkSecondary,
  },
  held: { gap: tokens.spaceXs, flexGrow: 1 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorAttentionTint,
  },
  phone: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 360,
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorPage,
  },
  phoneCard: {
    gap: tokens.spaceXxs,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
  },
  credits: {
    gap: tokens.spaceXs,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorInset,
  },
  empty: { gap: tokens.spaceMd, alignItems: 'flex-start' },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttentionText },
  accent: { color: tokens.colorAccentText },
  broken: { color: tokens.colorBrokenText },
  shrink: { flexShrink: 1 },
  grow: { flex: 1, minWidth: 0 },
});
