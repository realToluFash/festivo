import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../../api.ts';
import '../../../i18n/index.ts';
import { LayersContext } from '../../../layers.ts';
import { MessageRates } from './MessageRates.tsx';
import { PROVIDER_PAGES } from './messageRates.ts';

function open() {
  const host = document.createElement('div');
  document.body.append(host);
  render(
    <LayersContext.Provider value={{ stack: [], push() {}, pop() {}, host }}>
      <MessageRates organisationId="o1" country="NG" locale="en-GB" onClose={() => {}} />
    </LayersContext.Provider>,
  );
}

function expectProviderLinks() {
  const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
  expect(hrefs).toEqual([PROVIDER_PAGES.twilio, PROVIDER_PAGES.meta]);
}

describe('Message rates', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('links both providers while the rates are still loading', () => {
    vi.spyOn(api, 'messageRates').mockReturnValue(new Promise(() => {}));
    open();

    expect(screen.getByRole('status')).toBeTruthy();
    expectProviderLinks();
  });

  it('links both providers when the rates fail to load', async () => {
    vi.spyOn(api, 'messageRates').mockRejectedValue(new Error('down'));
    open();

    expect(await screen.findByRole('alert')).toBeTruthy();
    expectProviderLinks();
  });
});
