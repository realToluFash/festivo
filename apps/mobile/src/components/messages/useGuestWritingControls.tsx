import type { PageWritingStop } from '@soirely/api-client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { dateLocale } from '../../i18n/index.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { readOut } from '../ReadOut.tsx';
import { SETTLED_MS } from '../Screen.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { type Anchor, anchorUnder, useAnchorFollowsTurn } from '../SummaryOverlays.tsx';
import type { TextHandle } from '../Text.tsx';
import { MoreActions, StopActions, StopAsk, StoppedInset } from './StopWritingParts.tsx';

export function useGuestWritingControls({
  eventId,
  conversationKey,
  name,
  timeZone,
  manage,
  stop,
  onSaved,
}: {
  eventId: string;
  conversationKey: string;
  name: string;
  timeZone: string;
  manage: boolean;
  stop: PageWritingStop | null;
  onSaved: (stop: PageWritingStop | null) => void;
}) {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const phone = kind === 'phone';
  const [menu, setMenu] = useState(false);
  const [at, setAt] = useState<Anchor | null>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const button = useRef<ViewInstance>(null);
  const insetRef = useRef<TextHandle>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const focusInset = useRef(false);
  const askOpener = useMemo(
    () => ({
      get current() {
        return focusInset.current ? insetRef.current : button.current;
      },
    }),
    [],
  );
  const words = {
    moreActions: t('guestPageWriting.more'),
    letThemWriteAgain: t('guestPageWriting.letAgain'),
    line: t('guestPageWriting.stopBody'),
    stop: t('guestPageWriting.stop'),
    notSaved: t('guestPageWriting.notSaved'),
    cancel: t('guestPageWriting.cancel'),
  };

  useAnchorFollowsTurn(button, menu && !phone, setAt);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function save(stopped: boolean) {
    if (busy || !manage) return;
    setBusy(true);
    setFailed(false);
    try {
      const saved = await api.setConversationPageWriting(eventId, conversationKey, stopped);
      focusInset.current = stopped;
      onSaved(saved.stop);
      setAsk(false);
      if (!stopped) {
        timer.current = setTimeout(() => {
          moveScreenReaderFocus(button.current);
          readOut(t('guestPageWriting.resumed', { guest: name }));
        }, SETTLED_MS);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  function closeMenu() {
    setMenu(false);
    setAt(null);
  }

  function choose() {
    closeMenu();
    if (stop != null) {
      void save(false);
      return;
    }
    setFailed(false);
    focusInset.current = false;
    timer.current = setTimeout(() => setAsk(true), 800);
  }

  const more = manage && (
    <MoreActions
      open={menu}
      buttonRef={button}
      label={words.moreActions}
      onPress={() => {
        if (busy) return;
        setMenu(true);
        if (!phone) anchorUnder(button, setAt);
      }}
    />
  );
  const inset = stop != null && (
    <StoppedInset
      line={t(stop.byYou ? 'guestPageWriting.stoppedByYou' : 'guestPageWriting.stoppedByMember', {
        member: stop.by,
        date: new Intl.DateTimeFormat(dateLocale(), {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          timeZone,
        }).format(new Date(stop.at)),
      })}
      words={words}
      manage={manage}
      saving={busy && !ask}
      failed={failed && !ask}
      lineRef={insetRef}
      onLetAgain={() => void save(false)}
    />
  );
  const overlays = manage && (
    <>
      <StopActions
        open={menu && (phone || at != null)}
        phone={phone}
        cancel={words.cancel}
        at={at}
        item={
          stop == null ? t('guestPageWriting.stopAction', { guest: name }) : words.letThemWriteAgain
        }
        opener={button}
        onChoose={choose}
        onClose={closeMenu}
      />
      <StopAsk
        open={ask}
        title={t('guestPageWriting.stopTitle', { guest: name })}
        words={words}
        layout={phone ? 'phone' : kind === 'tabletPortrait' ? 'portrait' : 'landscape'}
        saving={busy && ask}
        failed={failed && ask}
        opener={askOpener}
        onConfirm={() => void save(true)}
        onKeep={() => setAsk(false)}
      />
    </>
  );

  return { more, inset, overlays };
}
