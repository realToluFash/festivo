import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

import lockupUrl from '../brand/lockup.svg';
import { useMatches } from '../phoneWidth.ts';
import { Glyph } from '../components/Glyph.tsx';
import {
  type Answer,
  EVENT,
  HOLD_MS,
  LAYOUT_MEDIA,
  LEGAL,
  MESSAGE_MOST,
  MESSAGES,
  nextSendAt,
  OPEN,
  REPLY_BY,
  SEND_MS,
  type StepFrom,
  THANK_YOU,
  type View,
  type Visit,
  type Words,
  answersClosedByDate,
  characters,
  dayOf,
  forTheDay,
  layoutOf,
  sentAnswer,
  shows,
  showsMessages,
  startOf,
  stepBack,
  twoColumns,
  wordsFor,
} from './guest.ts';
import { Thanks } from './Thanks.tsx';
import { WalletDevices } from './Wallet.tsx';
import { deviceOf } from './wallet.ts';
import { WalletDevice } from './walletContext.ts';
import {
  AddToCalendar,
  AnswerRows,
  Cover,
  Details,
  DoorCode,
  Filled,
  Foot,
  Gone,
  LanguageMenu,
  LanguageUnsaved,
  Line,
  Mark,
  Messages,
  Notice,
  PhaseNotice,
  TextAction,
  Unreachable,
  Waiting,
  WhatsAppBox,
} from './GuestParts.tsx';
import {
  GuestKitchenCheck,
  GuestKitchenSaved,
  GuestKitchenStep,
  GUEST_KITCHEN_SAVED_ID,
} from './GuestKitchen.tsx';
import { type GuestKitchenActions, useGuestKitchen } from './useGuestKitchen.ts';
import { PartyCheckRow, WithYou } from './GuestCompanions.tsx';
import { hasStep, holdsCompanions, partyLine } from './guestCompanions.ts';
import {
  HouseholdChanged,
  HouseholdCheck,
  HouseholdCheckRow,
  HouseholdLines,
  WhoComing,
} from './GuestHousehold.tsx';
import { asksWho, greetsAs, householdReply, letsHousehold } from './guestHouseholdAnswer.ts';
import { type PartyActions, partyActions, withPartyBack } from './guestPartyActions.ts';
import { DayAnswer, DayWaiting, WhereBlock, YourCode } from './GuestDay.tsx';
import { Programme } from './GuestProgramme.tsx';
import { YourTable } from './GuestTable.tsx';
import { inDayOrder } from './guestDay.ts';
import { KeptOut, YourMessages } from './GuestMessages.tsx';
import { plusDays } from './dataControl.ts';
import { GuestAsk } from './GuestAsk.tsx';
import { LinkAnswer } from './GuestLink.tsx';
import { CardViewer, SeeCard } from './GuestCard.tsx';
import { CARD_LOAD_MS, CARD_REFRESH_MS, cardLanded, firstZoom, opensCard } from './guestCard.ts';
import { carriesOn } from './guestLink.ts';
import { GuestDatesAsk } from './GuestDatesAsk.tsx';
import {
  type AnswerFail,
  type DateAnswer,
  answered,
  dateAsked,
  failed,
  filledDates,
  focusAfter,
  isAnswerFail,
  pressed,
} from './guestDatesAsk.ts';
import { DATE_WORDS } from './guestDatesWords.ts';
import { coverStarts } from './guestCover.ts';
import {
  type AskKey,
  type AskView,
  type SaveFail,
  isSaveFail,
  offer,
  picked,
  saveFailed,
  saveFirst,
  saveSettled,
} from './guestAsk.ts';
import { askClock, askFocus, DAYS_CHOICES, isReplyByChoice } from './guestAskStates.ts';
import { wayInState } from './guestMessages.ts';
import { type YourMessagesActions, useYourMessages } from './useYourMessages.ts';
import { useLater } from '../useLater.ts';
import { legalPath } from './legal.ts';
import './today.css';
import '../components/SettingsParts.css';
import './events.css';
import './guest.css';

/** The guest's own page in A · The cover card, deep-linked by `?state=` (sc-31306). */
export function GuestPage() {
  const [params] = useSearchParams();
  const state = params.get('state');
  const replyBy = params.get('replyBy');
  const days = params.get('days');
  const save = params.get('save');
  const wallet = params.get('wallet');
  const cover = params.get('cover');
  const names = params.get('names');
  const answerFails = params.get('answer');
  const ask = {
    ...(isReplyByChoice(replyBy) ? { replyBy } : {}),
    ...(days != null && (DAYS_CHOICES as readonly string[]).includes(days)
      ? { days: Number(days) }
      : {}),
  };

  return (
    <Visitor
      key={`${state ?? 'open'}|${replyBy ?? ''}|${days ?? ''}|${save ?? ''}|${cover ?? ''}|${names ?? ''}|${answerFails ?? ''}`}
      state={state}
      ask={ask}
      saveFails={isSaveFail(save) ? save : null}
      wallet={wallet}
      cover={cover}
      names={names}
      answerFails={isAnswerFail(answerFails) ? answerFails : null}
    />
  );
}

function useLayout() {
  return layoutOf({
    small: useMatches(LAYOUT_MEDIA.small),
    phone: useMatches(LAYOUT_MEDIA.phone),
    wide: useMatches(LAYOUT_MEDIA.wide),
    desk: useMatches(LAYOUT_MEDIA.desk),
  });
}

type Change = (was: Visit) => Partial<Visit>;

function Visitor({
  state,
  ask,
  saveFails,
  wallet,
  cover,
  names,
  answerFails,
}: {
  state: string | null;
  ask: Parameters<typeof startOf>[1];
  saveFails: SaveFail | null;
  wallet: string | null;
  cover: string | null;
  names: string | null;
  answerFails: AnswerFail | null;
}) {
  const [visit, setVisit] = useState(() => ({
    ...startOf(state, ask),
    ...coverStarts(cover, names, EVENT.id),
  }));
  const [saveFail, setSaveFail] = useState(saveFails);
  const [answerFail, setAnswerFail] = useState(answerFails);
  const [retrying, setRetrying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [zoomAt, setZoomAt] = useState(() => firstZoom(state));
  const layout = useLayout();
  const words = useMemo(() => wordsFor(visit.lang, visit.guestName), [visit.lang, visit.guestName]);
  const device = deviceOf(wallet, layout);
  const walletOf = useMemo(() => ({ device, lang: visit.lang }), [device, visit.lang]);
  const later = useLater();
  const laterMessage = useLater();
  const laterCard = useLater();
  const { hash } = useLocation();

  const go = useCallback((change: Change, want?: string) => {
    setVisit((was) => ({
      ...was,
      ...change(was),
      ...(want == null ? {} : { want, wantId: was.wantId + 1 }),
    }));
  }, []);

  useEffect(() => {
    const was = document.documentElement.lang;
    document.documentElement.lang = visit.lang;

    return () => {
      document.documentElement.lang = was;
    };
  }, [visit.lang]);

  useEffect(() => {
    if (visit.want == null) return;
    document.querySelector<HTMLElement>(`.gp [data-focus="${visit.want}"]`)?.focus();
  }, [visit.want, visit.wantId]);

  const steps = useGuestKitchen(visit, state, go);
  const party = partyActions(go, steps, visit);
  const kitchen = withPartyBack(steps, visit, party);
  const yours = useYourMessages(visit, state, go);

  const record = useCallback(
    (answer: Answer, fromCheck = false) =>
      go((was) => sentAnswer(fromCheck ? was : { ...was, ticked: false }, answer), 'greeting'),
    [go],
  );

  function sendMessage(): void {
    if (characters(visit.draft) > MESSAGE_MOST) {
      go(() => ({ draftTried: true }), 'box');
      return;
    }

    go((was) => ({
      mine: [...was.mine, { words: was.draft.trim(), at: nextSendAt(was), sent: false }],
      draft: '',
      draftFailed: false,
      draftTried: false,
    }));
    laterMessage(SEND_MS, () =>
      go((was) =>
        was.box === 'refused'
          ? {
              mine: was.mine.slice(0, -1),
              draft: was.mine.at(-1)?.words ?? '',
              draftFailed: true,
              want: 'sendMessage',
              wantId: was.wantId + 1,
            }
          : { mine: was.mine.map((one) => ({ ...one, sent: true })) },
      ),
    );
  }

  useEffect(() => {
    const hold: Record<string, () => void> = {
      sending: () => record('coming', true),
      sendingTap: () => record('notComing'),
      datesSending: () => go((was) => answered(was, 'still'), focusAfter('still', null)),
      loading: () => go(() => ({ page: 'event' })),
      onTheDayLoading: () => go(() => ({ page: 'event' })),
      cardLoading: () => go(cardLanded),
      replySending: () => go((was) => ({ mine: was.mine.map((one) => ({ ...one, sent: true })) })),
    };
    const land = state == null ? undefined : hold[state];
    if (land == null) return;
    const timer = setTimeout(land, HOLD_MS);

    return () => clearTimeout(timer);
  }, [state, go, record]);

  useEffect(() => {
    if (state !== 'messageArrival') return;
    const to =
      document.getElementById(hash.slice(1)) ?? document.getElementById(MESSAGES.at(-1)?.id ?? '');
    to?.scrollIntoView({ block: 'start' });
  }, [state, hash]);

  useEffect(() => {
    if (state !== 'cardRefreshed') return;
    const timer = setTimeout(
      () => go(() => ({ phase: 'calledOff', view: { kind: 'closed' }, viewer: 'closed' }), 'h1'),
      CARD_REFRESH_MS,
    );

    return () => clearTimeout(timer);
  }, [state, go]);

  function openCard(): void {
    setZoomAt(1);
    go(() => ({ viewer: 'loading' }));
    laterCard(CARD_LOAD_MS, () => go(cardLanded));
  }

  function answer(chosen: Answer): void {
    const { view } = visit;

    if (view.kind === 'link') {
      linkAnswer(chosen);
      return;
    }
    if (view.kind !== 'answer' && view.kind !== 'changing') return;
    if (carriesOn(visit, chosen)) {
      goOn(view.kind === 'changing' ? 'changing' : 'answer');
      return;
    }

    go(() => ({
      view:
        view.kind === 'answer' ? { ...view, busy: chosen, note: null } : { ...view, busy: chosen },
    }));
    later(SEND_MS, () => record(chosen));
  }

  function goOn(from: StepFrom): void {
    if (hasStep(visit.party)) go(() => ({ view: { kind: 'withYou', from } }), 'withYouHead');
    else kitchen.open(from);
  }

  function linkAnswer(chosen: Answer): void {
    if (carriesOn(visit, chosen)) {
      goOn('link');
      return;
    }

    go((was) =>
      was.view.kind === 'link'
        ? { view: { kind: 'link', picked: was.view.picked, busy: true } }
        : {},
    );
    later(SEND_MS, () =>
      go(
        (was) => ({
          ...sentAnswer({ ...was, ticked: false }, chosen),
          view: { kind: 'recorded', same: false, downAs: true },
        }),
        'greeting',
      ),
    );
  }

  function answerDates(chosen: DateAnswer): void {
    if (dateAsked(visit) == null || visit.datesAsk?.busy != null) return;
    const fail = answerFail;

    setAnswerFail(null);
    go((was) => pressed(was, chosen), chosen === 'still' ? 'datesStill' : 'datesCant');
    later(SEND_MS, () =>
      go(
        (was) => (fail == null ? answered(was, chosen) : failed(was, chosen, fail)),
        focusAfter(chosen, fail),
      ),
    );
  }

  function choose(): void {
    go(
      (was) =>
        was.recorded == null
          ? { view: OPEN }
          : {
              view: { kind: 'changing', busy: null },
              kept: { party: was.party, companionsComing: was.companionsComing },
            },
      'row-coming',
    );
  }

  function askPick(key: AskKey): void {
    go((was) => (was.ask == null ? {} : { ask: picked(was.ask, key) }));
  }

  function askSave(): void {
    const view = visit.ask;

    if (view?.kind !== 'question' || view.saving) return;
    if (view.pick == null) {
      const first = offer(askClock(visit))[0] ?? 'never';
      go((was) => (was.ask == null ? {} : { ask: saveFirst(was.ask) }), askFocus(first));
      return;
    }

    go((was) => (was.ask == null ? {} : { ask: saveFirst(was.ask) }));
    if (saveFail != null) {
      setSaveFail(null);
      later(SEND_MS, () => askFailed(saveFail, view));
      return;
    }
    later(SEND_MS, () =>
      go(
        (was) => (was.ask == null ? {} : { ask: saveSettled(was.ask, askClock(was)) }),
        'askSaved',
      ),
    );
  }

  function askFailed(fail: SaveFail, view: AskView): void {
    if (fail === 'changed') {
      go(
        (was) => ({
          ask: null,
          recorded: was.recorded == null ? null : { ...was.recorded, answer: 'coming' },
        }),
        'greeting',
      );
      return;
    }
    const now = fail === 'moved' ? plusDays(visit.now, 1) : visit.now;
    const ask = saveFailed(view, fail, askClock({ ...visit, now }));

    go(() => ({ now, ask }), ask?.kind === 'closeNow' ? 'askClose' : 'askSave');
  }

  useEffect(() => {
    if (state !== 'maybe_saving') return;
    const timer = setTimeout(
      () =>
        go(
          (was) => (was.ask == null ? {} : { ask: saveSettled(was.ask, askClock(was)) }),
          'askSaved',
        ),
      SEND_MS,
    );

    return () => clearTimeout(timer);
  }, [state, go]);

  function send(): void {
    go((was) =>
      was.view.kind === 'check' ? { view: { ...was.view, busy: true, failed: false } } : {},
    );
    later(SEND_MS, () =>
      record(asksWho(visit.party) ? householdReply(visit.party) : 'coming', true),
    );
  }

  function tick(): void {
    go((was) => (was.view.kind === 'check' && was.view.busy ? {} : { ticked: !was.ticked }));
  }

  function back(): void {
    go(
      (was) => ({
        view: stepBack(was.view.kind === 'check' ? was.view.from : 'answer'),
      }),
      'row-coming',
    );
  }

  function tellThem(): void {
    go((was) => (was.view.kind === 'tellUs' ? { view: { ...was.view, busy: true } } : {}));
    later(SEND_MS, () =>
      go(
        (was) =>
          was.view.kind === 'tellUs'
            ? { view: { ...was.view, busy: false, result: 'thanks' } }
            : {},
        'thanks',
      ),
    );
  }

  function retry(): void {
    setRetrying(true);
    later(SEND_MS, () => {
      setRetrying(false);
      go(() => ({ page: 'event', view: OPEN }), 'h1');
    });
  }

  function saveAgain(): void {
    setSaving(true);
    later(SEND_MS, () => {
      setSaving(false);
      go(() => ({ unsaved: false }), 'lang');
    });
  }

  const closeMenu = useCallback(() => go(() => ({ menuOpen: false })), [go]);
  const two = twoColumns(layout);
  const band = visit.dayOrder && (layout === 'phone' || layout === 'small');

  const see = opensCard(visit) ? <SeeCard visit={visit} onOpen={openCard} /> : null;
  const viewing = see != null && visit.viewer !== 'closed';

  const under = (
    <Under
      visit={visit}
      see={see}
      words={words}
      kitchen={kitchen}
      party={party}
      onAnswer={answer}
      onSend={send}
      onBack={back}
      onTick={tick}
      onChange={() =>
        go(
          (was) => ({
            view: { kind: 'changing', busy: null },
            kept: { party: was.party, companionsComing: was.companionsComing },
          }),
          'newHead',
        )
      }
      onChoose={choose}
      onKeep={() =>
        go((was) => ({ view: { kind: 'recorded', same: false }, ...was.kept }), 'change')
      }
      onTellThem={tellThem}
      onGoBack={() =>
        go((was) => (was.view.kind === 'tellUs' ? { view: was.view.back } : {}), 'tell')
      }
      onDraft={(draft) => go(() => ({ draft }))}
      onSendMessage={sendMessage}
      onAskPick={askPick}
      onAskSave={askSave}
      onDates={answerDates}
    />
  );

  return (
    <>
      <div className={`gp desk is-${layout}`} lang={visit.lang} inert={viewing}>
        <header className="gp-header">
          <img className="gp-lockup" src={lockupUrl} alt="Soirely" />
          <LanguageMenu
            lang={visit.lang}
            open={visit.menuOpen}
            words={words}
            onOpen={() => go(() => ({ menuOpen: true }))}
            onClose={closeMenu}
            onChoose={(lang) =>
              go((was) => ({ lang, menuOpen: false, unsaved: false, said: was.said + 1 }), 'lang')
            }
          />
        </header>
        <p className="visually-hidden" aria-live="polite" aria-atomic="true">
          {visit.said > 0 && <span key={visit.said}>{words.switched}</span>}
        </p>
        <WalletDevice.Provider value={walletOf}>
          <main id="content" className={two ? 'gp-main is-two' : 'gp-main is-one'}>
            <Body
              visit={visit}
              words={words}
              two={two}
              band={band}
              under={under}
              see={see}
              retrying={retrying}
              onRetry={retry}
              saving={saving}
              onSaveAgain={saveAgain}
              yours={yours}
              onTell={() =>
                go(
                  (was) => ({
                    view: { kind: 'tellUs', busy: false, result: null, back: was.view },
                  }),
                  'tellHead',
                )
              }
            />
          </main>
        </WalletDevice.Provider>
        <footer className="gp-footer">
          <span>{words.copyright}</span>
          <span className="gp-footer-links">
            <Link to={legalPath('terms', visit.lang)}>{LEGAL[visit.lang].terms}</Link>
            <Link to={legalPath('privacy', visit.lang)}>{LEGAL[visit.lang].privacy}</Link>
          </span>
        </footer>
      </div>
      {viewing && (
        <CardViewer
          visit={visit}
          zoomAt={zoomAt}
          onClose={() => go(() => ({ viewer: 'closed' }), 'card')}
          onRetry={openCard}
        />
      )}
      <div className="demo-way-in gp-way-in" inert={viewing}>
        <Link className="link-button" to="/demo">
          All states in the demo
        </Link>
        {forTheDay(visit) && <WalletDevices device={walletOf.device} />}
      </div>
    </>
  );
}

function Body({
  visit,
  words,
  two,
  band,
  under,
  see,
  retrying,
  onRetry,
  saving,
  onSaveAgain,
  yours,
  onTell,
}: {
  visit: Visit;
  words: Words;
  two: boolean;
  band: boolean;
  under: ReactNode;
  see: ReactNode;
  retrying: boolean;
  onRetry: () => void;
  saving: boolean;
  onSaveAgain: () => void;
  yours: YourMessagesActions;
  onTell: () => void;
}) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (box == null || !two) return;
    const height = (part: string) =>
      box.querySelector<HTMLElement>(`:scope > ${part}`)?.offsetHeight ?? 0;
    const place = () => {
      box.style.setProperty('--gpCoverH', `${height('.gp-left')}px`);
      box.style.setProperty('--gpDetailsH', `${height('.gp-left-after')}px`);
    };
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    const watch = () => {
      sizes?.disconnect();
      for (const child of box.children) sizes?.observe(child);
      place();
    };
    const children = new MutationObserver(watch);
    children.observe(box, { childList: true });
    watch();

    return () => {
      sizes?.disconnect();
      children.disconnect();
    };
  }, [box, two]);

  if (visit.page === 'gone' || visit.page === 'unreachable') {
    return (
      <div className="gp-alone-wrap">
        {visit.page === 'gone' ? (
          <Gone title={words.gone} body={words.goneBody} />
        ) : (
          <Unreachable words={words} busy={retrying} onRetry={onRetry} />
        )}
      </div>
    );
  }

  if (visit.page === 'messages' && visit.yours.opening === 'broken') {
    return (
      <div className="gp-alone-wrap">
        <KeptOut />
        <Gone
          title={words.linkBroken}
          body={visit.yours.from === 'text' ? words.linkBrokenTextBody : words.linkBrokenBody}
        />
      </div>
    );
  }

  if (visit.page === 'messages') {
    return (
      <div className="gp-alone-wrap gp-yours-wrap">
        <YourMessages
          visit={visit}
          words={words}
          onPress={yours.press}
          onSwitch={yours.toggle}
          onRetry={yours.retry}
          onBack={yours.back}
        />
      </div>
    );
  }

  if (visit.page === 'loading') {
    return (
      <div ref={setBox} className="gp-columns" aria-busy="true">
        <p className="visually-hidden" role="status">
          {words.loading}
        </p>
        {visit.dayOrder ? (
          <DayWaiting band={band} />
        ) : (
          <>
            <Waiting part="cover" />
            <Waiting part="under" />
          </>
        )}
        {two && <Waiting part="details" />}
      </div>
    );
  }

  const ended = visit.phase === 'calledOff' || visit.phase === 'over' || visit.phase === 'finished';
  const { details, foot, hosts, noAccount } = shows(visit);

  return (
    <div ref={setBox} className="gp-columns">
      <PhaseNotice phase={visit.phase} words={words} />
      {visit.unsaved && <LanguageUnsaved words={words} busy={saving} onRetry={onSaveAgain} />}
      {see == null || inDayOrder(visit) ? (
        <Cover visit={visit} words={words} ended={ended} band={band && inDayOrder(visit)} />
      ) : (
        <div className="ic-under-cover gp-left">
          <Cover visit={visit} words={words} ended={ended} />
          {see}
        </div>
      )}
      {under}
      {details && <Details visit={visit} words={words} hosts={hosts} />}
      {foot && (
        <Foot
          words={words}
          noAccount={noAccount}
          wayIn={`/demo/guest?state=${wayInState(visit)}`}
          onYourMessages={yours.open}
          onTell={onTell}
        />
      )}
    </div>
  );
}

function Under({
  visit,
  see,
  words,
  kitchen,
  party,
  onAnswer,
  onSend,
  onBack,
  onTick,
  onChange,
  onChoose,
  onKeep,
  onTellThem,
  onGoBack,
  onDraft,
  onSendMessage,
  onAskPick,
  onAskSave,
  onDates,
}: {
  visit: Visit;
  see: ReactNode;
  words: Words;
  kitchen: GuestKitchenActions;
  party: PartyActions;
  onAnswer: (answer: Answer) => void;
  onSend: () => void;
  onBack: () => void;
  onTick: () => void;
  onChange: () => void;
  onChoose: () => void;
  onKeep: () => void;
  onTellThem: () => void;
  onGoBack: () => void;
  onDraft: (words: string) => void;
  onSendMessage: () => void;
  onAskPick: (key: AskKey) => void;
  onAskSave: () => void;
  onDates: (answer: DateAnswer) => void;
}) {
  const { view } = visit;
  const thanks = visit.phase === 'finished' && view.kind === 'closed';

  if (inDayOrder(visit)) {
    return (
      <div className="gp-under is-day">
        <YourCode visit={visit} words={words} />
        <GuestDatesAsk visit={visit} onAnswer={onDates} />
        <WhereBlock visit={visit} words={words} />
        {see}
        <YourTable visit={visit} onTheDay />
        <Programme visit={visit} />
        <DayAnswer
          visit={visit}
          words={words}
          onChange={onChange}
          onKitchen={() => kitchen.open('closed')}
        />
        {showsMessages(visit) && (
          <Messages visit={visit} words={words} onDraft={onDraft} onSend={onSendMessage} />
        )}
        <AddToCalendar words={words} />
      </div>
    );
  }

  return (
    <div className={thanks ? 'gp-under is-thanks' : 'gp-under'}>
      <GuestDatesAsk visit={visit} onAnswer={onDates} />
      <Shown
        key={view.kind === 'tellUs' ? `tellUs-${view.result ?? ''}` : view.kind}
        view={view}
        visit={visit}
        words={words}
        kitchen={kitchen}
        party={party}
        onAnswer={onAnswer}
        onSend={onSend}
        onBack={onBack}
        onTick={onTick}
        onChange={onChange}
        onChoose={onChoose}
        onKeep={onKeep}
        onTellThem={onTellThem}
        onGoBack={onGoBack}
      />
      {(view.kind === 'recorded' || view.kind === 'closed') && <YourTable visit={visit} />}
      {view.kind === 'recorded' && <GuestAsk visit={visit} onPick={onAskPick} onSave={onAskSave} />}
      {showsMessages(visit) && (
        <Messages visit={visit} words={words} onDraft={onDraft} onSend={onSendMessage} />
      )}
      {forTheDay(visit) && (
        <>
          <DoorCode
            words={words}
            companions={visit.companionsComing}
            household={letsHousehold(visit)}
          />
          <AddToCalendar words={words} />
        </>
      )}
    </div>
  );
}

function Shown({
  view,
  visit,
  words,
  kitchen,
  party,
  onAnswer,
  onSend,
  onBack,
  onTick,
  onChange,
  onChoose,
  onKeep,
  onTellThem,
  onGoBack,
}: {
  view: View;
  visit: Visit;
  words: Words;
  kitchen: GuestKitchenActions;
  party: PartyActions;
  onAnswer: (answer: Answer) => void;
  onSend: () => void;
  onBack: () => void;
  onTick: () => void;
  onChange: () => void;
  onChoose: () => void;
  onKeep: () => void;
  onTellThem: () => void;
  onGoBack: () => void;
}) {
  const { recorded, lang } = visit;

  switch (view.kind) {
    case 'answer':
      if (asksWho(visit.party))
        return (
          <WhoComing
            visit={visit}
            words={words}
            actions={party}
            busy={view.busy}
            onNotSure={() => onAnswer('notSure')}
          />
        );

      return (
        <section className="gp-ask" aria-labelledby="gp-answer-h">
          <h2 id="gp-answer-h" className="gp-h2">
            {words.yourAnswer}
          </h2>
          {visit.replyBy != null && !answersClosedByDate(visit) && (
            <p className="gp-sub">{words.replyBy(dayOf(REPLY_BY, lang))}</p>
          )}
          {view.note === 'unsent' && <Notice kind="attention">{words.unsent}</Notice>}
          {view.note === 'notSentTap' && <Notice kind="broken">{words.notSentTap}</Notice>}
          <AnswerRows
            words={words}
            busy={view.busy}
            goesOn={!visit.yesRecords}
            onAnswer={onAnswer}
          />
        </section>
      );
    case 'link':
      return (
        <LinkAnswer
          visit={visit}
          view={view}
          words={words}
          onAnswer={onAnswer}
          onChoose={onChoose}
        />
      );
    case 'withYou':
      return <WithYou visit={visit} words={words} actions={party} />;
    case 'kitchen':
      return <GuestKitchenStep visit={visit} words={words} actions={kitchen} />;
    case 'check':
      if (visit.kitchen != null)
        return (
          <GuestKitchenCheck
            visit={visit}
            words={words}
            actions={kitchen}
            box={<WhatsAppBox visit={visit} words={words} busy={view.busy} onTick={onTick} />}
            answer={
              asksWho(visit.party) ? (
                <HouseholdCheckRow
                  visit={visit}
                  words={words}
                  busy={view.busy}
                  onChange={party.edit}
                />
              ) : undefined
            }
            party={
              asksWho(visit.party) ? undefined : (
                <PartyCheckRow visit={visit} words={words} busy={view.busy} onChange={party.edit} />
              )
            }
            changed={
              <HouseholdChanged
                words={words}
                failed={view.reloadFailed === true}
                onReload={party.reload}
              />
            }
          />
        );
      if (asksWho(visit.party))
        return (
          <HouseholdCheck
            visit={visit}
            words={words}
            busy={view.busy}
            failed={view.failed}
            changed={view.changed === true}
            reloadFailed={view.reloadFailed === true}
            onBack={onBack}
            onSend={onSend}
            onReload={party.reload}
          />
        );

      return (
        <section className="gp-check" aria-labelledby="gp-check-h">
          {view.refused ? (
            <Notice kind="broken">{words.refused}</Notice>
          ) : (
            <TextAction ink icon={<Glyph name="back" size={18} weight={2.2} />} onClick={onBack}>
              {words.back}
            </TextAction>
          )}
          <h2 id="gp-check-h" className="gp-h2 is-24" tabIndex={-1} data-focus="checkHead">
            {words.check}
          </h2>
          <div className="gp-row gp-check-row">
            <span className="gp-lead">
              <Mark answer="coming" />
            </span>
            <span className="gp-answer-words">{words.answerLine('coming')}</span>
            {!view.refused && <TextAction onClick={onBack}>{words.changeShort}</TextAction>}
          </div>
          {hasStep(visit.party) && (
            <div className="gk-rows">
              <PartyCheckRow visit={visit} words={words} busy={view.busy} onChange={party.edit} />
            </div>
          )}
          {!view.refused && (
            <WhatsAppBox visit={visit} words={words} busy={view.busy} onTick={onTick} />
          )}
          {view.failed && <Notice kind="broken">{words.notSent}</Notice>}
          {!view.refused && (
            <>
              <Filled busy={view.busy} focus="send" onClick={onSend}>
                {words.send}
              </Filled>
              <p className="gp-small">{words.nothingSent}</p>
            </>
          )}
        </section>
      );
    case 'recorded': {
      if (recorded == null) return null;
      const day = dayOf(recorded.on, lang);
      const greets =
        view.downAs !== true && recorded.by == null
          ? greetsAs(visit.party, recorded.answer)
          : recorded.answer;

      return (
        <section className="gp-recorded" aria-labelledby="gp-greeting">
          <div className="gp-greet">
            <Mark answer={greets} />
            <h2 id="gp-greeting" className="gp-h2" tabIndex={-1} data-focus="greeting">
              {view.downAs === true
                ? words.downAs(recorded.answer)
                : recorded.by == null
                  ? words.greeting(greets)
                  : words.answerIs(recorded.answer)}
            </h2>
          </div>
          <div className="gp-indent">
            {recorded.by == null ? (
              <p className="gp-sub">{words.answered(recorded.answer, day)}</p>
            ) : (
              <p className="gp-sub is-recorded">{words.recordedFor(recorded.by, day)}</p>
            )}
            {view.same && <p className="gp-sub is-ink">{words.same(recorded.answer)}</p>}
            {asksWho(visit.party) && recorded.answer !== 'notSure' ? (
              <HouseholdLines visit={visit} />
            ) : (
              recorded.answer === 'coming' &&
              hasStep(visit.party) && <p className="gp-sub">{partyLine(visit.party, lang)}</p>
            )}
            {recorded.answer === 'notSure' && holdsCompanions(visit) && (
              <p className="gp-sub">{words.companions}</p>
            )}
            {recorded.answer === 'notComing' && !asksWho(visit.party) && holdsCompanions(visit) && (
              <p className="gp-sub">{words.companionsNotComing}</p>
            )}
            <TextAction focus="change" onClick={onChange}>
              {words.change}
            </TextAction>
          </div>
        </section>
      );
    }
    case 'changing':
      if (asksWho(visit.party))
        return (
          <WhoComing
            visit={visit}
            words={words}
            actions={party}
            busy={view.busy}
            onNotSure={() => onAnswer('notSure')}
            onKeep={onKeep}
          />
        );

      return (
        <section className="gp-changing" aria-labelledby="gp-new-h">
          {recorded != null && (
            <p className="gp-sub">
              {recorded.by == null
                ? words.answered(recorded.answer, dayOf(recorded.on, lang))
                : words.answerIs(recorded.answer)}
            </p>
          )}
          <h2 id="gp-new-h" className="gp-h2" tabIndex={-1} data-focus="newHead">
            {words.newAnswer}
          </h2>
          <AnswerRows
            words={words}
            current={recorded?.answer ?? null}
            busy={view.busy}
            goesOn={!visit.yesRecords}
            onAnswer={onAnswer}
          />
          <TextAction focus="keep" onClick={onKeep}>
            {words.keep}
          </TextAction>
        </section>
      );
    case 'closed':
      return <Closed visit={visit} words={words} onKitchen={() => kitchen.open('closed')} />;
    case 'tellUs':
      return view.result === 'thanks' ? (
        <div className="gp-told" role="status" aria-live="polite">
          <span className="gp-mark is-coming is-28" aria-hidden="true">
            <Glyph name="tick" size={17} weight={3} />
          </span>
          <p tabIndex={-1} data-focus="thanks">
            {words.tellThanks}
          </p>
        </div>
      ) : (
        <section className="gp-tell" aria-labelledby="gp-tell-h">
          <h2 id="gp-tell-h" className="gp-h2" tabIndex={-1} data-focus="tellHead">
            {words.tellQuestion}
          </h2>
          <p className="gp-sub">{words.tellLine}</p>
          {view.result === 'failed' && <Notice kind="broken">{words.tellFailed}</Notice>}
          {view.result === 'limited' && (
            <Notice kind="attention" alert>
              {words.tellLimited}
            </Notice>
          )}
          <Filled busy={view.busy} focus="tellThem" onClick={onTellThem}>
            {words.tellThem}
          </Filled>
          <button className="gp-outlined" type="button" onClick={onGoBack}>
            {words.goBack}
          </button>
        </section>
      );
  }
}

/** Answers closed: by the date to answer by, at the start, by a pause, or with the event over. */
export function Closed({
  visit,
  words,
  onKitchen,
}: {
  visit: Visit;
  words: Words;
  onKitchen: () => void;
}) {
  const { recorded, phase, lang } = visit;
  const said =
    recorded == null
      ? words.didNotAnswer
      : recorded.by != null
        ? words.answerIs(recorded.answer)
        : words.answered(recorded.answer, dayOf(recorded.on, lang));

  if (phase === 'calledOff') return null;
  if (phase === 'over' || phase === 'finished') {
    return (
      <div className="gp-ended">
        {phase === 'finished' && <Thanks line={THANK_YOU} hosts={words.hosts} />}
        <p className="gp-sub">{said}</p>
      </div>
    );
  }

  if (phase === 'paused') {
    return (
      <section className="gp-closed" aria-labelledby="gp-closed-h">
        <h2 id="gp-closed-h" className="gp-h2 is-19">
          {said}
        </h2>
        {!visit.started && (
          <>
            <TextAction off focus="change" describedBy="gp-reason">
              {words.change}
            </TextAction>
            <p id="gp-reason" className="gp-sub">
              {words.pausedReason}
            </p>
          </>
        )}
      </section>
    );
  }

  const saved = !visit.started && visit.kitchen?.saved === true;
  const by =
    visit.started || visit.replyBy == null || !answersClosedByDate(visit)
      ? null
      : dayOf(visit.replyBy, lang);
  const asked = dateAsked(visit) != null;
  const line = asked
    ? by == null
      ? DATE_WORDS[lang].closed
      : filledDates(DATE_WORDS[lang].closedBy, { date: by })
    : by == null
      ? words.closed
      : recorded == null || recorded.answer === 'notSure'
        ? words.closedByNotSure(by)
        : words.closedBy(by);

  return (
    <section className="gp-closed is-live" aria-labelledby="gp-closed-h">
      <h2 id="gp-closed-h" className="gp-h2 is-19" tabIndex={-1} data-focus="greeting">
        {said}
      </h2>
      {recorded?.by != null && (
        <p className="gp-sub is-recorded">
          {words.recordedOn(recorded.by, dayOf(recorded.on, lang))}
        </p>
      )}
      {saved && <GuestKitchenSaved lang={lang} />}
      <p className="gp-sub">{line}</p>
      {!visit.started && recorded?.answer === 'coming' && (
        <TextAction
          focus="kitchen"
          {...(saved ? { describedBy: GUEST_KITCHEN_SAVED_ID } : {})}
          icon={<Line name="pencil" size={18} weight={2.2} />}
          onClick={onKitchen}
        >
          {words.kitchen}
        </TextAction>
      )}
    </section>
  );
}
