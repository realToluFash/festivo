import { useTranslation } from 'react-i18next';

import { TextAction } from '../components/SettingsParts.tsx';
import { InviteGuestListFailure } from '../routes/app/events/InviteGuestListFailure.tsx';
import { type Ticks, channelWord, channelsOf } from './messages.ts';
import { type FollowCheck, checkFailedLine } from './messagesFollowCheck.ts';
import { DemoOnly } from './SingleSignOnParts.tsx';
import { useFooterWords } from './useFooterWords.ts';

/** Where a follow-up's check stands, in the page's language: its status stays mounted so each check is announced. */
export function FollowCheckStatus({
  id,
  check,
  onRetry,
}: {
  id: string;
  check: FollowCheck;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const { lang, tryAgain } = useFooterWords();

  return (
    <div
      id={id}
      className={check.at === 'known' ? 'mg-recheck is-empty' : 'mg-recheck'}
      lang={lang}
    >
      <div role="status">
        {check.at === 'checking' && (
          <p key={check.id} className="mg-recheck-line">
            <span className="pending-spinner desk-turning" aria-hidden="true" />
            {t('status.checking', { lng: lang })}
          </p>
        )}
      </div>
      {check.at === 'failed' && (
        <InviteGuestListFailure
          message={checkFailedLine(lang) ?? ''}
          retryLabel={tryAgain}
          checking={false}
          onRetry={onRetry}
        />
      )}
    </div>
  );
}

function ticksWords(ticks: Ticks): string {
  const on = channelsOf(ticks).map(channelWord);

  return on.length === 0 ? 'no channel' : on.join(' and ');
}

/** The demo's own switch for the checks it keeps back, so every order of answers can be tried. */
export function FollowChecksHeld({ check }: { check: FollowCheck }) {
  if (check.kept.length === 0) return null;

  return (
    <DemoOnly>
      {check.kept.map((one) => {
        const name = `Check ${one.id}, ${ticksWords(one.ticks)}`;

        return one.came == null ? (
          <div key={one.id}>
            <p>{`${name}: the answer is held back.`}</p>
            <TextAction
              label={`Let check ${one.id} through`}
              onClick={() => check.letThrough(one.id)}
            />
          </div>
        ) : (
          <p key={one.id}>
            {one.came === 'counted'
              ? `${name}: the answer came back.`
              : `${name}: the answer came back too late, so it changes nothing.`}
          </p>
        );
      })}
    </DemoOnly>
  );
}
