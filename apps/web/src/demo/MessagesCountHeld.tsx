import { TextAction } from '../components/SettingsParts.tsx';
import { type CountHold, PLANNED } from './messagesCount.ts';
import { DemoOnly } from './SingleSignOnParts.tsx';

/** The demo's own switch for the count it keeps back, so both orders of answers can be tried (sc-203614). */
export function CountHeld({ hold, asking }: { hold: CountHold; asking: string | null }) {
  return (
    <DemoOnly>
      <p role="status">
        {hold.held
          ? 'The count for Hasn’t replied is held back.'
          : asking === PLANNED
            ? 'The count for Hasn’t replied is let through.'
            : 'The count for Hasn’t replied came back after To had changed, so it changes nothing.'}
      </p>
      {hold.held && <TextAction label="Let it through" onClick={hold.letGo} />}
    </DemoOnly>
  );
}
