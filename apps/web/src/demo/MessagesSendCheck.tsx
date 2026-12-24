import { TextAction } from '../components/SettingsParts.tsx';
import { type Ticks, channelWord, channelsOf } from './messages.ts';
import type { SendCheck } from './messagesSendCheck.ts';
import { DemoOnly } from './SingleSignOnParts.tsx';

function ticksWords(ticks: Ticks): string {
  const on = channelsOf(ticks).map(channelWord);

  return on.length === 0 ? 'no channel' : on.join(' and ');
}

/** The demo's own switch for the checks it keeps back, so every order of answers can be tried. */
export function SendChecksHeld({ check }: { check: SendCheck }) {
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
