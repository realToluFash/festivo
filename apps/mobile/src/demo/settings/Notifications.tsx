import { formattingLocale } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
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
import { NotAskedBody } from './NotAsked.tsx';
import { bellOffers, NOT_ASKED_KEYS, NOT_ASKED_WORDS, type PushHere } from './NotAskedModel.ts';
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
    for (const one of Object.keys(NOT_ASKED_WORDS) as CardLanguage[]) {
      words.addResource(one, 'translation', NOT_ASKED_KEYS.line, NOT_ASKED_WORDS[one].line);
      words.addResource(one, 'translation', NOT_ASKED_KEYS.step, NOT_ASKED_WORDS[one].step);
    }

    return words;
  }, [i18n, lang]);
  const locale = formattingLocale('en', getLocales()[0]?.languageTag);
  const blocked = useSampleBlocked(state === 'pushBlocked');
  const [client] = useState(() => sampleClient(state));
  const [start] = useState(() => firstPage(state));
  const [here, setHere] = useState<PushHere | null>(null);
  const onHere = useCallback((now: PushHere) => setHere(now), []);

  return (
    <SummaryPage title={t('notificationSettings.title')}>
      <I18nextProvider i18n={proposed}>
        {state === 'pushNotAsked' ? (
          <NotAskedBody client={client} start={start} locale={locale} onHere={onHere} />
        ) : (
          <NotificationsBody client={client} start={start} blocked={blocked} locale={locale} />
        )}
      </I18nextProvider>
      <DemoOnly title={state === 'pushNotAsked' ? notAskedNote(here) : EVENT_DAY_NOTE}>
        {null}
      </DemoOnly>
    </SummaryPage>
  );
}

const EVENT_DAY_NOTE = `Event day’s description is sc-66580’s, in ${CW.settled}, naming the run-of-show notification; ?lang=fr shows it in French, whole on an iPhone SE. With Event day’s push off, no card comes, the pressing device’s own included.`;

/** sc-113227: what the demo cannot show, the device's own alert and the bell, said in words. */
function notAskedNote(here: PushHere | null): string {
  const bell =
    here != null && bellOffers(here)
      ? 'The bell would still offer Turn on push?.'
      : 'The bell no longer offers Turn on push?: pressing Turn on push answered it.';
  const after =
    here == null || here.device === 'notAsked'
      ? 'Turn on push shows a stand-in for the system’s alert: Allow takes the line and step away, Don’t Allow leaves the push-off line and Open device settings.'
      : here.device === 'allowed'
        ? 'Allowed: the device registers for push as from the bell, and the card has no line and no step.'
        : 'Not allowed: the card is the blocked one, unchanged.';

  return `Push not yet asked on this device (sc-113227); words proposed for [en], ?lang=fr is the longest. ${after} ${bell} The Push switches stay editable throughout.`;
}

/** The demo's stand-in for followPushBlocked, which would register for push: the sample's answer, asked again on return. */
function useSampleBlocked(sample: boolean): boolean {
  const [blocked, setBlocked] = useState(sample);

  useEffect(() => {
    const back = AppState.addEventListener('change', (now) => {
      if (now === 'active') setBlocked(sample);
    });

    return () => back.remove();
  }, [sample]);

  return blocked;
}
