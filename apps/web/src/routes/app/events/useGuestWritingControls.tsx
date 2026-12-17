import type { PageWritingStop } from '@soirely/api-client';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Alert } from '../../../components/EventPageParts.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { Ask } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { useHandOver } from '../../../layers.ts';
import { offButton } from '../../../offButton.ts';
import './messagesPageWriting.css';

export function useGuestWritingControls({
  eventId,
  conversationKey,
  name,
  timeZone,
  manage,
  stop,
  onSaved,
  say,
}: {
  eventId: string;
  conversationKey: string;
  name: string;
  timeZone: string;
  manage: boolean;
  stop: PageWritingStop | null;
  onSaved: (stop: PageWritingStop | null) => void;
  say: (words: string) => void;
}) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState(false);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const item = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  const menuId = useId();
  const handOver = useHandOver();

  useEffect(() => {
    if (!menu) return;
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setMenu(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [menu]);

  async function save(stopped: boolean) {
    if (!manage || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const saved = await api.setConversationPageWriting(eventId, conversationKey, stopped);
      onSaved(saved.stop);
      setAsk(false);
      handOver(() => (stopped ? line.current : button.current));
      if (!stopped) say(t('guestPageWriting.resumed', { guest: name }));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const more = manage && (
    <div ref={box} className="mgt-more-at">
      <button
        ref={button}
        type="button"
        className="mgt-more"
        aria-label={t('guestPageWriting.more')}
        aria-haspopup="menu"
        aria-expanded={menu}
        aria-controls={menu ? menuId : undefined}
        {...offButton(busy, { dim: false })}
        onClick={() => {
          setMenu(!menu);
          if (!menu) handOver(() => item.current);
        }}
      >
        <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true" className="mgt-mark">
          <circle cx={4.5} cy={10} r={1.8} />
          <circle cx={10} cy={10} r={1.8} />
          <circle cx={15.5} cy={10} r={1.8} />
        </svg>
      </button>
      {menu && (
        <ul
          id={menuId}
          className="mg-pop mgt-menu mgs-menu"
          role="menu"
          aria-label={t('guestPageWriting.more')}
          onBlur={(event) => {
            if (!box.current?.contains(event.relatedTarget)) setMenu(false);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            event.preventDefault();
            button.current?.focus();
            setMenu(false);
          }}
        >
          <li role="none">
            <button
              ref={item}
              type="button"
              role="menuitem"
              className="mgt-menu-item"
              onClick={() => {
                button.current?.focus();
                setMenu(false);
                if (stop == null) {
                  setFailed(false);
                  setAsk(true);
                } else void save(false);
              }}
            >
              {stop == null
                ? t('guestPageWriting.stopAction', { guest: name })
                : t('guestPageWriting.letAgain')}
            </button>
          </li>
        </ul>
      )}
    </div>
  );

  const inset = stop != null && (
    <div className="mgs-inset">
      <Glyph name="slash" size={18} weight={2.2} className="mgs-inset-mark" />
      <div className="mgs-inset-words">
        <p className="mgs-inset-line" tabIndex={-1} ref={line}>
          {t(stop.byYou ? 'guestPageWriting.stoppedByYou' : 'guestPageWriting.stoppedByMember', {
            member: stop.by,
            date: new Intl.DateTimeFormat(dateLocale(), {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
              timeZone,
            }).format(new Date(stop.at)),
          })}
        </p>
        {manage && (
          <button
            type="button"
            className={busy ? 'desk-text is-busy' : 'desk-text'}
            aria-busy={busy || undefined}
            {...offButton(busy, { dim: false })}
            onClick={() => void save(false)}
          >
            {busy && <span className="pending-spinner desk-turning" aria-hidden="true" />}
            {t('guestPageWriting.letAgain')}
          </button>
        )}
        {manage && failed && <Alert>{t('guestPageWriting.notSaved')}</Alert>}
      </div>
    </div>
  );

  const dialog = manage && ask && (
    <Ask
      title={t('guestPageWriting.stopTitle', { guest: name })}
      line={t('guestPageWriting.stopBody')}
      keep={t('guestPageWriting.cancel')}
      go={t('guestPageWriting.stop')}
      red={false}
      busy={busy ? t('guestPageWriting.stop') : undefined}
      failed={failed ? t('guestPageWriting.notSaved') : undefined}
      onKeep={() => {
        setAsk(false);
        handOver(() => button.current);
      }}
      onGo={() => void save(true)}
    >
      <span className="mgs-ask" aria-hidden="true" />
    </Ask>
  );

  return { more, inset, dialog };
}
