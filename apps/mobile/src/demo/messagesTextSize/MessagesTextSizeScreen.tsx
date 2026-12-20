import { PHONE_EVENT_TABS } from '@soirely/domain';
import { router, type Href } from 'expo-router';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import {
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AREA_GLYPH } from '../../components/areaGlyph.ts';
import type { GlyphName } from '../../components/Glyph.tsx';
import { AutomaticTile } from '../../components/messages/AutomaticCard.tsx';
import { MiniComposer } from '../../components/messages/Composer.tsx';
import { ConversationListRow } from '../../components/messages/ConversationListRow.tsx';
import { Avatar } from '../../components/SettingsParts.tsx';
import { conversationBadge } from '../../components/messages/useConversationBadge.ts';
import { Row, RowList } from '../../components/SummaryRows.tsx';
import { Text, TitleCap } from '../../components/Text.tsx';
import { Title, useTitleCap } from '../../components/Title.tsx';
import {
  TabBar,
  TabBarFade,
  phoneTabBarClearance,
  tabBarFoot,
} from '../../components/TodayCover.tsx';
import { PAGE_TITLE, pageTitle } from '../../components/topTitle.ts';
import { entryLine } from '../../kit/automaticMessages.ts';
import { ALL_GUESTS, whoKey } from '../../kit/guestMessages.ts';
import { chipWords } from '../../kit/whoWords.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Choices } from '../focusedHeader/FocusedHeaderScreen.tsx';
import { SAMPLE_EVENT_ID } from '../messages/MessagesSample.ts';
import {
  ALL_GUESTS_COUNT,
  AUTOMATIC_CARD,
  LIST_ARRANGEMENTS,
  LIST_ATS,
  LIST_COUNTS,
  LIST_LANGUAGES,
  LIST_SENDERS,
  LIST_SIZES,
  composerScrolls,
  conversationHref,
  listCounts,
  newestFirst,
  shownList,
  type ListedRow,
  type ListArrangement,
  type ListAt,
  type ListCount,
  type ListLanguage,
  type ListSender,
  type ListSize,
} from './messagesTextSizeRules.ts';

export interface MessagesTextSizeStart {
  language: ListLanguage;
  size: ListSize;
  arrangement: ListArrangement;
  sender: ListSender;
  count: ListCount;
  at: ListAt;
}

type EventTab = (typeof PHONE_EVENT_TABS)[number] | 'more';

const EVENT_BAR: readonly (readonly [EventTab, GlyphName])[] = [
  ...PHONE_EVENT_TABS.map((area) => [area, AREA_GLYPH[area]] as const),
  ['more', 'dots'],
];

/** An event's Messages on a phone at its own text size, everything under the title drawn no larger than the title, as the product's event areas (sc-28812): from 1.35 the To chip and Write to your guests join the end of the list's scroll, so each guest's row can be brought clear of them and of the tab bar; below it, and on a tablet, the composer stays pinned above the tab bar as today (sc-193351). */
export function MessagesTextSizeScreen({ start }: { start: MessagesTextSizeStart }) {
  const { i18n } = useTranslation();
  const [language, setLanguage] = useState(start.language);
  const [size, setSize] = useState(start.size);
  const [arrangement, setArrangement] = useState(start.arrangement);
  const [sender, setSender] = useState(start.sender);
  const [count, setCount] = useState(start.count);
  const [opening, setOpening] = useState({ at: start.at, taken: 0 });
  const words = useMemo(
    () => i18n.cloneInstance({ lng: language, initAsync: false }),
    [i18n, language],
  );

  return (
    <I18nextProvider i18n={words}>
      <MessagesList
        language={language}
        size={size}
        arrangement={arrangement}
        sender={sender}
        count={count}
        at={opening.at}
        taken={opening.taken}
      >
        <DemoOnly title="Stand in for the language, the list and where the composer sits. These choices sit above the title so the list ends where the product’s ends: the last row, then the composer when it is in the scroll, then the room the pinned composer and the tab bar take (sc-196444). The event’s ‹ Overview, Assistant and the bell stay pinned above the list as today, and are left out here; the Messages demo draws them. Automatic messages, To’s All guests · 142 and the Messages tab’s badge are drawn as the product draws them, the badge counting the rows above. Messages tab count, when set, sets the rows too, over List and Unmatched sender, and with nothing waiting Needs you is left out, as the product leaves it. Opens at The end of the list scrolls to the last row and the composer, as `?at=end` opens the board. Each guest’s row opens their conversation, whose Messages comes back here; Automatic messages opens its demo, and the unmatched sender’s row and Write to your guests open the Messages demo. Nothing is sent.">
          <Choices
            heading="Language"
            options={LIST_LANGUAGES}
            chosen={language}
            onChoose={setLanguage}
            id="language"
            prefix="demo.messagesTextSize"
          />
          <Choices
            heading="List"
            options={LIST_SIZES}
            chosen={size}
            onChoose={setSize}
            id="size"
            prefix="demo.messagesTextSize"
          />
          <Choices
            heading="Unmatched sender"
            options={LIST_SENDERS}
            chosen={sender}
            onChoose={setSender}
            id="sender"
            prefix="demo.messagesTextSize"
          />
          <Choices
            heading="Messages tab count"
            options={LIST_COUNTS}
            chosen={count}
            onChoose={setCount}
            id="count"
            prefix="demo.messagesTextSize"
          />
          <Choices
            heading="Composer"
            options={LIST_ARRANGEMENTS}
            chosen={arrangement}
            onChoose={setArrangement}
            id="arrangement"
            prefix="demo.messagesTextSize"
          />
          <Choices
            heading="Opens at"
            options={LIST_ATS}
            chosen={opening.at}
            onChoose={(at) => setOpening(({ taken }) => ({ at, taken: taken + 1 }))}
            id="at"
            prefix="demo.messagesTextSize"
          />
        </DemoOnly>
      </MessagesList>
    </I18nextProvider>
  );
}

function MessagesList({
  language,
  size,
  arrangement,
  sender,
  count,
  at,
  taken,
  children,
}: {
  language: ListLanguage;
  size: ListSize;
  arrangement: ListArrangement;
  sender: ListSender;
  count: ListCount;
  at: ListAt;
  taken: number;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const { kind } = useLayout();
  const titleSize = kind === 'phone' ? PAGE_TITLE : 26;
  const [area, setArea] = useState<EventTab>('messages');
  const [composerHeight, setComposerHeight] = useState(116);
  const scrolls = composerScrolls(arrangement, fontScale, kind);
  const titleCap = useTitleCap(`${kind}|${area}`, titleSize);
  const shown = shownList(count, language, size, sender);
  const clearance = phoneTabBarClearance(insets.bottom) + tokens.spaceXl;
  const scroll = useRef<ScrollViewInstance>(null);
  const toEnd = useRef(at === 'end');

  useEffect(() => {
    if (taken === 0) return;
    toEnd.current = at === 'end';
    if (at === 'end') scroll.current?.scrollToEnd({ animated: true });
    else scroll.current?.scrollTo({ y: 0, animated: true });
  }, [at, taken]);

  const composer = (
    <MiniComposer
      to={chipWords(ALL_GUESTS, { [whoKey(ALL_GUESTS)]: ALL_GUESTS_COUNT }, [], t, language)}
      reason={null}
      onOpen={() =>
        router.push(`/demo/events/${SAMPLE_EVENT_ID}?area=messages&state=write` as Href)
      }
    />
  );

  const itemOf = (row: ListedRow, index: number) => {
    if (row.kind === 'guest') {
      const { guest, name, line, at } = row.guest;

      return {
        key: String(guest),
        inset: 52,
        row: (
          <ConversationListRow
            title={name}
            stacked={scrolls}
            weight="semibold"
            line={line}
            time={at}
            lead={<Avatar name={name} side={40} tone={0} />}
            gutter={10}
            onPress={() => router.push(conversationHref(language, guest) as Href)}
            accessibilityRole="link"
            testID={`demo.messagesTextSize.row.${guest}`}
          />
        ),
      };
    }

    const { address, said, at } = row.sender;

    return {
      key: `sender.${address}`,
      inset: 52,
      row: (
        <ConversationListRow
          title={address}
          titleMayBeAddress
          stacked={scrolls}
          weight="semibold"
          tag={{ kind: 'notyet', word: t('eventMessages.notMatched'), wraps: true }}
          line={`${t('eventMessages.email')} · ${said}`}
          time={at}
          lead={<Avatar initials="?" side={40} tone={0} />}
          gutter={10}
          onPress={() =>
            router.push(`/demo/events/${SAMPLE_EVENT_ID}?area=messages&state=notMatched` as Href)
          }
          accessibilityRole="link"
          testID={`demo.messagesTextSize.row.sender${index === 0 ? '' : `.${index}`}`}
        />
      ),
    };
  };
  const items = newestFirst(shown).map((row) =>
    itemOf(row, row.kind === 'sender' ? shown.senders.indexOf(row.sender) : 0),
  );
  const rows = <RowList gutter={10} items={items} />;
  const autoLine = entryLine(t, AUTOMATIC_CARD);
  const automatic = (
    <RowList
      gutter={10}
      items={[
        {
          key: 'automatic',
          inset: 52,
          row: (
            <Row
              title={t('eventMessages.automatic.heading')}
              line={autoLine}
              lead={<AutomaticTile eventId={SAMPLE_EVENT_ID} />}
              gutter={10}
              onPress={() => router.push('/demo/automatic-messages' as Href)}
              accessibilityRole="link"
              accessibilityLabel={`${t('eventMessages.automatic.heading')}, ${autoLine}`}
              testID="demo.messagesTextSize.row.automatic"
            />
          ),
        },
      ]}
    />
  );
  const badge = conversationBadge(listCounts(shown), t);

  const body =
    area === 'messages' ? (
      <>
        <Title
          size={titleSize}
          accessibilityRole="header"
          style={pageTitle}
          onDrawn={titleCap.onDrawn}
        >
          {t('eventNav.messages')}
        </Title>
        {automatic}
        {items.length > 0 && (
          <>
            <View
              style={styles.sectionHead}
              accessible
              accessibilityRole="header"
              accessibilityLabel={`${t('eventMessages.needsYou')} · ${items.length}`}
            >
              <Text size={15} weight="bold" accessible={false}>
                {t('eventMessages.needsYou')}
              </Text>
              <Text size={15} weight="semibold" accessible={false} style={styles.secondary}>
                {` · ${items.length}`}
              </Text>
            </View>
            {rows}
          </>
        )}
        {scrolls && (
          <View style={styles.inScroll} testID="demo.messagesTextSize.composer.inScroll">
            {composer}
          </View>
        )}
      </>
    ) : (
      <>
        <Title
          size={titleSize}
          accessibilityRole="header"
          style={pageTitle}
          onDrawn={titleCap.onDrawn}
        >
          {t(`eventNav.${area}`)}
        </Title>
        <DemoOnly title="Stand in for the event’s other areas: this demo draws Messages only. Tap Messages to come back.">
          <Text size={tokens.typeSmall.size}>{t(`eventNav.${area}`)}</Text>
        </DemoOnly>
      </>
    );

  const pinned = area === 'messages' && !scrolls;

  return (
    <View
      style={[styles.screen, { paddingLeft: insets.left, paddingRight: insets.right }]}
      testID={scrolls ? 'demo.messagesTextSize.whole' : 'demo.messagesTextSize.pinned'}
    >
      <TitleCap.Provider value={titleCap.cap}>
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[
            styles.list,
            {
              paddingTop: insets.top + 14,
              paddingBottom: clearance + (pinned ? composerHeight + tokens.spaceXl : 0),
            },
          ]}
          ref={scroll}
          onContentSizeChange={() => {
            if (toEnd.current) scroll.current?.scrollToEnd({ animated: false });
          }}
          onScrollBeginDrag={() => {
            toEnd.current = false;
          }}
          testID="demo.messagesTextSize.scroll"
        >
          <View style={styles.controls}>
            {children}
            <Text size={tokens.typeSmall.size} testID="demo.messagesTextSize.arrangement">
              {`Text size ${fontScale.toFixed(2)} · ${
                scrolls ? 'composer in the scroll' : 'composer pinned'
              }`}
            </Text>
          </View>
          {body}
        </ScrollView>
        {pinned && (
          <View
            style={[styles.pinned, { bottom: clearance }]}
            onLayout={(event) => setComposerHeight(event.nativeEvent.layout.height)}
            testID="demo.messagesTextSize.composer.pinned"
          >
            {composer}
          </View>
        )}
      </TitleCap.Provider>
      <TabBarFade />
      <TabBar
        tabs={EVENT_BAR}
        bottom={tabBarFoot(insets.bottom)}
        at={area}
        say={(tab) => t(`eventNav.${tab}`)}
        onTab={setArea}
        stepsBelowDefault
        badge={badge && { tab: 'messages', count: badge.count, name: badge.name }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.colorPage },
  fill: { flex: 1 },
  list: { gap: tokens.spaceLg, paddingHorizontal: tokens.spaceXxl },
  sectionHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline' },
  secondary: { color: tokens.colorInkSecondary },
  inScroll: { marginHorizontal: 14 - tokens.spaceXxl, paddingTop: tokens.spaceSm },
  pinned: { position: 'absolute', left: 14, right: 14 },
  controls: { gap: tokens.spaceSm, paddingBottom: tokens.spaceXl },
});
