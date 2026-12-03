import { ApiError, ApiUnreachableError } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { contactsAddFailureOf } from './contactsReview.ts';
import { type Translate } from './eventWords.ts';

const t = ((key: string, values?: Record<string, string | number>) =>
  values == null ? key : `${key} ${JSON.stringify(values)}`) as Translate;

const problem = (code: string) =>
  new ApiError({ type: `https://soirely.com/errors/${code}`, title: 'No.', status: 403 });

describe("From contacts' Add while read-only (sc-3937)", () => {
  it('is refused as Add guest is: the organisation, the form kept, and Back to the form', () => {
    expect(contactsAddFailureOf(problem('billing_read_only'), t, 'Ìrè Events')).toEqual({
      kind: 'readOnly',
      refusal: {
        title: 'readOnly.title {"organisation":"Ìrè Events"}',
        safe: 'readOnly.safe.form',
        back: 'readOnly.back.form',
      },
    });
  });

  it('keeps the plan limit, offline and any other failure as they were', () => {
    expect(contactsAddFailureOf(problem('plan_limit_reached'), t, 'x')).toEqual({
      kind: 'planLimit',
    });
    expect(contactsAddFailureOf(new ApiUnreachableError(), t, 'x')).toEqual({ kind: 'offline' });
    expect(contactsAddFailureOf(problem('validation_failed'), t, 'x')).toEqual({ kind: 'failed' });
  });
});
