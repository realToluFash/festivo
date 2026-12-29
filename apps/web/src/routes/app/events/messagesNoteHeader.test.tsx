import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { setLanguage } from '../../../i18n/index.ts';
import { cssRule, stylesheet } from '../../../test-styles.ts';
import { NoteBox } from './MessagesInvite.tsx';

const INVITE = stylesheet(import.meta.dirname, 'messagesInvite.css');
const MESSAGES = stylesheet(import.meta.dirname, 'messages.css');

describe('the Invitation note’s header at 320 px (sc-162682)', () => {
  afterEach(async () => {
    await setLanguage('en');
  });

  it('drops the badge under the label whole, and breaks the label only between words', () => {
    expect(cssRule('.mgi-note-box .mg-tell-label', INVITE)).toMatch(
      /flex-wrap: wrap;\s+gap: var\(--spaceXxs\) var\(--spaceXs\);\s+margin-bottom: 0;\s+overflow-wrap: normal;/u,
    );
    expect(cssRule('.mgi-note-box .mg-optional', INVITE)).toMatch(
      /flex: none;\s+margin-left: 0;\s+white-space: nowrap;/u,
    );
  });

  it('leaves New message’s Subject badge as it was', () => {
    expect(cssRule('.mg-optional', MESSAGES)).toMatch(
      /height: 22px;\s+margin-left: var\(--spaceXs\);/u,
    );
  });

  it('keeps the badge’s word in the note’s name in Portuguese', async () => {
    await setLanguage('pt');
    render(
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
      screen.getByRole('textbox', { name: 'Nota para os seus convidados Opcional' }).id,
    ).not.toBe('');
  });
});
