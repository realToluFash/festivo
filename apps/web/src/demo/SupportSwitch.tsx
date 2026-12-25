import { type LocaleCode, narrowLocale } from '@soirely/domain';
import i18next from 'i18next';
import { useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { SLOW_CARD, SWITCH_WORDS as W } from './supportSwitch.ts';
import type { Switching } from './useSwitching.ts';

/** Billing before its organisation is confirmed: loading, or not loaded with Try again. It names no organisation. */
export function UnconfirmedBilling({ visit, answer }: Switching) {
  const [params] = useSearchParams();
  const lang = narrowLocale(params.get('lang'));
  const t = i18next.getFixedT(lang);

  return (
    <main className="sb-page" id="content" aria-busy={visit.identity === 'loading'}>
      <h1 className="ct-staff-title" tabIndex={-1}>
        {t('support.billing.title')}
      </h1>
      {visit.identity === 'failed' ? (
        <div className="sb-failed" role="alert">
          <p className="sb-failed-line">
            <Glyph name="alert" size={18} weight={2.2} />
            {t('support.billing.failedLine')}
          </p>
          <button type="button" className="button" onClick={() => answer({ identity: 'loading' })}>
            {t('planAndBilling.tryAgain')}
          </button>
        </div>
      ) : (
        <>
          <p className="sb-none" role="status">
            {loadingWords(lang)}
          </p>
          <div className="bl-demo-only">
            <p>{W.standIn}</p>
            <StandIn name={W.named} onAnswer={() => answer({ identity: 'confirmed' })} />
            <StandIn
              name={W.namedFirst}
              onAnswer={() => answer({ identity: 'confirmed', slow: SLOW_CARD })}
            />
            <StandIn name={W.gone} onAnswer={() => answer({ identity: 'gone' })} />
            <StandIn name={W.failed} onAnswer={() => answer({ identity: 'failed' })} />
          </div>
        </>
      )}
      <LeftAnswer visit={visit} answer={answer} />
    </main>
  );
}

export function SlowCardAnswer({ answer }: Pick<Switching, 'answer'>) {
  return (
    <div className="bl-demo-only">
      <p>{W.standIn}</p>
      <StandIn name={W.card} onAnswer={() => answer({ slow: null })} />
    </div>
  );
}

export function LeftAnswer({ visit, answer }: Switching) {
  if (visit.left == null) return null;

  return (
    <div className="bl-demo-only">
      {visit.left === 'arrived' ? (
        <p role="status">{W.leftArrived}</p>
      ) : (
        <StandIn name={W.left} onAnswer={() => answer({ left: 'arrived' })} />
      )}
    </div>
  );
}

function StandIn({ name, onAnswer }: { name: string; onAnswer: () => void }) {
  return (
    <button type="button" className="desk-text" onClick={onAnswer}>
      {name}
    </button>
  );
}

function loadingWords(lang: LocaleCode): string {
  return lang === 'fr' ? W.loading.fr : W.loading.en;
}
