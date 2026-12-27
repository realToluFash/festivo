import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { setLanguage } from '../../../i18n/index.ts';
import { cssRule, stylesheet } from '../../../test-styles.ts';
import { NoteBox } from './MessagesInvite.tsx';
import { WholeWords } from './WholeWords.tsx';

const SHEET = stylesheet(import.meta.dirname, 'messages.css');
const NARROW = SHEET.slice(SHEET.indexOf('@container mg-composer (width < 28rem)'));

describe('the composer’s footer wherever the composer is narrow (sc-159620)', () => {
  afterEach(async () => {
    await setLanguage('en');
  });

  it('measures the footer against the composer’s own width, not the window’s', () => {
    expect(cssRule('.mg-composer', SHEET)).toContain('container: mg-composer / inline-size;');
  });

  it('keeps Insert and Preview on the first row and steps the label down beside send', () => {
    expect(cssRule('.mg-tools:has(> .mg-goes-page)', NARROW)).toContain(
      'grid-template-columns: auto minmax(0, 1fr) auto;',
    );
    expect(cssRule('.mg-tools > .mg-goes-page', NARROW)).toMatch(
      /grid-column: 1 \/ 3;\s+text-align: start;/u,
    );
  });

  it('keeps a hyphenated word on one line and the words as they were', () => {
    const { container } = render(
      <p>
        <WholeWords text="Jamais envoyé par e-mail ni par SMS." />
      </p>,
    );

    expect(container.textContent).toBe('Jamais envoyé par e-mail ni par SMS.');
    expect([...container.querySelectorAll('.mg-whole')].map((one) => one.textContent)).toEqual([
      'e-mail',
    ]);
    expect(cssRule('.mg-whole', SHEET)).toContain('white-space: nowrap;');
  });

  it('keeps the Invitation hint’s e-mail whole beside send in French', async () => {
    await setLanguage('fr');
    const { container } = render(
      <NoteBox
        note=""
        wrong={null}
        held={false}
        off={undefined}
        refused={null}
        previewOff={null}
        onNote={() => {}}
        onBlur={() => {}}
        onSend={() => {}}
        onPreview={() => {}}
      />,
    );

    expect(
      [...container.querySelectorAll('.mg-goes-page > .mg-whole')].map((one) => one.textContent),
    ).toEqual(['e-mail,']);
  });
});
