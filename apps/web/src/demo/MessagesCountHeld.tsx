import { TextAction } from '../components/SettingsParts.tsx';
import { InviteGuestListFailure } from '../routes/app/events/InviteGuestListFailure.tsx';
import { type CountHold, type CountPlan, PLANNED } from './messagesCount.ts';
import { quickWord } from './messagesTo.ts';
import { DemoOnly } from './SingleSignOnParts.tsx';
import { useFooterWords } from './useFooterWords.ts';

/** The demo's own switch for the count it keeps back, so both orders of answers can be tried (sc-203614). */
export function CountHeld({
  plan,
  hold,
  asking,
}: {
  plan: CountPlan | null;
  hold: CountHold;
  asking: string | null;
}) {
  if (plan?.kind !== 'held') return null;

  const of = plan.of ?? PLANNED;
  const count = `The count for ${quickWord(of)}`;

  return (
    <DemoOnly>
      <p role="status">
        {hold.held
          ? `${count} is held back.`
          : asking === of
            ? `${count} is let through.`
            : `${count} ${plan.fails === true ? 'failed' : 'came back'} after To had changed, so it changes nothing.`}
      </p>
      {hold.held && <TextAction label="Let it through" onClick={hold.letGo} />}
    </DemoOnly>
  );
}

/** Beside Preview when To's guests could not be counted, or were but not who they are (`names`), in the page's language (sc-203792). */
export function CountLost({ names = false, onRetry }: { names?: boolean; onRetry: () => void }) {
  const words = useFooterWords();

  return (
    <div lang={words.lang}>
      <InviteGuestListFailure
        message={names ? words.guestListFailed : words.countFailed}
        retryLabel={words.tryAgain}
        checking={false}
        onRetry={onRetry}
      />
    </div>
  );
}
