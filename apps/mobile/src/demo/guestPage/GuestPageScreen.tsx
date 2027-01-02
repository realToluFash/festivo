import type { GuestDetails } from '@soirely/api-client';
import { ownState, shownReply } from '@soirely/domain';
import { useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MarkInvited } from '../../components/GuestInvitation.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { PageToast } from '../../components/Summary.tsx';
import { type TextHandle, TitleCap } from '../../components/Text.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { tokens } from '../../theme/tokens.ts';
import { Behind } from '../Behind.tsx';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { EditGuest } from '../editGuest/EditGuest.tsx';
import { draftFrom, sameGuest, savedIn } from '../editGuest/editGuestRules.ts';
import { PLAIN } from '../editGuest/editGuestStates.ts';
import type { Answer } from '../editGuest/useEditGuest.ts';
import type { GuestDraft } from '../addGuest/guestFormRules.ts';
import { EventsShell } from '../events/Route.tsx';
import { sideOf } from '../guestList/GuestListFrame.tsx';
import { GuestListPage, type Within } from '../guestList/GuestListScreen.tsx';
import {
  type Choice,
  type Guest,
  type Start,
  asDraft,
  startOf,
} from '../guestList/guestListRules.ts';
import { named } from '../guestList/guestListSample.ts';
import { LONG_LIST, longListAt } from '../guestList/longList.ts';
import { Grown } from '../overviewStages/StageMarks.tsx';
import { capUnderName } from '../overviewStages/overviewStagesFit.ts';
import { largerTextGrowth } from '../overviewStages/overviewStagesRules.ts';
import { VIEWER_LOOKING } from '../overviewStages/overviewStagesSample.ts';
import {
  type Seen,
  begunAs,
  guestsIn,
  keepVisit,
  startVisit,
  triedAgain,
  useVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { useEventWays, useOpensOver } from '../overviewStages/useEventWays.ts';
import { writeHref } from '../writeToGuests/writeForEvent.ts';
import { tabFoot } from '../tabFoot.ts';
import { type Act, GuestPage, type Visit } from './GuestPage.tsx';
import { BarDots, GuestMenu } from './GuestPageMenu.tsx';
import { AgreeSheet, RecordSheet } from './GuestPageRecord.tsx';
import {
  type Action,
  type Told,
  agreed,
  invited,
  linkSent,
  menuOf,
  notInvited,
  offers,
  recorded,
  relinked,
  reopened,
} from './guestPageRules.ts';
import { HOST, LISTED, detailsOf } from './guestPageSample.ts';
import { ReplaceAsk, StandInSheet, TellSheet } from './GuestPageSheets.tsx';
import { SpeechProvider, useSpeech } from './GuestPageSpeech.tsx';
import {
  type Over,
  type PageStart,
  STARTS,
  type StateKey,
  clockOf,
  listStartOf,
  saidNow,
  standsOf,
} from './guestPageStates.ts';
import { actionWords, story } from './guestPageWords.ts';
import { changedIn, detailsIn, foundIn, seatIn, standsIn } from './guestsKept.ts';

/** How long a send takes here to answer, so its waiting can be seen. */
const ANSWERS_MS = 900;

export function GuestPageScreen({ state, language }: { state: StateKey; language: Language }) {
  return <GuestPageFrom start={STARTS[state]} language={language} />;
}

export function GuestPageFrom({ start, language }: { start: PageStart; language: Language }) {
  return (
    <GuestsShell language={language} views={start.member === 'viewer'}>
      <PageState start={start} />
    </GuestsShell>
  );
}

export function GuestsShell({
  language,
  views,
  children,
}: {
  language: Language;
  views: boolean;
  children: ReactNode;
}) {
  const page = <SpeechProvider language={language}>{children}</SpeechProvider>;

  return views ? (
    <EventsShell uplifted looking={VIEWER_LOOKING}>
      {page}
    </EventsShell>
  ) : (
    <EventsShell uplifted>{page}</EventsShell>
  );
}

function PageState({ start }: { start: PageStart }) {
  const { layout } = useShell();
  const open = () => {
    const listed = start.phase === 'draft' ? asDraft(LISTED) : LISTED;
    const first = named(start.guest, listed);
    if (first == null) throw new Error(`${start.guest} is not on the list`);
    const gone = start.read === 'gone' ? first : null;
    const list = listStartOf(start, startOf('top', layout));
    const { again } = start;
    const event = LONG_LIST.id;
    const seen = startVisit(
      longListAt(
        list.stage,
        list.member,
        list.offlineAsOf,
        again == null
          ? undefined
          : {
              alone: false,
              fails: again.fails,
              finds: (visit) => foundIn(visit, event, first.id, again.finds),
            },
      ),
      listed.filter((guest) => guest !== gone),
      (visit) => {
        const told = changedIn(visit, event, first.id, start.told);

        return again?.done ? triedAgain(told, event) : told;
      },
    );
    const link = linkOf(start.told(detailsOf(first, start.phase === 'draft')));

    return { seen, list, page: { start, first, gone, link } };
  };
  const [opened, setOpened] = useState(() => ({ round: 0, ...open() }));
  const reopen = useRef(open);
  useEffect(() => {
    reopen.current = open;
  });
  const { seen } = opened;
  useFocusEffect(
    useCallback(() => {
      const left = visitNow().events[seen.told.event.id];
      if (left == null || begunAs(left) !== begunAs(seen)) {
        const again = reopen.current();
        setOpened((was) => ({ round: was.round + 1, ...again }));
      }
      // A link begins a visit as it is drawn and tells nobody, so the page is told here.
      keepVisit({ ...visitNow() });
    }, [seen]),
  );
  const { round, ...page } = opened;

  return <Guests key={round} {...page} filter={null} />;
}

const OPENS = {
  edit: 'edit',
  markInvited: 'mark',
  record: 'record',
  replace: 'replace',
  agree: 'agree',
} as const satisfies Partial<Record<Action, Over>>;

type ListPage = NonNullable<Within['page']>;

/** When a guest’s link was last replaced, which tells one link from the next. */
const linkOf = (guest: GuestDetails): string | null => guest.linkReplacement?.at ?? null;

/** `link` is the one a replacement that failed left in use. */
interface Visiting extends Visit {
  link: string | null;
}

const visiting = (guest: string): Visiting => ({
  guest,
  read: 'read',
  over: null,
  said: null,
  link: null,
});

/** A list of guests with each one's own page: an event's as the visit has it, or a state of the boards. What is done on a page is kept in the visit, where the list, the Overview and Events all read it. */
export function Guests({
  seen,
  list,
  filter,
  ways: added,
  contactsNote,
  notices = null,
  onPageOver,
  onRead,
  page = null,
  covered = false,
}: {
  seen: Seen;
  list: Start;
  filter: Choice | null;
  /** A demo's own ways to add to the list, beside the event's. */
  ways?: Within['ways'];
  contactsNote?: Within['contactsNote'];
  notices?: Within['notices'];
  onPageOver?: Within['onPageOver'];
  onRead?: Within['onRead'];
  page?: { start: PageStart; first: Guest; gone: Guest | null; link: string | null } | null;
  /** A demo's own page or sheet stands over the list. */
  covered?: boolean;
}) {
  const { layout, tell } = useShell();
  const { t, language } = useSpeech();
  const areas = useEventWays(seen, language);
  const ways = useMemo(() => (added == null ? areas : { ...areas, ...added }), [areas, added]);
  const opensOver = useOpensOver();
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { id: event } = seen.told.event;
  const all = useVisit();
  const { told } = all.events[event] ?? seen;
  const start = page?.start ?? null;
  const gone = page?.gone ?? null;
  const stands = useMemo(
    () =>
      start == null
        ? standsIn(told, seen.listOnly)
        : standsOf(
            start.member === 'manager' && !told.reader.edits
              ? { ...start, member: 'viewer' }
              : start,
          ),
    [start, told, seen.listOnly],
  );
  const now = start == null ? told.now : clockOf(start);
  const [reported, setReported] = useState<ReadonlySet<string>>(
    () => new Set(page?.start.reported ? [page.first.id] : []),
  );
  const [visit, setVisit] = useState<Visiting>(() =>
    page == null
      ? visiting('')
      : {
          guest: page.first.id,
          read: page.start.read,
          over: page.start.over,
          said: page.start.said,
          link: page.link,
        },
  );
  const [sending, setSending] = useState(false);
  /** Whose seat a decline gave back. */
  const [freed, setFreed] = useState<ReadonlySet<string>>(new Set());
  const arrives = useRef(start?.arrives ?? null);
  const [theirs, setTheirs] = useState(false);
  const offline = told.offlineAsOf != null;
  const [refused, setRefused] = useState(false);
  const [round, setRound] = useState(0);
  const [toast, setToast] = useState<{ words: string; marks: string | null } | null>(null);
  const [startsMenu] = useState(start?.over === 'menu');
  const guestAt = (id: string): Guest | null =>
    guestsIn(all, event)?.find((one) => one.id === id) ?? (gone?.id === id ? gone : null);
  const detailsFor = (id: string): GuestDetails | null => {
    const guest = guestAt(id);

    return guest == null ? null : detailsIn(all, event, guest);
  };

  const dots = useRef<ViewInstance>(null);
  const name = useRef<TextHandle>(null);
  const opener = useRef<ScreenReaderTarget | null>(null);
  const waiting = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = waiting.current;

    return () => timers.forEach(clearTimeout);
  }, []);
  const later = (then: () => void) => {
    const timer = setTimeout(() => {
      waiting.current.delete(timer);
      then();
    }, ANSWERS_MS);
    waiting.current.add(timer);
  };
  const answers = (then: () => void, refuses: () => void) => {
    setSending(true);
    setRefused(false);
    later(() => {
      setSending(false);
      if (offline) refuses();
      else then();
    });
  };

  const reminds = start?.reminds ?? null;
  const asked = page?.first.id ?? null;
  useEffect(() => {
    if (reminds != null && asked != null)
      opensOver(writeHref(event, asked, language, reminds), name.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visitOf = (id: string) => (visit.guest === id ? visit : visiting(id));
  const put = (id: string, part: Partial<Visiting>) =>
    setVisit((was) => ({ ...(was.guest === id ? was : visiting(id)), ...part }));
  const landed = (id: string, part: Partial<Visiting>) =>
    setVisit((was) => (was.guest === id ? { ...was, ...part } : was));
  const change = (id: string, to: (guest: GuestDetails) => GuestDetails) =>
    keepVisit(changedIn(visitNow(), event, id, to));
  const seatOf = (one: Guest) =>
    freed.has(one.id) ? null : (start?.seat ?? seatIn(all, event, one));
  const onLeft = useCallback((id: string) => {
    setToast(null);
    setVisit((was) => (was.guest === id ? visiting('') : was));
  }, []);
  const show = (id: string, over: Over, from: ScreenReaderTarget | null) => {
    if (over !== 'menu') {
      opener.current = from ?? name.current;
      setRound((times) => times + 1);
      setRefused(false);
      setTheirs(false);
    }
    put(id, { over });
  };

  const act =
    (id: string): Act =>
    (action, from) => {
      if (sending) return;
      put(id, { said: null, over: null });
      setToast(null);
      if (action === 'remind') opensOver(writeHref(event, id, language), name.current);
      else if (action in OPENS) show(id, OPENS[action as keyof typeof OPENS], from);
      else if (action === 'copy' && offline) later(() => landed(id, { said: 'notCopied' }));
      else if (action === 'copy') {
        const guest = detailsFor(id);
        const marks =
          guest != null &&
          shownReply(guest) === 'notYetInvited' &&
          offers(menuOf(guest, stands), 'markInvited');
        setToast({ words: t('guestList.linkCopied'), marks: marks ? id : null });
      } else
        answers(
          () => {
            change(id, action === 'unmark' ? notInvited : (guest) => reopened(guest, HOST, now));
            landed(id, action === 'unmark' ? { said: 'unmarked' } : {});
            moveScreenReaderFocus(name.current);
          },
          () => landed(id, { said: action === 'unmark' ? 'offline' : 'notReopened' }),
        );
    };

  const at = visit.guest;
  const guest = detailsFor(at);
  const showing = (which: Over) => visit.over === which && guest != null;
  const close = () => landed(at, { over: null });
  const done = (part: Partial<Visit>) => {
    opener.current = name.current;
    landed(at, { over: null, ...part });
  };
  const edits = useRef({
    arrives: [...(start?.edit?.arrives ?? [])],
    fails: start?.edit?.fails ?? 0,
  });
  const saveEdit = (draft: GuestDraft, base: GuestDraft): Answer => {
    const { current: next } = edits;
    if (visitNow().events[event]?.told.offlineAsOf != null) return 'offline';
    if (next.fails > 0) {
      next.fails -= 1;

      return 'notSaved';
    }
    const theirs = next.arrives.shift();
    if (theirs != null) change(at, theirs);
    const held = guestsIn(visitNow(), event)?.find((one) => one.id === at);
    if (held == null) return 'notSaved';
    const details = detailsIn(visitNow(), event, held);
    if (!sameGuest(draftFrom(details), base)) return { theirs: draftFrom(details) };
    keepVisit(savedIn(visitNow(), event, at, draft));
    done({ said: 'saved' });

    return 'saved';
  };
  const stays = () => setRefused(true);
  const record = (heard: Told, replaces = false) =>
    answers(() => {
      const { current: theirReply } = arrives;
      arrives.current = null;
      if (theirReply != null && !replaces) {
        change(at, theirReply);
        setTheirs(true);

        return;
      }
      change(at, (was) => {
        const next = recorded(was, heard, HOST, now);
        if (ownState(next) === 'notComing') setFreed((others) => new Set([...others, at]));

        return next;
      });
      done({ said: 'recorded' });
    }, stays);
  const growth = list.largerText ? largerTextGrowth(fontScale) : 1;
  const cap = capUnderName(fontScale);
  const asking = showing('replace');
  const covers = asking || showing('record') || showing('edit');
  useSystemBack(asking, () => {
    if (!sending) close();
  });
  const barDots: ListPage['dots'] = (open) => {
    if (open == null)
      return (
        <BarDots
          label={story(t, 'listActions')}
          open={false}
          onPress={() => tell(`${story(t, 'listActions')} is not part of this demo.`)}
          testID="demo.guestPage.listActions"
        />
      );
    const details = detailsFor(open.id);
    const shown = visitOf(open.id);
    if (details == null || shown.read !== 'read' || menuOf(details, stands).length === 0)
      return null;

    return (
      <BarDots
        opener={dots}
        label={story(t, 'guestActions')}
        open={shown.over === 'menu'}
        onPress={() => show(open.id, 'menu', dots.current)}
        testID="demo.guestPage.actions"
      />
    );
  };
  const drawn: ListPage['draw'] = (open) => {
    const { id } = open.guest;
    const details = detailsFor(id);
    if (details == null) return null;
    const shown = visitOf(id);

    return (
      <TitleCap.Provider key={id} value={cap}>
        <GuestPage
          event={told.event}
          open={open}
          upright={layout === 'portrait'}
          guest={details}
          seat={seatOf(open.guest)}
          stands={stands}
          offline={offline}
          reported={reported.has(id)}
          visit={{ ...shown, said: saidNow(shown.said, offline, linkOf(details) !== shown.link) }}
          further={start?.further === true && id === page?.first.id}
          refs={{ dots, name }}
          onAction={act(id)}
          onOver={(over, from) => show(id, over, from)}
          onRetry={() => {
            put(id, { read: 'loading' });
            later(() => landed(id, { read: 'read' }));
          }}
          onLeft={onLeft}
        />
      </TitleCap.Provider>
    );
  };

  return (
    <View style={styles.fill}>
      <Behind covered={covers} style={styles.fill}>
        <GuestListPage
          seen={seen}
          filter={filter}
          covered={covered || covers}
          within={{
            start: list,
            ways,
            contactsNote,
            notices,
            onPageOver,
            onRead,
            language,
            page: {
              from:
                start?.companion == null
                  ? null
                  : (page?.first.companions[start.companion]?.id ?? null),
              gone,
              dots: barDots,
              draw: drawn,
            },
          }}
        />
      </Behind>
      {guest != null && (
        <Grown.Provider value={growth}>
          <TitleCap.Provider value={cap}>
            <GuestMenu
              open={showing('menu')}
              startsOpen={startsMenu}
              opener={dots}
              name={guest.fullName}
              menu={menuOf(guest, stands)}
              side={sideOf(layout)}
              pane={layout === 'landscape'}
              onChoose={(action) => act(at)(action, dots.current)}
              onClose={close}
            />
            <RecordSheet
              key={`record.${at}.${round}`}
              open={showing('record')}
              guest={guest}
              event={told.event}
              started={stands.startedOn != null}
              sending={sending}
              refused={refused}
              theirs={theirs}
              {...(start != null && round === 0 && { starts: start.record })}
              opener={opener}
              onClose={close}
              onSave={record}
            />
            <AgreeSheet
              key={`agree.${at}.${round}`}
              open={showing('agree')}
              guest={guest}
              sending={sending}
              refused={refused}
              opener={opener}
              onClose={close}
              onSave={(how) =>
                answers(() => {
                  change(at, (was) => agreed(was, how, HOST, now));
                  done({ said: 'saved' });
                }, stays)
              }
            />
            <MarkInvited
              key={`mark.${at}.${round}`}
              open={showing('mark')}
              sending={sending}
              refusal={refused ? 'offline' : null}
              opener={opener}
              onClose={close}
              onMark={(how) =>
                answers(() => {
                  change(at, (was) => invited(was, how, HOST, now));
                  done({});
                }, stays)
              }
            />
            <TellSheet
              key={`tell.${at}.${round}`}
              open={showing('tell')}
              name={guest.fullName}
              event={told.event}
              email={guest.email != null && guest.optOuts?.email == null}
              whatsApp={guest.whatsAppConsent != null}
              sending={sending}
              opener={opener}
              onSend={() =>
                answers(
                  () => {
                    change(at, linkSent);
                    done({});
                    setToast({
                      words: t('tellGuests.sendingToName', { name: guest.fullName }),
                      marks: null,
                    });
                  },
                  () => landed(at, { over: null, said: 'offline' }),
                )
              }
              onClose={() => done({ said: 'linkReplaced' })}
            />
            <StandInSheet
              open={showing('seat') || showing('conversation')}
              title={
                visit.over === 'seat' ? t('seating.seatBlock') : t('guestList.theirConversation')
              }
              opener={opener}
              onClose={close}
            />
            {showing('edit') && (
              <EditGuest
                key={`edit.${at}.${round}`}
                language={language}
                start={(round === 0 ? start?.edit : null) ?? PLAIN}
                event={told.event}
                saved={draftFrom(guest)}
                guests={(guestsIn(all, event) ?? []).filter((one) => one.id !== at)}
                offlineAsOf={told.offlineAsOf}
                arrives={round > 0}
                onRetry={() => keepVisit(triedAgain(visitNow(), event))}
                onSave={saveEdit}
                onClose={() => {
                  close();
                  moveScreenReaderFocus(opener.current);
                }}
              />
            )}
            {asking && (
              <ReplaceAsk
                name={guest.fullName}
                event={told.event}
                sending={sending}
                onKeep={close}
                onReplace={() =>
                  answers(
                    () => {
                      change(at, (was) => relinked(was, now));
                      setReported((was) => new Set([...was].filter((id) => id !== at)));
                      show(at, 'tell', dots.current);
                    },
                    () =>
                      landed(at, {
                        over: null,
                        said: 'notReplacedOffline',
                        link: linkOf(guest),
                      }),
                  )
                }
              />
            )}
          </TitleCap.Provider>
        </Grown.Provider>
      )}
      {toast != null && (
        <PageToast
          words={toast.words}
          action={
            toast.marks == null
              ? null
              : {
                  label: actionWords(t, 'markInvited'),
                  onPress: () => {
                    const { marks } = toast;
                    if (marks != null) act(marks)('markInvited', dots.current);
                  },
                }
          }
          onClose={() => setToast(null)}
          bottom={
            layout === 'phone'
              ? tabFoot(insets.bottom) + PHONE_TAB_BAR + tokens.spaceMd
              : Math.max(insets.bottom, tokens.spaceLg)
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
