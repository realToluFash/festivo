import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DeleteAccountPage } from './DeleteAccountPage.tsx';
import { DRAWN, type DeleteState, RIGHT } from './deleteAccount.ts';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function open(state?: string): void {
  render(
    <MemoryRouter
      initialEntries={[`/demo/delete-account${state == null ? '' : `?state=${state}`}`]}
    >
      <Routes>
        <Route path="/demo/delete-account" element={<DeleteAccountPage />} />
        <Route path="*" element={<p>elsewhere</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const PAGES = (Object.keys(DRAWN) as DeleteState[]).filter(
  (state) => DRAWN[state].place !== 'account',
);

describe('the delete-account page', () => {
  it.each(PAGES)('has one heading at %s', (state) => {
    open(state);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('puts the steps and both ways in above the summary', () => {
    open();
    const names = [
      screen.getByText(/^Show that the account is yours/u),
      screen.getByRole('button', { name: 'Sign in to delete your account' }),
      screen.getByRole('button', { name: 'Use my mobile number' }),
      screen.getByRole('heading', { name: 'What is deleted' }),
      screen.getByRole('heading', { name: 'Can’t sign in?' }),
    ];
    names.reduce((before, after) => {
      expect(before.compareDocumentPosition(after)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

      return after;
    });
  });

  it('says a blank number is missing and moves the focus to it', () => {
    open('number');
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(screen.getByText('Enter your mobile number.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Mobile number'));
  });

  it('sends a code to a German number once Germany is picked', () => {
    open('number');
    type('Country', 'DE');
    type('Mobile number', '01512 3456789');
    click('Send code');
    expect(screen.getByText('We sent a code to +49 ••• ••• 6789.')).toBeDefined();
  });

  it.each(['number-short', 'number-long'])('still refuses the number drawn at %s', (state) => {
    open(state);
    const drawn = screen.getByText(/^That number is too/u).textContent;
    click('Send code');
    expect(screen.getByText(/^That number is too/u).textContent).toBe(drawn);
  });

  it('brings the password back when the work address is changed to another', () => {
    open('sign-in-sso');
    expect(screen.queryByLabelText('Password')).toBeNull();
    type('Email address', 'folake@ire.events');
    expect(screen.getByLabelText('Password')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDefined();
  });

  it('moves the focus to the organisation once it is deleted', async () => {
    open('public-org');
    const opener = screen.getByRole('button', { name: 'Delete organisation…' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'Ire Events' } });
    fireEvent.click(dialog.getByRole('button', { name: /^Delete/u }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Deleted'));
    expect(document.activeElement?.tagName).toBe('LI');
  });

  it('answers a wrong password with today’s words and nothing about deletion', () => {
    open('sign-in');
    type('Email address', 'folake@ire.events');
    type('Password', 'not my password');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('That email and password do not match.')).toBeDefined();
    expect(screen.queryByText(/being deleted/u)).toBeNull();
  });

  it('says a blank email and password are missing, and moves the focus to the first', () => {
    open('sign-in');
    click('Sign in');
    expect(screen.getByText('Enter your email address.')).toBeDefined();
    expect(screen.getByText('Enter your password.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Email address'));
  });

  it('takes a phone-only worker from the resting page to a receipt for their number', () => {
    vi.useFakeTimers();
    open();
    click('Use my mobile number');
    type('Mobile number', '07700 900142');
    click('Send code');
    expect(screen.getByText('We sent a code to +44 ••• ••• 0142.')).toBeDefined();
    type('Code from WhatsApp', RIGHT.code);
    click('Continue');
    expect(screen.queryByText(/membership of each organisation/u)).toBeNull();
    click('Delete my account');
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole('status').textContent).toContain('+44 ••• ••• 0142');
  });

  it('keeps somebody who signs in here on this page, with their organisations', () => {
    open();
    click('Sign in to delete your account');
    type('Email address', 'folake@ire.events');
    type('Password', RIGHT.password);
    click('Sign in');
    expect(screen.queryByText('elsewhere')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Your organisation' })).toBeDefined();
    click('Continue');
    expect(screen.getByText('Transfer or delete Ire Events before you continue.')).toBeDefined();
    click('Delete organisation…');
    expect(within(screen.getByRole('dialog')).getByText(/only owner/u)).toBeDefined();
  });

  it('opens the blank sign-in and the organisations at their own states', () => {
    open('sign-in-blank');
    expect(screen.getByText('Enter your email address.')).toBeDefined();
    cleanup();
    open('public-org');
    expect(screen.getByRole('heading', { level: 1, name: 'Your organisation' })).toBeDefined();
  });

  it('counts down to a new code and leaves what is typed alone while it waits', () => {
    vi.useFakeTimers();
    open('public-code');
    type('Code from WhatsApp', '4829');
    click('Send a new code in 0:42');
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole('button', { name: 'Send a new code in 0:41' })).toBeDefined();
    expect(screen.getByLabelText<HTMLInputElement>('Code from WhatsApp').value).toBe('4829');
  });

  it('reads the privacy contact out in a region that was already there', () => {
    open('phone-send');
    const region = screen.getByRole('status', { name: '' });
    expect(region.textContent).toBe('');
    click('Can’t sign in?');
    expect(within(region).getByRole('link')).toBeDefined();
  });
});
