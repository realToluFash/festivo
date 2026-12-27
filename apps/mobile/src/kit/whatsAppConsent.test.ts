import type { GuestDetails } from '@soirely/api-client';
import { replyDate } from '@soirely/domain';
import { createInstance, type TFunction } from 'i18next';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  AGREE_START,
  agreementNotSaved,
  howMissing,
  saveAgreement,
  whatsAppReadingOf,
  whatsAppRowWords,
} from './whatsAppConsent.ts';

let t: TFunction;

beforeAll(async () => {
  const i18n = createInstance();
  await i18n.init({
    resources: { en: { translation: en } },
    lng: 'en',
    interpolation: { escapeValue: false },
  });
  t = i18n.t;
});

type Read = Pick<GuestDetails, 'mobile' | 'optOuts' | 'whatsAppConsent'>;

const MOBILE = '+233244123456';
const NO_OPT_OUTS = { email: null, texts: null, whatsApp: null };
const day = (at: string) => replyDate(at, 'Europe/London', 'en-US');

function rowOf(guest: Read) {
  const reading = whatsAppReadingOf(guest);
  return reading == null ? null : whatsAppRowWords(reading, t, day);
}

const read = (file: string) =>
  readFileSync(join(import.meta.dirname, '..', 'components', file), 'utf8');

describe('the WhatsApp row on a guest’s details (sc-3950)', () => {
  it('reads Has not agreed to WhatsApp, with the action under it', () => {
    expect(rowOf({ mobile: MOBILE, optOuts: NO_OPT_OUTS, whatsAppConsent: null })).toEqual({
      title: 'Has not agreed to WhatsApp',
      line: 'WhatsApp',
      agree: true,
    });
  });

  it('reads the guest’s own agreement with its date, and no action', () => {
    expect(
      rowOf({
        mobile: MOBILE,
        optOuts: NO_OPT_OUTS,
        whatsAppConsent: {
          at: '2026-11-02T18:04:00+00:00',
          by: 'guest',
          how: null,
          recordedBy: null,
        },
      }),
    ).toEqual({ title: 'Agreed to WhatsApp on Nov 2', line: 'WhatsApp', agree: false });
  });

  it('reads a host’s record as one sentence per answer, with who recorded it', () => {
    const titles = (['inPerson', 'byPhone', 'inWriting'] as const).map(
      (how) =>
        rowOf({
          mobile: MOBILE,
          optOuts: NO_OPT_OUTS,
          whatsAppConsent: {
            at: '2026-11-03T10:00:00+00:00',
            by: 'host',
            how,
            recordedBy: 'Folake Adeyemi',
          },
        })?.title,
    );

    expect(titles).toEqual([
      'Agreed to WhatsApp in person, recorded by Folake Adeyemi on Nov 3',
      'Agreed to WhatsApp by phone, recorded by Folake Adeyemi on Nov 3',
      'Agreed to WhatsApp in writing, recorded by Folake Adeyemi on Nov 3',
    ]);
    expect(
      rowOf({
        mobile: MOBILE,
        optOuts: NO_OPT_OUTS,
        whatsAppConsent: {
          at: '2026-11-03T10:00:00+00:00',
          by: 'host',
          how: 'byPhone',
          recordedBy: 'Folake Adeyemi',
        },
      })?.agree,
    ).toBe(false);
  });

  it('reads an opt-out as sc-3969 words it, over any agreement, with no action', () => {
    const expected = {
      title: 'Unsubscribed from WhatsApp on Nov 1',
      line: 'Only the guest can change this.',
      agree: false,
    };
    const optOuts = { ...NO_OPT_OUTS, whatsApp: '2026-11-01T09:00:00+00:00' };

    expect(rowOf({ mobile: MOBILE, optOuts, whatsAppConsent: null })).toEqual(expected);
    expect(
      rowOf({
        mobile: MOBILE,
        optOuts,
        whatsAppConsent: {
          at: '2026-10-20T09:00:00+00:00',
          by: 'guest',
          how: null,
          recordedBy: null,
        },
      }),
    ).toEqual(expected);
  });

  it('shows no row without a mobile number', () => {
    expect(rowOf({ mobile: null, optOuts: NO_OPT_OUTS, whatsAppConsent: null })).toBeNull();
  });

  it('shows no row without guests.manage, whose details carry no whatsAppConsent', () => {
    expect(rowOf({ mobile: MOBILE })).toBeNull();
  });

  it('keeps the row among the contact rows only someone who manages guests sees', () => {
    const details = read('GuestDetails.tsx');
    const managed = details.slice(
      details.indexOf('...(manages'),
      details.indexOf("key: 'language'"),
    );

    expect(managed).toContain("key: 'mobile'");
    expect(managed).toContain('<WhatsAppRow');
    expect(details.match(/<WhatsAppRow\b/gu)).toHaveLength(1);
  });
});

describe('The guest agreed to WhatsApp (sc-3950)', () => {
  it('sends nothing on Save with How? blank, and marks the chips', () => {
    const { form, send } = saveAgreement(AGREE_START);

    expect(send).toBeNull();
    expect(howMissing(form)).toBe(true);
    expect(t('guestList.whatsAppChooseHow')).toBe('Choose how they agreed.');
  });

  it('sends the pick once one is chosen, and the chips are no longer marked', () => {
    const tried = saveAgreement(AGREE_START).form;
    const { form, send } = saveAgreement({ ...tried, how: 'inPerson' });

    expect(send).toBe('inPerson');
    expect(howMissing(form)).toBe(false);
  });

  it('keeps the pick when the save fails, and says Not saved', () => {
    const sent = saveAgreement({ ...AGREE_START, how: 'byPhone' }).form;
    const failed = agreementNotSaved(sent);

    expect(failed).toEqual({ how: 'byPhone', tried: true, notSaved: true });
    expect(t('guestList.notSaved')).toBe('Not saved. Nothing was changed. Try again.');
    expect(saveAgreement(failed)).toEqual({
      form: { how: 'byPhone', tried: true, notSaved: false },
      send: 'byPhone',
    });
  });

  it('returns before sending on a blank Save and moves the focus to In person', () => {
    const agree = read('GuestWhatsApp.tsx');
    const save = agree.slice(agree.indexOf('async function save()'), agree.indexOf('return ('));
    const blank = save.slice(0, save.indexOf('setSending(true)'));

    expect(blank).toMatch(
      /if \(send == null\) \{\s*setTimeout\(\(\) => moveScreenReaderFocus\(firstHow\.current\), 300\);\s*return;\s*\}/u,
    );
    expect(blank).not.toContain('api.');
    expect(agree).toContain('ref={at === 0 ? firstHow : undefined}');
    expect(save).toContain('else setForm((was) => agreementNotSaved(was));');
  });

  it('words the line over How? with the guest’s full name and number', () => {
    expect(t('guestList.whatsAppFor', { name: 'Kwame Mensah', number: '+233 24 412 3456' })).toBe(
      'For Kwame Mensah, on +233 24 412 3456. It will show as recorded by you.',
    );
  });
});
