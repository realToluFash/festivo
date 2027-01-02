// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, type ComponentProps, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { jsx, jsxs } from 'react/jsx-runtime';
import type { TextInputProps, ViewProps } from 'react-native';
import { describe, expect, it, vi } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import { ReplyComposer } from './ReplyComposer.tsx';

vi.mock('react-native', () => ({
  StyleSheet: { create: <T>(styles: T) => styles },
  View: ({ children, style }: ViewProps) => {
    const { backgroundColor, marginHorizontal, paddingHorizontal, borderTopWidth } = Object.assign(
      {},
      ...[style].flat(),
    );
    return jsx('div', {
      'data-background': backgroundColor,
      style: {
        marginInline: marginHorizontal,
        paddingInline: paddingHorizontal,
        borderTopWidth,
      },
      children,
    });
  },
}));
vi.mock('../../api.ts', () => ({
  api: {
    answerCheck: async () => ({
      channels: [],
      cantBeTold: [],
      textsHeld: 0,
      whatsAppHeld: 0,
      textsWaiting: 0,
      whatsAppWaiting: 0,
    }),
  },
}));
vi.mock('../../i18n/index.ts', () => ({ currentLocale: () => 'en' }));
vi.mock('expo-crypto', () => ({ randomUUID: vi.fn() }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../Field.tsx', () => ({
  TextField: ({ editable, onFocus, onBlur }: TextInputProps) =>
    jsx('textarea', { disabled: editable === false, onFocus, onBlur }),
}));
vi.mock('../MessageMarks.tsx', () => ({ DeliveryMark: () => null, MessageGlyph: () => null }));
vi.mock('../ReadOut.tsx', () => ({ readOut: vi.fn() }));
vi.mock('../SettingsParts.tsx', () => ({ Pill: () => null }));
vi.mock('../Text.tsx', () => ({ Text: ({ children }: { children: ReactNode }) => children }));
vi.mock('./Composer.tsx', () => ({
  SendButton: () => jsx('button', { children: 'Send' }),
  WhyNot: ({ words }: { words: string }) => words,
}));
vi.mock('./WaysPast.tsx', () => ({ AskOwnerAction: () => null, useAskOwner: vi.fn() }));

const conversation = readFileSync(join(import.meta.dirname, 'PersonConversation.tsx'), 'utf8');

describe('The Messages guest reply with the keyboard open', () => {
  it('clears the keyboard for the scrollable transcript and the reply composer', () => {
    const pane = conversation.slice(
      conversation.indexOf('<KeysClear'),
      conversation.indexOf('</KeysClear>'),
    );

    expect(pane).toContain('marginBottom: Math.max(insets.bottom, tokens.spaceLg)');
    expect(pane).toMatch(/<ReplyComposer[\s\S]*?\{renderConversation\}\s*<\/ReplyComposer>/u);
    expect(conversation).toMatch(
      /<ConversationScroll[^>]*reply=\{reply\}\s+replyLines=\{replyLines\}\s*>\s*\{transcript\}/u,
    );
    expect(conversation.slice(conversation.indexOf('const transcript ='))).toContain(
      '<NoticeStatus',
    );
  });

  it('passes keyboard visibility to the guest reply only on an upright phone', () => {
    expect(conversation).toContain(
      'guestPhone && keysUp && !phoneOnItsSide({ phone, width, height })',
    );
  });

  it('dismisses the answer keyboard before opening Change guest', () => {
    expect(conversation).toMatch(
      /label=\{t\('eventMessages\.changeGuest'\)\}\s+onPress=\{\(\) => \{\s+putKeysAway\(\);\s+setPicking\(/,
    );
  });

  it('keeps the line being typed and Send above the keys in the one scroll (sc-193359)', () => {
    expect(conversation).toContain('const typing = answering && keysUp;');
    expect(conversation).toContain('answerCap(true, typing, viewport, tokens.sizeHit)');
    expect(conversation).toContain('onFocusChange={setAnswering}');
    expect(conversation).toMatch(
      /<ConversationScroll\s+whole=\{whole\}\s+typing=\{typing\}\s+viewport=\{setViewport\}/u,
    );
    expect(conversation).toContain('above={phone ? tokens.spaceSm : 0}');
  });

  it('chooses the arrangement from the window held before the keys came up (sc-193359)', () => {
    expect(conversation).toContain(
      "const fullSize = fullWindow(Platform.OS, { width, height }, Dimensions.get('screen'));",
    );
    expect(conversation).toMatch(
      /if \(!keysUp && \(held\.width !== fullSize\.width \|\| held\.height !== fullSize\.height\)\) \{\s+setHeld\(fullSize\);/u,
    );
    expect(conversation).toContain(
      'conversationScrollsWhole(phone && conversation != null, fontScale, held)',
    );
  });

  it('caps the pinned answer to the room it shares with the transcript (sc-193359)', () => {
    expect(conversation).toContain(
      'pinnedAnswerCap(typing, field === 0 ? 0 : viewport + field, Platform.OS, fontScale)',
    );
    expect(conversation).toContain('heardField={setField}');
  });
});

it('moves the lines only when the focused reply and transcript scroll separately', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const props: ComponentProps<typeof ReplyComposer> = {
    eventId: 'event',
    timeZone: 'UTC',
    organisationId: 'organisation',
    guestId: 'guest',
    name: null,
    own: [],
    closed: null,
    billing: false,
    onChanged: vi.fn(),
    whole: false,
    cap: 140,
    uprightPhoneKeysUp: false,
    children: (reply, lines) =>
      jsxs('main', {
        children: [jsx('article', { children: lines }), jsx('footer', { children: reply })],
      }),
  };
  const render = (
    uprightPhoneKeysUp: boolean,
    overrides: Partial<Pick<typeof props, 'closed' | 'whole'>> = {},
  ) =>
    act(async () =>
      root.render(jsx(ReplyComposer, { ...props, uprightPhoneKeysUp, ...overrides })),
    );

  try {
    await render(true);
    const transcript = container.querySelector('article');
    const footer = container.querySelector('footer');
    const band = footer?.querySelector('div');
    const field = container.querySelector('textarea');
    const deliveryLine = 'eventMessages.answerOnGuestPageNoName';

    expect(transcript?.textContent).toBe('');
    expect(footer?.textContent).toContain(deliveryLine);
    expect(footer?.firstElementChild?.getAttribute('data-background')).toBe(tokens.colorCard);
    expect(band?.style.marginInline).toBe(`-${tokens.spaceXxl}px`);
    expect(band?.style.paddingInline).toBe(`${tokens.spaceXxl}px`);
    expect(band?.style.borderTopWidth).toBe('1px');

    await render(false);
    expect(band?.style.marginInline).toBe('');
    expect(band?.style.paddingInline).toBe('');
    expect(band?.style.borderTopWidth).toBe('');
    act(() => field?.focus());
    expect(transcript?.textContent).toBe('');
    expect(footer?.textContent).toContain(deliveryLine);

    await render(true);
    expect(transcript?.textContent).toContain(deliveryLine);
    expect(footer?.textContent).toBe('Send');
    expect(footer?.firstElementChild?.getAttribute('data-background')).toBe(tokens.colorCard);
    expect(footer?.querySelector('textarea')).toBe(field);

    act(() => field?.blur());
    expect(transcript?.textContent).toBe('');
    expect(footer?.textContent).toContain(deliveryLine);

    act(() => field?.focus());
    expect(transcript?.textContent).toContain(deliveryLine);

    await render(true, { whole: true });
    expect(transcript?.textContent).toBe('');
    expect(footer?.textContent).toContain(deliveryLine);
    expect(footer?.textContent).toContain('eventMessages.noNoticeChannel');
    expect(document.activeElement).toBe(field);

    await render(true, { closed: 'This event has ended' });
    expect(transcript?.textContent).toBe('');
    expect(footer?.textContent).toContain('This event has ended');
    expect(field?.disabled).toBe(true);
    expect(footer?.firstElementChild?.getAttribute('data-background')).toBe(tokens.colorCard);

    await render(false, { closed: 'This event has ended' });
    expect(footer?.textContent).toContain('This event has ended');
    expect(footer?.firstElementChild?.hasAttribute('data-background')).toBe(false);
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
