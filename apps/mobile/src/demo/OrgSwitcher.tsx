import { router, usePathname } from 'expo-router';
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { arrive } from '../components/OrgMark.tsx';
import { OrgDropDown } from '../components/OrgDropDown.tsx';
import { SETTLED_MS, useWindowOrigin } from '../components/Screen.tsx';
import { type Switched, SwitchedProvider } from '../components/SwitchedNotice.tsx';
import type { Tell } from '../components/TodayParts.tsx';
import type { OrgOpening } from '../components/todayShell.ts';
import { useLayout } from '../layout/useLayout.ts';
import { CreateWalkWindow, type WalkOpening, deviceNow } from '../components/CreateWalkWindow.tsx';
import { TermsReadyWindow } from './termsAtFounding/TermsReadyWindow.tsx';
import type { TermsMode } from './termsAtFounding/terms.ts';
import { NotAvailableWindow } from './countryNotAvailable/NotAvailableWindow.tsx';
import {
  type NotAvailableOpening,
  type NotAvailableState,
  backFromReady,
  openingOf,
} from './countryNotAvailable/rules.ts';
import { inModal } from '../kit/anchoredMenu.ts';
import { type Walk, type WalkAnswer, freshWalk } from '../kit/createWalk.ts';
import {
  type CreateState,
  SAMPLE_CURRENCIES,
  SAMPLE_FOUNDED,
  answerTo,
  focusOf,
  foundedPlace,
  walkFor,
} from './createOrg/CreateWalk.ts';
import { linkMoved } from './events/EventLink.ts';
import { ManagedBanner } from './Managed.tsx';
import {
  type DropFrame,
  type Place,
  type Session,
  type SwitcherState,
  VIEWER,
  answer,
  ask,
  currentPlace,
  expand,
  founded,
  frameFor,
  notNow,
  openerLabel,
  pick,
  placeOf,
  sending,
  sessionFor,
  settled,
  waitingOf,
  withoutPlaces,
} from './OrgSwitcherModel.ts';

const SENDING_MS = 900;
const SEND_MS = 1200;
/** A deep-linked Creating… holds long enough to be looked at, then lands. */
const HELD_MS = 8000;

const store = {
  session: sessionFor('populated'),
  listeners: new Set<() => void>(),
};

function subscribe(listener: () => void) {
  store.listeners.add(listener);

  return () => {
    store.listeners.delete(listener);
  };
}

function setSession(next: Session) {
  store.session = next;
  store.listeners.forEach((listener) => listener());
}

function useSession(): Session {
  return useSyncExternalStore(subscribe, () => store.session);
}

export type OpenerRef = RefObject<ViewInstance | null>;

interface Switcher {
  register: (opener: OpenerRef, primary: boolean) => () => void;
  show: (opener: OpenerRef) => void;
  openedBy: OpenerRef | null;
  startWalk: (opener: OpenerRef) => void;
  registerStart: (opener: OpenerRef) => () => void;
  /** Accept and join or Decline, from the switcher or from no organisation's Invitations. */
  answerInvite: (id: string, yes: boolean) => void;
  /** Open, once joined from no organisation: into it, the notice focused. */
  openJoined: (id: string) => void;
  /** An event's link from another organisation, once the event has loaded: into it, the notice read where it lands (sc-80863). */
  linkMove: (id: string) => void;
}

const SwitcherContext = createContext<Switcher | null>(null);

function useSwitcher(): Switcher {
  const switcher = useContext(SwitcherContext);
  if (switcher == null) throw new Error('An organisation switcher is drawn inside a demo route.');

  return switcher;
}

const OPEN_AFTER_MS = SETTLED_MS;
const TODAY = '/demo/today';

/** Created from another page: Today says it once it is there. */
const landing: { words: string | null } = { words: null };

/** One drop-down per route, opened from whichever opener was tapped; with ?switcher= it opens on load in that state. */
export function OrgSwitcherProvider({
  state,
  create = null,
  terms = null,
  notAvailable = null,
  none = false,
  invited = false,
  place = null,
  places = null,
  statusBar = 'dark',
  tell,
  children,
}: {
  state: SwitcherState | null;
  /** The one organisation the page is in, as the door code's Lumen Feiras (sc-31774); the demo's own session comes back when it closes. */
  place?: Place | null;
  /** The organisations the page may switch between, opened in the first (sc-205036); a constant, since a new list starts again. */
  places?: readonly Place[] | null;
  /** ?create=: the walk opens on load in that state; `created` lands in the new organisation. */
  create?: CreateState | null;
  /** ?terms=: step 3 is sc-150522's, with the Terms line or with none while the Terms are unpublished, `name` its name. */
  terms?: { mode: TermsMode; name: string } | null;
  /** ?create=country-not-available…: step 2 with Cuba chosen (sc-150613, sc-158854), drawn alone. */
  notAvailable?: NotAvailableState | null;
  /** ?orgs=none: Folake in no organisation. */
  none?: boolean;
  /** With none, ?state=invitations: her two invitations waiting. */
  invited?: boolean;
  statusBar?: 'light' | 'dark';
  tell: Tell;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const phone = useLayout().kind === 'phone';
  const { width, height } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const origin = useWindowOrigin();
  const session = useSession();
  const [frame, setFrame] = useState<DropFrame | null>(null);
  const [openedBy, setOpenedBy] = useState<OpenerRef | null>(null);
  const [visit, setVisit] = useState(0);
  const [switched, setSwitched] = useState<Switched | null>(() => {
    if (landing.words != null) return { words: landing.words, focus: true };
    if (create === 'created')
      return { words: t('switcher.switched', { name: SAMPLE_FOUNDED.name }), focus: true };

    return null;
  });
  const [walking, setWalking] = useState<WalkOpening | null>(null);
  const [walkOpen, setWalkOpen] = useState(false);
  const starter = useRef<OpenerRef | null>(null);
  const openers = useRef(new Map<OpenerRef, boolean>());
  const slots = useRef(0);
  const back = useRef<ViewInstance | null>(null);
  const opening = useRef<OpenerRef | null>(null);
  const autoOpened = useRef(false);

  useLayoutEffect(() => {
    if (place == null) return undefined;
    const before = store.session;
    setSession({ ...sessionFor('one'), places: [place], current: place.id });

    return () => setSession(before);
  }, [place]);

  useLayoutEffect(() => {
    const first = places?.[0];
    if (places == null || first == null) return undefined;
    const before = store.session;
    setSession({ ...sessionFor('one'), places, current: first.id });

    return () => setSession(before);
  }, [places]);

  useLayoutEffect(() => {
    if (place != null || places != null || (state == null && create == null && !none)) return;
    const base = sessionFor(state ?? 'one');
    const start = none ? withoutPlaces(base, invited) : base;
    if (create === 'created') arrive(SAMPLE_FOUNDED.id);
    setSession(create === 'created' ? founded(start, SAMPLE_FOUNDED) : start);
  }, [state, create, none, invited, place, places]);

  useEffect(() => {
    landing.words = null;
  }, []);

  const show = useCallback(
    (opener: OpenerRef, auto = false) => {
      const view = opener.current;
      if (view == null) return;

      view.measureInWindow((x, y, w, h) => {
        if (opening.current !== opener) {
          if (!auto) setSession(settled(store.session));
          setVisit((count) => count + 1);
        }
        opening.current = opener;
        back.current = view;
        setFrame(
          frameFor({
            opener: { x, y: inModal(y, origin), width: w, height: h },
            window: { width, height },
            insets: { bottom },
            phone,
          }),
        );
        setOpenedBy(opener);
      });
    },
    [width, height, bottom, phone, origin],
  );

  useEffect(() => {
    if (state == null || autoOpened.current || (create != null && create !== 'created')) return;
    const wait = setTimeout(() => {
      autoOpened.current = true;
      const first = [...openers.current].find(([ref, primary]) => primary && ref.current != null);
      if (first != null) show(first[0], true);
    }, OPEN_AFTER_MS);

    return () => clearTimeout(wait);
  }, [state, show, create]);

  useEffect(() => {
    if (openedBy == null) return;
    const wait = setTimeout(() => show(openedBy), SETTLED_MS);

    return () => clearTimeout(wait);
    // The opener moves when the window turns, so the drop-down follows it there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]);

  const close = useCallback(() => {
    opening.current = null;
    setOpenedBy(null);
  }, []);
  const register = useCallback((opener: OpenerRef, primary: boolean) => {
    openers.current.set(opener, primary);

    return () => {
      openers.current.delete(opener);
    };
  }, []);
  const slot = useCallback(() => {
    slots.current += 1;

    return () => {
      slots.current -= 1;
    };
  }, []);
  const onPick = useCallback(
    (id: string) => {
      const next = pick(store.session, id);
      setSession(next);
      close();

      const words = t('switcher.switched', { name: currentPlace(next).name });
      if (slots.current > 0) setSwitched({ words });
      else tell(words);
    },
    [t, tell, close],
  );
  const held = useRef(create === 'creating');
  const openWalk = useCallback((opener: OpenerRef | null, walk: Walk, from: CreateState | null) => {
    setWalking((last) => ({
      visit: (last?.visit ?? 0) + 1,
      walk,
      focus: focusOf(from, walk),
      toPick: from === 'country-list',
      opener,
    }));
    setWalkOpen(true);
  }, []);
  /** Nothing is sent: Create answers from the sample. */
  const sendWalk = useCallback(
    (walk: Walk) =>
      new Promise<WalkAnswer<Walk>>((resolve) => {
        const wait = held.current ? HELD_MS : SEND_MS;
        held.current = false;
        setTimeout(() => resolve(answerTo(walk)), wait);
      }),
    [],
  );
  const onCreate = useCallback(() => {
    const opener = opening.current;
    close();
    openWalk(opener, freshWalk(deviceNow()), null);
  }, [close, openWalk]);
  const startWalk = useCallback(
    (opener: OpenerRef) => openWalk(opener, freshWalk(deviceNow()), null),
    [openWalk],
  );
  const registerStart = useCallback((opener: OpenerRef) => {
    starter.current = opener;

    return () => {
      if (starter.current === opener) starter.current = null;
    };
  }, []);
  const onCancelWalk = useCallback(() => setWalkOpen(false), []);
  const [refusing, setRefusing] = useState<NotAvailableOpening | null>(null);
  const [readying, setReadying] = useState<Walk | null>(null);

  useEffect(() => {
    if (notAvailable == null) return undefined;
    const wait = setTimeout(() => setRefusing(openingOf(notAvailable)), OPEN_AFTER_MS);

    return () => clearTimeout(wait);
  }, [notAvailable]);
  const onCreated = useCallback(
    (walk: Walk) => {
      const place = foundedPlace(walk);
      const fromNoOrganisation = placeOf(store.session) == null;
      setSession(founded(store.session, place));
      arrive(place.id);
      setWalkOpen(false);

      const words = t('switcher.switched', { name: place.name });
      if (pathname !== TODAY) {
        landing.words = words;
        setTimeout(() => router.replace(TODAY), SETTLED_MS);
      } else if (slots.current > 0 || fromNoOrganisation) setSwitched({ words, focus: true });
      else tell(words);
    },
    [pathname, t, tell],
  );

  useEffect(() => {
    if (create == null || create === 'created') return;
    const wait = setTimeout(() => {
      const first = [...openers.current].find(([ref, primary]) => primary && ref.current != null);
      const walk = walkFor(create, t, phone);
      if (walk != null) openWalk(none ? starter.current : (first?.[0] ?? null), walk, create);
    }, OPEN_AFTER_MS);

    return () => clearTimeout(wait);
    // Once, as the route opens: a turn of the window keeps the walk as it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [create, none]);

  const answerInvite = useCallback((id: string, yes: boolean) => {
    setSession(sending(store.session, id, yes));
    setTimeout(() => {
      if (store.session.outcomes[id]?.kind !== 'busy') return;
      setSession(answer(store.session, id, yes));
    }, SENDING_MS);
  }, []);
  const openJoined = useCallback(
    (id: string) => {
      const next = pick(store.session, id);
      setSession(next);
      setSwitched({
        words: t('switcher.switched', { name: currentPlace(next).name }),
        focus: true,
      });
    },
    [t],
  );
  const linkMove = useCallback(
    (id: string) => {
      const next = linkMoved(store.session, id);
      setSession(next);
      setSwitched({ words: t('switcher.switched', { name: currentPlace(next).name }) });
    },
    [t],
  );
  const termsUp = terms != null && walking?.walk.step === 3 && walkOpen;
  const nigeriaUp = refusing != null || readying != null;
  const switcher = useMemo<Switcher>(
    () => ({
      register,
      show,
      openedBy,
      startWalk,
      registerStart,
      answerInvite,
      openJoined,
      linkMove,
    }),
    [register, show, openedBy, startWalk, registerStart, answerInvite, openJoined, linkMove],
  );

  return (
    <SwitcherContext.Provider value={switcher}>
      <SwitchedProvider slot={slot} switched={switched}>
        {terms == null && notAvailable == null ? (
          children
        ) : (
          <View
            style={styles.fill}
            importantForAccessibility={termsUp || nigeriaUp ? 'no-hide-descendants' : 'auto'}
          >
            {children}
          </View>
        )}
      </SwitchedProvider>
      {frame != null && (
        <OrgDropDown
          key={visit}
          session={session}
          frame={frame}
          open={openedBy != null}
          back={back}
          email={VIEWER.email}
          managed={
            <ManagedBanner
              onChange={() => {
                close();
                setTimeout(() => router.push('/demo/settings/account'), SETTLED_MS);
              }}
              testID={`switcher.invitation.${session.managed ?? ''}.managed`}
            />
          }
          onClose={close}
          onPick={onPick}
          onCreate={onCreate}
          onExpand={(id) => setSession(expand(store.session, id))}
          onAnswer={(invite, yes) => answerInvite(invite.id, yes)}
          onAsk={() => setSession(ask(store.session))}
          onNotNow={() => setSession(notNow(store.session))}
        />
      )}
      {refusing != null && (
        <NotAvailableWindow
          opening={refusing}
          email={VIEWER.email}
          currencies={SAMPLE_CURRENCIES}
          statusBar={statusBar}
          onOnward={(walk) => {
            setRefusing(null);
            setReadying({ ...walk, step: 3, refusal: null });
          }}
          onClose={() => setRefusing(null)}
        />
      )}
      {readying != null && (
        <TermsReadyWindow
          walk={readying}
          terms="unpublished"
          asksDiscard
          email={VIEWER.email}
          currencies={SAMPLE_CURRENCIES}
          statusBar={statusBar}
          create={sendWalk}
          onBack={() => {
            setReadying(null);
            setRefusing(backFromReady(readying));
          }}
          onClose={() => setReadying(null)}
          onCreated={(made) => {
            setReadying(null);
            onCreated(made);
          }}
        />
      )}
      {walking != null &&
        (terms != null && walking.walk.step === 3 ? (
          walkOpen && (
            <TermsReadyWindow
              key={`terms${walking.visit}`}
              walk={{ ...walking.walk, name: terms.name }}
              terms={terms.mode}
              email={VIEWER.email}
              currencies={SAMPLE_CURRENCIES}
              statusBar={statusBar}
              create={sendWalk}
              onClose={onCancelWalk}
              onCreated={onCreated}
            />
          )
        ) : (
          <CreateWalkWindow
            key={`walk${walking.visit}`}
            opening={walking}
            open={walkOpen}
            email={VIEWER.email}
            statusBar={statusBar}
            currencies={SAMPLE_CURRENCIES}
            managedBanner={
              <ManagedBanner
                onChange={() => {
                  onCancelWalk();
                  setTimeout(() => router.push('/demo/settings/account'), SETTLED_MS);
                }}
                testID="createWalk.managed"
              />
            }
            create={sendWalk}
            onCancel={onCancelWalk}
            onCreated={onCreated}
          />
        ))}
    </SwitcherContext.Provider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });

/** True under the paused page (?held=paused), where the openers name the paused organisation with no role (sc-83881). */
export const PausedHere = createContext(false);

/** What an opener draws and does; the one drawn first and in view is what ?switcher= opens from. */
export function useOrgOpener(ref: OpenerRef, primary = true): OrgOpening {
  const { t } = useTranslation();
  const { register, show, openedBy } = useSwitcher();
  const session = useSession();
  const paused = useContext(PausedHere);
  const place = currentPlace(session);
  const waiting = waitingOf(session);

  useEffect(() => register(ref, primary), [register, ref, primary]);

  return {
    id: place.id,
    name: place.name,
    waiting: waiting > 0 ? t('invitations.count', { count: waiting }) : null,
    expanded: openedBy === ref,
    label: openerLabel(place, waiting, paused),
    onPress: () => show(ref),
  };
}

/** The no-organisation screen's Start organisation: it opens the walk, and ?create= opens it from there. */
export function useStartWalk(opener: OpenerRef): () => void {
  const { startWalk, registerStart } = useSwitcher();

  useEffect(() => registerStart(opener), [registerStart, opener]);

  return () => startWalk(opener);
}

/** An event's link (sc-80863): `start` puts the account in Ire Events, as it was before the link; `move` moves it once the event has loaded. */
export function useLinkMove(): { start: () => void; move: (id: string) => void } {
  const { linkMove } = useSwitcher();

  return useMemo(
    () => ({ start: () => setSession(sessionFor('populated')), move: linkMove }),
    [linkMove],
  );
}

/** The organisation being worked in, or null for someone in none. */
export function useCurrentPlace(): Place | null {
  return placeOf(useSession());
}

/** No organisation's Invitations: the ones waiting, what came of each answer, and the switcher's own Accept and join, Decline and Open (sc-75471). */
export function useNoOrgInvitations() {
  const { answerInvite, openJoined } = useSwitcher();
  const session = useSession();

  return {
    invitations: session.invitations,
    outcomes: session.outcomes,
    answer: answerInvite,
    open: openJoined,
  };
}
