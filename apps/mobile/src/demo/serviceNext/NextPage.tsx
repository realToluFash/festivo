import { type FloorRead, type NextView, openWork } from '@soirely/domain';
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Behind } from '../Behind.tsx';
import { Words } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useStepsAsideForKeys } from '../underKeys.ts';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { tabFoot } from '../tabFoot.ts';
import { AskGuests, AskHead, AskInPlace, AskIntro, askedItem } from './AskPage.tsx';
import {
  AskCard,
  GivenCard,
  HeldCard,
  KitchenCard,
  OfferCard,
  RequestCard,
  StillWaitingCard,
} from './NextCards.tsx';
import { ServiceTabBar, UndoLine } from './NextFoot.tsx';
import {
  DidNotLoad,
  HeadNotices,
  NoAccess,
  NoSection,
  NothingToServe,
  Opening,
  PageHead,
  ToldNotice,
  TopLine,
} from './NextHead.tsx';
import { INK2, useLanding } from './NextKit.tsx';
import { type ListHandle, NextList, StaysAtTop } from './NextList.tsx';
import type { NextActs } from './nextActs.ts';
import { type Now, askKey, floorNow, stillWaiting, viewNow } from './nextNow.ts';
import type { Reading } from './nextStates.ts';
import { storyWords } from './nextWords.ts';
import { Allows, PressZone } from './PressZone.tsx';
import { TrayCard } from './TrayCard.tsx';

/** What the page is made of, one part a card, in the order a phone has them. */
interface Parts {
  /** The tray in hand, or the guests still waiting at the table it went to. */
  tray: ReactNode;
  offer: ReactNode;
  work: ReactNode;
  kitchen: ReactNode;
  nothing: boolean;
}

function partsOf(
  now: Now,
  floor: FloorRead,
  view: NextView,
  acts: NextActs,
  inPlace: boolean,
): Parts {
  const still = view.tray == null && stillWaiting(now).length > 0;
  const offer = view.tray == null && !still && view.onSection ? view.offer : null;
  // One somebody else took first stays where it was, to say so.
  const beaten = (floor.requests ?? []).filter((one) => now.beaten.includes(one.id));
  const asks =
    !inPlace || now.ask == null || view.asks.some((one) => askKey(one) === now.ask?.key)
      ? view.asks
      : [...view.asks, now.ask.opened];
  const open = openWork([...view.requests, ...beaten], asks).sort((a, b) =>
    a.at.localeCompare(b.at),
  );
  const held = view.waiting.some((one) => one.runOut.length > 0);

  return {
    tray:
      view.tray != null ? (
        <TrayCard {...{ now, acts }} tray={view.tray} lead={floor.floorLead ?? null} />
      ) : (
        still && <StillWaitingCard {...{ now, acts }} />
      ),
    offer: offer != null && <OfferCard {...{ now, offer, acts }} trip={view.platesPerTrip} />,
    work: (
      <>
        {view.given != null && <GivenCard view={view} />}
        {open.map((one) =>
          one.kind === 'request' ? (
            <RequestCard key={one.request.id} {...{ now, floor, acts }} request={one.request} />
          ) : (
            <AskCard
              key={askKey(one.ask)}
              ask={one.ask}
              open={now.ask?.key === askKey(one.ask)}
              onOpen={() => acts.openAsk(one.ask)}
            >
              {inPlace && now.ask?.key === askKey(one.ask) && (
                <PressZone stands={now.asked} strict isNew>
                  <AskInPlace {...{ now, acts }} ask={now.ask} />
                </PressZone>
              )}
            </AskCard>
          ),
        )}
      </>
    ),
    kitchen: (
      <>
        <HeldCard view={view} />
        <KitchenCard {...{ now, floor, view }} />
      </>
    ),
    nothing:
      view.tray == null &&
      !still &&
      offer == null &&
      view.given == null &&
      open.length === 0 &&
      !held &&
      view.onSection,
  };
}

export interface PageProps {
  event: string;
  now: Now;
  reading: Reading;
  /** Somebody else has the tray: said until the next step. */
  lost: string | null;
  /** The table the floor lead put first. */
  moved: string | null;
  acts: NextActs;
  /** The demo's own control. */
  control: ReactNode;
  list: RefObject<ListHandle | null>;
}

const ALWAYS = () => true;
const SIDE_LIST = 440;
const BAR_TOP = 8;
const ABOVE_TABS = 12;
const ABOVE_LINE = 8;
const LIST_END = 16;

/** Next: the tray in hand first, and everything else of the waiter's under it, or beside it on an iPad on its side. */
export function NextPage({ event, now, reading, lost, moved, acts, control, list }: PageProps) {
  const speech = useSpeech();
  const { t } = speech;
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const side = layout === 'landscape';
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const title = useLanding('title');
  const asking = useLanding('ask');
  const [line, setLine] = useState({ tall: 0, most: 0 });
  const floor = floorNow(now);
  const view = viewNow(now);
  const read = reading === 'read';
  const pressed = useRef({ last: { y: 0, x: 0 }, broughtUndo: { y: 0, x: 0 } });
  const pressesAt = (pageY: number, pageX: number) => {
    pressed.current.last = { y: pageY, x: pageX };
  };
  const step = now.undo?.step ?? 0;
  useLayoutEffect(() => {
    pressed.current.broughtUndo = pressed.current.last;
  }, [step]);
  const has = partsOf(now, floor, view, acts, layout === 'portrait');
  const aside = useStepsAsideForKeys();
  const undoes = read && now.undo != null && !aside;

  const barFoot = Math.max(insets.bottom - BAR_TOP, ABOVE_TABS);
  const tabs = aside
    ? 0
    : phone
      ? tabFoot(insets.bottom) + PHONE_TAB_BAR
      : BAR_TOP + PHONE_TAB_BAR + barFoot;
  const undoAt = tabs + ABOVE_TABS;
  const without = tabs + (phone ? ABOVE_LINE : 0);
  const end = undoes ? Math.max(without, undoAt + line.tall + ABOVE_LINE) : without;
  const most = Math.max(without, undoAt + line.most + ABOVE_LINE);
  const foot = most - end + LIST_END;
  const above = height - most;

  const who = t('service.next.who', {
    name: floor.yourName ?? '',
    sections: floor.yours.map((one) => one.name).join(', '),
  });
  const head = (
    <PageHead
      event={reading === 'noAccess' ? null : event}
      title={t('service.next.title')}
      line={!read ? null : floor.yours.length > 0 ? who : (floor.yourName ?? '')}
      now={now}
      upright={layout === 'portrait'}
      fresh={read}
      titleRef={title}
    />
  );
  const told = read && now.told != null && (
    <StaysAtTop testID="next.toldStays">
      <ToldNotice {...{ now, floor }} />
    </StaysAtTop>
  );
  const notices = read && <HeadNotices {...{ now, view, floor, lost, acts }} moved={moved} />;
  const instead =
    reading === 'opening' ? (
      <Opening />
    ) : reading === 'failed' ? (
      <DidNotLoad onRetry={acts.retry} />
    ) : reading === 'noAccess' ? (
      <NoAccess />
    ) : (
      !view.onSection && <NoSection lead={floor.floorLead ?? null} />
    );
  const zone = (children: ReactNode) => (
    <PressZone stands={now.gone} moved={(pageY) => pageY >= above} style={styles.cards}>
      {children}
    </PressZone>
  );
  const tray = (children: ReactNode) =>
    children != null &&
    children !== false && (
      <PressZone stands={now.changes} strict style={styles.cards}>
        {children}
      </PressZone>
    );
  // Only where the press that brought the line was under it can a second one be meant for that.
  const underUndo = () => {
    const { y, x } = pressed.current.broughtUndo;

    return y >= above && (!side || x >= SIDE_LIST);
  };
  const undo = undoes && (
    <Allows.Provider value={ALWAYS}>
      <PressZone
        stands={step}
        strict
        isNew
        moved={underUndo}
        style={[
          styles.undo,
          side ? styles.undoSide : phone ? styles.undoPhone : styles.undoUpright,
          { bottom: undoAt },
        ]}
      >
        <UndoLine
          {...{ now, floor }}
          onUndo={acts.undo}
          onTall={(tall) => setLine((was) => ({ tall, most: Math.max(was.most, tall) }))}
        />
      </PressZone>
    </Allows.Provider>
  );
  const bar = aside ? null : phone ? (
    <ServiceTabBar
      phone
      onTab={acts.elsewhere}
      style={[styles.tabsPhone, { bottom: tabFoot(insets.bottom) }]}
    />
  ) : (
    <View style={[styles.bar, { height: tabs }]}>
      <ServiceTabBar phone={false} onTab={acts.elsewhere} style={styles.tabsPad} />
    </View>
  );
  const ask = now.ask;

  if (side) {
    const { tray: inHand } = has;
    const empty = read && view.onSection && (inHand === false || inHand == null);

    return (
      <PressZone
        stands={now.moves}
        onFinger={pressesAt}
        style={[styles.page, { paddingTop: insets.top }]}
      >
        <TopLine back={t('myNight.title')} onBack={acts.back} control={control} />
        <View style={styles.panes}>
          <NextList
            ref={list}
            foot={LIST_END}
            style={[styles.listPane, { marginBottom: tabs }]}
            content={styles.listRoom}
            testID="next.list"
          >
            <View style={styles.cards}>
              {head}
              {view.tray == null && notices}
              {instead}
              {read && tray(has.offer)}
              {read && has.work}
              {read && has.kitchen}
            </View>
          </NextList>
          <View style={styles.trayPane}>
            <Behind style={styles.grow} covered={ask != null}>
              <NextList
                foot={foot}
                style={[styles.grow, { marginBottom: end }]}
                content={styles.trayRoom}
                testID="next.pane"
              >
                {zone(
                  <>
                    {told}
                    {view.tray != null && notices}
                    {tray(read && inHand)}
                    {empty && has.nothing && <NothingToServe />}
                    {empty && !has.nothing && (
                      <Words size={15} line={1.4} ink={INK2} accessible style={styles.noTray}>
                        {storyWords(speech).noTray}
                      </Words>
                    )}
                  </>,
                )}
              </NextList>
            </Behind>
            {ask != null && (
              <PressZone stands={now.asked} strict isNew style={[styles.over, styles.askPage]}>
                <NextList
                  key={ask.key}
                  foot={foot}
                  style={[styles.grow, { marginBottom: end }]}
                  content={styles.askRoom}
                  testID="next.askPane"
                >
                  {zone(
                    <>
                      <AskHead {...{ now, ask, acts }} within={false} />
                      <AskIntro />
                      <AskGuests {...{ now, ask, acts }} />
                    </>,
                  )}
                </NextList>
              </PressZone>
            )}
          </View>
        </View>
        {undo}
        {bar}
      </PressZone>
    );
  }

  return (
    <PressZone
      stands={now.moves}
      onFinger={pressesAt}
      style={[styles.page, { paddingTop: insets.top }]}
    >
      <Behind style={styles.grow} covered={phone && ask != null}>
        <TopLine back={t('myNight.title')} onBack={acts.back} control={control} />
        <NextList
          ref={list}
          foot={foot}
          style={[styles.grow, { marginBottom: end }]}
          content={phone ? styles.phoneRoom : styles.uprightRoom}
          testID="next.list"
        >
          {zone(
            <>
              {head}
              {told}
              {notices}
              {instead}
              {read && tray(has.tray === false ? has.offer : has.tray)}
              {read && has.work}
              {read && has.kitchen}
              {read && has.nothing && <NothingToServe />}
            </>,
          )}
        </NextList>
      </Behind>
      {phone && ask != null && (
        <PressZone
          stands={now.asked}
          strict
          isNew
          style={[styles.over, styles.askPage, { paddingTop: insets.top }]}
        >
          <TopLine
            back={t('service.next.title')}
            onBack={acts.closeAsk}
            control={control}
            testID="next.ask.close"
          />
          <NextList
            key={ask.key}
            foot={foot}
            style={[styles.grow, { marginBottom: end }]}
            content={styles.phoneRoom}
            testID="next.askPage"
          >
            {zone(
              <>
                <PageHead
                  title={t('service.ask.openTitle', {
                    table:
                      floor.courses[0]?.tables.find((one) => one.key === ask.table)?.name ?? '',
                  })}
                  line={t('service.ask.ranOut', { item: askedItem(ask) })}
                  now={now}
                  upright={false}
                  titleRef={asking}
                />
                <AskIntro />
                <AskGuests {...{ now, ask, acts }} />
              </>,
            )}
          </NextList>
        </PressZone>
      )}
      {undo}
      {bar}
    </PressZone>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: BOARD.colorPage },
  grow: { flex: 1, minWidth: 0 },
  over: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  askPage: { backgroundColor: BOARD.colorPage },
  cards: { gap: 16 },
  phoneRoom: { paddingTop: 8, paddingHorizontal: 20 },
  uprightRoom: { paddingTop: 8, paddingHorizontal: 32 },
  panes: { flex: 1, flexDirection: 'row' },
  listPane: {
    width: SIDE_LIST,
    flexGrow: 0,
    flexShrink: 0,
    borderRightWidth: 1,
    borderRightColor: tokens.colorBorder,
  },
  listRoom: { paddingTop: 4, paddingHorizontal: 24 },
  trayPane: { flex: 1, minWidth: 0 },
  trayRoom: { paddingTop: 12, paddingHorizontal: 28 },
  askRoom: { paddingTop: 4, paddingHorizontal: 28 },
  noTray: { padding: 4 },
  undo: { position: 'absolute' },
  undoPhone: { left: 12, right: 12 },
  undoUpright: { left: 32, right: 32 },
  undoSide: { left: SIDE_LIST + 28, right: 28 },
  tabsPhone: { position: 'absolute', left: 18, right: 18 },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingTop: BAR_TOP,
    borderTopWidth: 1,
    borderTopColor: BOARD.colorHairline,
    backgroundColor: BOARD.colorPage,
  },
  tabsPad: { width: 520, maxWidth: '92%' },
});
