import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MenuTableMoney } from './MenuTableMoney.tsx';

describe('MenuTableMoney', () => {
  it.each([
    ['£7,804.00', ['£7,804.00']],
    ['NGN\u00a02,505,000.00', ['NGN\u00a0', '2,', '505,', '000.00']],
    ['2.505.000,00\u00a0NGN', ['2.', '505.', '000,00\u00a0', 'NGN']],
    ['7\u202f804,00\u00a0£GB', ['7\u202f', '804,00\u00a0', '£GB']],
  ])('keeps %s intact as text and offers breaks only between its groups', (value, groups) => {
    const { container } = render(<MenuTableMoney value={value} />);

    expect(container.textContent).toBe(value);
    expect(Array.from(container.children, (child) => child.textContent)).toEqual(
      groups.flatMap((group, index) => (index === 0 ? [group] : ['', group])),
    );
    expect(container.querySelectorAll('wbr')).toHaveLength(groups.length - 1);
  });
});
