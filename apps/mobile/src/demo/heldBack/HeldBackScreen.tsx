import { type Href, router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';

import { dateLocale } from '../../i18n/index.ts';
import { goBack } from '../DemoScreen.tsx';
import { InsideEvent } from '../doorCode/Inside.tsx';
import { heldBehind, heldBoardOf, type HeldBoard, LEVEL_OF } from './heldBackModel.ts';

/** /demo/held-back: an event held from outside, opened over another screen by a link or a push, with ‹ above its Overview (sc-113614); ?over=night|link|untitled|landing, ?level=view|checks|service, ?long=1 for a 40-character name behind, ?lang=es, ?pushed=1 when that screen is under it. */
export function HeldBackRoute() {
  const params = useLocalSearchParams<{
    over?: string;
    level?: string;
    lang?: string;
    long?: string;
    pushed?: string;
  }>();
  const board = heldBoardOf(params);
  const { i18n } = useTranslation();
  const words = useMemo(
    () => i18n.cloneInstance({ lng: board.spanish ? 'es' : 'en', initAsync: false }),
    [i18n, board.spanish],
  );

  return (
    <I18nextProvider i18n={words}>
      <HeldBack key={`${board.over}-${board.level}-${board.long}`} board={board} />
    </I18nextProvider>
  );
}

function HeldBack({ board }: { board: HeldBoard }) {
  const { t } = useTranslation();
  const [at, setAt] = useState<'overview' | 'people'>('overview');
  const behind = heldBehind(board);
  const leave = (href: string) => {
    if (board.pushed && router.canGoBack()) router.back();
    else router.dismissTo(href as Href);
  };

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: behind != null }} />
      <InsideEvent
        at={at}
        role={LEVEL_OF[board.level]}
        who="João Pereira"
        locale={dateLocale()}
        shown={{
          id: 'evt-adaeze-tunde',
          name: 'Ìyá Bọ́lá’s naming day',
          day: '2026-11-29',
          starts: '12:00',
          ends: { date: '2026-11-29', time: '18:00' },
          venue: 'Eko Hotel, Victoria Island',
          job: board.level === 'service' ? 'Waiter' : null,
        }}
        behind={
          behind == null
            ? undefined
            : { name: behind.name, plain: t('frame.back'), onPress: () => leave(behind.href) }
        }
        onAt={setAt}
        onSignOut={goBack}
        onAccount={() => router.push('/demo/settings/account?as=noOrg')}
      />
    </>
  );
}
