import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { DeleteAccountPage } from './DeleteAccountPage.tsx';
import { DRAWN, type DeleteState } from './deleteAccount.ts';

afterEach(cleanup);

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

  it('answers a wrong password with today’s words and nothing about deletion', () => {
    open('sign-in');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('That email and password do not match.')).toBeDefined();
    expect(screen.queryByText(/being deleted/u)).toBeNull();
  });
});
