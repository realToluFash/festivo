import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = (...path: string[]) => readFileSync(join('src', 'components', ...path), 'utf8');

describe('Sending words heard once with TalkBack (sc-162335)', () => {
  it('Delete hands the header its press, and the keys’ Done is not one', () => {
    const remove = source('DeleteEvent.tsx');

    expect(remove).toMatch(/busyLabel: t\('eventDelete\.deleting'\),\s*pressed,/u);
    expect(remove).toContain('onPress: () => void submit(true),');
    expect(remove).toContain('onSubmitEditing={() => void submit(false)}');
    expect(remove).toContain('setPressed(byPress);');
  });

  it('Mark paid’s buttons send as a press, and their sending words know it', () => {
    const mark = source('budget', 'MarkPaid.tsx');
    const due = source('budget', 'DueNow.tsx');

    expect(mark).toContain('const press = () => send(true);');
    expect(mark).toContain('const submit = () => send(false);');
    for (const screen of [mark, due]) {
      expect(screen.match(/onPress=\{hook\.press\}/gu)).toHaveLength(1);
      expect(screen.match(/pressedInPlace: hook\.pressed,/gu)).toHaveLength(2);
    }
  });

  it('Resume’s sending words come from a press on Resume', () => {
    const pause = source('PauseEvent.tsx');
    const resume = pause.slice(pause.indexOf('export function useResume'));

    expect(resume.slice(0, resume.indexOf('const resume'))).toMatch(
      /useSendingWords\(state === 'pending' \? t\('eventPause\.resuming'\) : undefined, \{\s*pressedInPlace: true,\s*\}\);/u,
    );
  });
});
