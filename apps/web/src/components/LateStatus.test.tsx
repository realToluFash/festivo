import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LateStatus } from './LateStatus.tsx';

describe('LateStatus', () => {
  it('mounts the status empty and fills it a moment later, so VoiceOver reads it', async () => {
    render(<LateStatus className="said" words="All done" />);

    expect(screen.getByRole('status').textContent).toBe('');
    expect(await screen.findByText('All done')).toBeDefined();
  });

  it('puts a title above the words', async () => {
    render(<LateStatus className="said" title={<h3>Could not list</h3>} words="Try again" />);

    expect((await screen.findByText('Could not list')).nextSibling?.textContent).toBe('Try again');
  });
});
