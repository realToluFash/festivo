import { PHONE_EVENT_TABS } from '@soirely/domain';
import { router, type Href } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AREA_GLYPH } from '../../components/areaGlyph.ts';
import type { GlyphName } from '../../components/Glyph.tsx';
import { MiniComposer } from '../../components/messages/Composer.tsx';
import { Avatar } from '../../components/SettingsParts.tsx';
import { Row, RowList } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import {
  TabBar,
  TabBarFade,
  phoneTabBarClearance,
  tabBarFoot,
} from '../../components/TodayCover.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Choices } from '../focusedHeader/FocusedHeaderScreen.tsx';
import { SAMPLE_EVENT_ID } from '../messages/MessagesSample.ts';
import {
  LIST_ARRANGEMENTS,
  LIST_LANGUAGES,
  LIST_SIZES,
  composerScrolls,
  conversationHref,
  listedGuests,
  rowShape,
  type ListArrangement,
  type ListLanguage,
  type ListSize,
} from './messagesTextSizeRules.ts';

export interface MessagesTextSizeStart {
  language: ListLanguage;
  size: ListSize;
  arrangement: ListArrangement;
}

type EventTab = (typeof PHONE_EVENT_TABS)[number] | 'more';

const EVENT_BAR: readonly (readonly [EventTab, GlyphName])[] = [
  ...PHONE_EVENT_TABS.map((area) => [area, AREA_GLYPH[area]] as const),
  ['more', 'dots'],
];

/** An event's Messages on a phone at its own text size: from 1.35 the To chip and Write to your guests join the end of the list's scroll, so each guest's row can be brought clear of them and of the tab bar; below it, and on a tablet, the composer stays pinned above the tab bar as today (sc-193351). */
export function MessagesTextSizeScreen({ start }: { start: MessagesTextSizeStart }) {
  const { i18n } = useTranslation();
  const [language, setLanguage] = useState(start.language);
  const [size, setSize] = useState(start.size);
  const [arrangement, setArrangement] = useState(start.arrangement);
  const words = useMemo(
    () => i18n.cloneInstance({ lng: language, initAsync: false }),
    [i18n, language],
  );

  return (
    <I18nextProvider i18n={words}>
      <MessagesList language={language} size={size} arrangement={arrangement}>
        <DemoOnly title="Stand in for the language, the list and where the composer sits. Each row opens its guest’s conversation, whose Messages comes back here; Write to your guests opens New message in the Messages demo. Nothing is sent.">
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
            heading="Composer"
            options={LIST_ARRANGEMENTS}
            chosen={arrangement}
            onChoose={setArrangement}
            id="arrangement"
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
  children,
}: {
  language: ListLanguage;
  size: ListSize;
  arrangement: ListArrangement;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const { kind } = useLayout();
  const [area, setArea] = useState<EventTab>('messages');
  const [composerHeight, setComposerHeight] = useState(116);
  const scrolls = composerScrolls(arrangement, fontScale, kind);
  const guests = listedGuests(language, size);
  const clearance = phoneTabBarClearance(insets.bottom) + tokens.spaceXl;

  const composer = (
    <MiniComposer
      to={t('eventMessages.allGuests')}
      reason={null}
      onOpen={() =>
        router.push(`/demo/events/${SAMPLE_EVENT_ID}?area=messages&state=write` as Href)
      }
    />
  );

  const shape = rowShape(scrolls);
  const rows = (
    <RowList
      gutter={10}
      items={guests.map(({ guest, name, line, at }) => ({
        key: String(guest),
        inset: 52,
        row: (
          <Row
            title={name}
            titleLines={shape.nameLines}
            weight="semibold"
            line={shape.timeBelow ? undefined : line}
            below={
              shape.timeBelow ? (
                <>
                  <Text
                    size={14}
                    weight="medium"
                    numberOfLines={shape.lineLines}
                    accessible={false}
                    style={styles.secondary}
                  >
                    {line}
                  </Text>
                  <Text
                    size={15}
                    weight="medium"
                    accessible={false}
                    style={[styles.secondary, styles.figures]}
                  >
                    {at}
                  </Text>
                </>
              ) : undefined
            }
            lead={<Avatar name={name} side={40} tone={guest} />}
            value={shape.timeBelow ? undefined : at}
            gutter={10}
            onPress={() => router.push(conversationHref(language, guest) as Href)}
            accessibilityRole="link"
            accessibilityLabel={`${name}. ${line}. ${at}`}
            testID={`demo.messagesTextSize.row.${guest}`}
          />
        ),
      }))}
    />
  );

  const body =
    area === 'messages' ? (
      <>
        <Text size={30} weight="bold" accessibilityRole="header">
          {t('eventNav.messages')}
        </Text>
        <View
          style={styles.sectionHead}
          accessible
          accessibilityRole="header"
          accessibilityLabel={`${t('eventMessages.needsYou')} · ${guests.length}`}
        >
          <Text size={15} weight="bold" accessible={false}>
            {t('eventMessages.needsYou')}
          </Text>
          <Text size={15} weight="semibold" accessible={false} style={styles.secondary}>
            {` · ${guests.length}`}
          </Text>
        </View>
        {rows}
        {scrolls && (
          <View style={styles.inScroll} testID="demo.messagesTextSize.composer.inScroll">
            {composer}
          </View>
        )}
      </>
    ) : (
      <>
        <Text size={30} weight="bold" accessibilityRole="header">
          {t(`eventNav.${area}`)}
        </Text>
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
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[
          styles.list,
          {
            paddingTop: insets.top + 14,
            paddingBottom: clearance + (pinned ? composerHeight + tokens.spaceXl : 0),
          },
        ]}
        testID="demo.messagesTextSize.scroll"
      >
        {body}
        <View style={styles.controls}>
          {children}
          <Text size={tokens.typeSmall.size} testID="demo.messagesTextSize.arrangement">
            {`Text size ${fontScale.toFixed(2)} · ${
              scrolls ? 'composer in the scroll' : 'composer pinned'
            }`}
          </Text>
        </View>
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
      <TabBarFade />
      <TabBar
        tabs={EVENT_BAR}
        bottom={tabBarFoot(insets.bottom)}
        at={area}
        say={(tab) => t(`eventNav.${tab}`)}
        onTab={setArea}
        stepsBelowDefault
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
  figures: { fontVariant: ['tabular-nums'] },
  inScroll: { marginHorizontal: 14 - tokens.spaceXxl, paddingTop: tokens.spaceSm },
  pinned: { position: 'absolute', left: 14, right: 14 },
  controls: { gap: tokens.spaceSm, paddingTop: tokens.space3xl },
});
