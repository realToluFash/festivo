import { formattingLocale } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { I18nextProvider, useTranslation } from 'react-i18next';

import { NotificationsBody } from '../../components/NotificationsPage.tsx';
import { DemoOnly } from '../../steps/Lines.tsx';
import { CARD_WORDS, CW, type CardLanguage, cardLanguage } from '../night/lockCard.ts';
import {
  firstPage,
  type NotificationsState,
  notificationsStateOf,
  sampleClient,
} from './NotificationsModel.ts';
import {
  type AlertAnswer,
  alertAnswered,
  bellOffers,
  type PushHere,
  pushHereAt,
  SYSTEM_ALERT,
  turnOnPressed,
} from './NotAskedModel.ts';
import { SummaryPage } from './SummaryPage.tsx';

/** Settings › Notification settings in B, summary first, on sample settings that never leave the device. */
export function NotificationsSection() {
  const { state, lang } = useLocalSearchParams<{ state?: string; lang?: string }>();
  const shown = notificationsStateOf(state);

  return (
    <NotificationsScreen key={`${shown ?? 'atRest'}|${lang ?? ''}`} state={shown} lang={lang} />
  );
}

function NotificationsScreen({
  state,
  lang,
}: {
  state: NotificationsState | null;
  lang: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const proposed = useMemo(() => {
    const words = i18n.cloneInstance({
      forkResourceStore: true,
      initAsync: false,
      ...(lang == null ? {} : { lng: cardLanguage(lang) }),
    });

    for (const one of Object.keys(CARD_WORDS) as CardLanguage[])
      words.addResource(
        one,
        'translation',
        'notificationSettings.note.event_day',
        CARD_WORDS[one].eventDayNote,
      );

    return words;
  }, [i18n, lang]);
  const locale = formattingLocale('en', getLocales()[0]?.languageTag);
  const [here, setHere] = useState(() =>
    pushHereAt(
      state === 'pushNotAsked' ? 'notAsked' : state === 'pushBlocked' ? 'blocked' : 'allowed',
    ),
  );
  const [client] = useState(() => sampleClient(state));
  const [start] = useState(() => firstPage(state));
  const [loaded, setLoaded] = useState(start.grid.status === 'loaded');

  return (
    <SummaryPage title={t('notificationSettings.title')} showsRefreshing={loaded}>
      <I18nextProvider i18n={proposed}>
        <NotificationsBody
          client={client}
          start={start}
          device={here.device}
          onTurnOn={() => {
            setHere(turnOnPressed);
            askLikeTheSystem((answer) => setHere(alertAnswered(answer)));
          }}
          locale={locale}
          onLoaded={setLoaded}
        />
      </I18nextProvider>
      <DemoOnly title={state === 'pushNotAsked' ? notAskedNote(here) : EVENT_DAY_NOTE}>
        {null}
      </DemoOnly>
    </SummaryPage>
  );
}

const EVENT_DAY_NOTE = `Event day’s description is sc-66580’s, in ${CW.settled}, naming the run-of-show notification; ?lang=fr shows it in French, whole on an iPhone SE. With Event day’s push off, no card comes, the pressing device’s own included.`;

/** sc-113227: what the demo cannot show, the device's own alert and the bell, said in words. */
function notAskedNote(here: PushHere): string {
  const bell = bellOffers(here)
    ? 'Until Turn on push is pressed, the bell still offers Turn on push?; once it is pressed, the bell offers it no more, whatever the alert’s outcome.'
    : 'The bell no longer offers Turn on push?: pressing Turn on push answered it, whatever the alert’s outcome.';
  const after =
    here.device === 'notAsked'
      ? 'Turn on push shows a stand-in for the system’s alert: Allow takes the line and step away, Don’t Allow leaves the push-off line and Open device settings.'
      : here.device === 'allowed'
        ? 'Allowed: the device registers for push as from the bell, and the card has no line and no step.'
        : 'Not allowed: the card is the blocked one, unchanged.';

  return `Push not yet asked on this device (sc-113227); ?lang=fr is the longest. ${after} ${bell} The Push switches stay editable throughout.`;
}

/** The system's notifications alert, drawn by the system itself; the demo asks nothing of the device. */
function askLikeTheSystem(onAnswer: (answer: AlertAnswer) => void): void {
  const words = Platform.OS === 'android' ? SYSTEM_ALERT.android : SYSTEM_ALERT.ios;

  Alert.alert(words.title, words.message || undefined, [
    { text: words.deny, style: 'cancel', onPress: () => onAnswer('deny') },
    { text: words.allow, onPress: () => onAnswer('allow') },
  ]);
}
