import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const preview = read('WriteItOnce.tsx');
const failed = preview.slice(
  preview.indexOf("else if (load.kind === 'failed')"),
  preview.indexOf('const page = ('),
);

describe('one Try again on a preview failed offline (sc-124562)', () => {
  it('gives the alert its Try again only with no band up, on New message and on an edit', () => {
    expect(page.match(/onRetry=\{offline == null \? retryPreview : null\}/g)).toHaveLength(2);
    expect(page).not.toMatch(/onRetry=\{\(\) => setPreviewing/);
  });

  it('draws the alert with no button when it has no Try again', () => {
    expect(failed).toContain('onRetry == null');
    expect(failed).toContain("title={t('eventMessages.previewFailed', { name: person.name })}");
    expect(failed).toContain("body={t('eventMessages.previewFailedLine')}");
    expect(failed).toContain('announce');
  });

  it('fills the preview in again when the band goes, by its Try again or by itself', () => {
    expect(page).toContain('const bandUp = offline != null;');
    expect(page).toMatch(
      /if \(bandWasUp\.current && !bandUp\)\s+setPreviewing\(\(was\) => \(was == null \? was : previewBandGone\(was\)\)\);/,
    );
  });
});
