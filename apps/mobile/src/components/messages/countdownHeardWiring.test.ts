import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const countdown = readFileSync(join('src', 'components', 'messages', 'Unsent.tsx'), 'utf8');
const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');

describe('the countdown heard again at 5, in the app (sc-166073)', () => {
  it('keeps one hearing for the countdown, from the second it first shows', () => {
    expect(countdown).toMatch(/const \[hearing\] = useState\(\(\) => countdownHeard\(seconds\)\);/);
  });

  it('asks it at every second it shows, the one a refused Cancel lets go to included, and at every Cancel, and reads out "Sending in 5…" without moving focus', () => {
    expect(countdown).toMatch(
      /useEffect\(\(\) => \{\s*if \(hearing\(shown, cancelOut\)\)\s*readOut\(t\('eventMessages\.sendingIn', \{ count: HEARD_AGAIN_AT \}\)\);\s*\}, \[hearing, shown, cancelOut, t\]\);/,
    );
  });

  it('keeps a Cancel out once it stopped the message, so a row still counting says nothing more, and lets it go only on a refusal', () => {
    expect(messages).toMatch(/let stop = true;\s*cancelAnswered\(/);
    expect(messages).toMatch(
      /const after = afterRefusal\(was, counting, error\);\s*stop = after\.stopped;/,
    );
    expect(messages).toMatch(/\.finally\(\(\) => \{\s*if \(!stop\) setCancelOut\(null\);/);
  });

  it('lets a Cancel go as Send now starts waiting, so a later countdown on the row is heard at 5 whether or not the answer came', () => {
    expect(messages).toMatch(
      /goingNow\(WAITING\);\s*setCancelOut\(\(was\) => \(was === id \? null : was\)\);\s*answeredWithin\(/,
    );
  });
});
