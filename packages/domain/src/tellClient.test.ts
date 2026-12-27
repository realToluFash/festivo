import type { Consultation, EnquiryReach } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  EVERY_WAY,
  mailtoHref,
  tellHref,
  tellLanguage,
  tellMessage,
  tellVariant,
  tellWays,
  whatsAppSend,
} from './tellClient.ts';

const NOW = new Date('2026-11-10T10:00:00Z');

const VIDEO: Consultation = {
  id: 'c1',
  startsAt: '2026-11-12T15:00:00Z',
  endsAt: '2026-11-12T16:00:00Z',
  timeZone: 'Europe/Lisbon',
  minutes: 60,
  how: 'video_call',
  where: null,
  link: 'https://meet.example.com/abc-defg-hij',
  ledBy: null,
  status: 'next',
  told: 'booked',
  cities: { en: 'Lisbon', es: 'Lisboa', fr: 'Lisbonne', pt: 'Lisboa' },
  may: { change: true },
};

const BOTH = { phone: '+351 912 345 678', email: 'ana@example.pt' };

describe('tellWays', () => {
  it.each<[EnquiryReach | null, string[]]>([
    ['whatsapp', ['whatsapp', 'email', 'copy']],
    ['email', ['email', 'whatsapp', 'copy']],
    ['text_message', ['copy', 'whatsapp', 'email']],
    ['phone_call', ['whatsapp', 'email', 'copy']],
    [null, ['whatsapp', 'email', 'copy']],
  ])('puts Best way to reach them first: %s', (best, order) => {
    expect(tellWays({ ...BOTH, best }, EVERY_WAY)).toEqual(order);
  });

  it('leaves out a way with no phone or no email, and the rest keep their order', () => {
    expect(tellWays({ phone: BOTH.phone, email: null, best: 'email' }, EVERY_WAY)).toEqual([
      'whatsapp',
      'copy',
    ]);
    expect(tellWays({ phone: null, email: BOTH.email, best: 'text_message' }, EVERY_WAY)).toEqual([
      'copy',
      'email',
    ]);
  });

  it('leaves out what the device cannot open, so a simulator has only Copy message', () => {
    expect(tellWays({ ...BOTH, best: 'whatsapp' }, { whatsApp: false, mail: false })).toEqual([
      'copy',
    ]);
  });
});

describe('tellMessage', () => {
  it('writes the variant the consultation needs', () => {
    expect(tellVariant(VIDEO)).toBe('video');
    expect(tellVariant({ ...VIDEO, link: null })).toBe('videoNoLink');
    expect(tellVariant({ how: 'in_person', where: 'Sintra', link: null })).toBe('inPerson');
    expect(tellVariant({ how: 'in_person', where: null, link: null })).toBe('inPersonNoWhere');
    expect(tellVariant({ how: 'phone_call', where: null, link: null })).toBe('phone');
  });

  it('names the day in the message language, the zone by its city, and one key per message', () => {
    const en = tellMessage(VIDEO, 'booked', 'Ana Ferreira', 'Casa Lume', 'en', NOW);
    const pt = tellMessage(VIDEO, 'changed', 'Ana Ferreira', 'Casa Lume', 'pt', NOW);

    expect(en.body).toBe('enquiries.tell.messages.booked.video');
    expect(en.subject).toBe('enquiries.tell.subject.booked');
    expect(en.values).toMatchObject({
      day: 'Thursday 12 November',
      time: '15:00',
      city: 'Lisbon',
      minutes: 60,
      count: 15,
    });
    expect(pt.body).toBe('enquiries.tell.messages.changed.video');
    expect(pt.values).toMatchObject({ day: 'quinta-feira, 12 de novembro', city: 'Lisboa' });
    expect(tellMessage(VIDEO, 'cancelled', 'A', 'B', 'fr', NOW).body).toBe(
      'enquiries.tell.messages.cancelled',
    );
  });

  it('counts the hour as written in the zone, so 00:30 UTC in Paris is the 01 hour', () => {
    const paris = { ...VIDEO, startsAt: '2026-11-13T00:30:00Z', timeZone: 'Europe/Paris' };

    expect(tellMessage(paris, 'booked', 'A', 'B', 'es', NOW).values).toMatchObject({
      time: '01:30',
      count: 1,
    });
  });

  it('writes the year only when it is not the current one, in the consultation’s zone', () => {
    const next = { ...VIDEO, startsAt: '2027-01-12T15:00:00Z' };

    expect(tellMessage(next, 'booked', 'A', 'B', 'en', NOW).values.day).toBe(
      'Tuesday, 12 January 2027',
    );
  });

  it('starts on the language Soirely is shown in', () => {
    expect(tellLanguage('pt-PT')).toBe('pt');
    expect(tellLanguage('de')).toBe('en');
  });
});

describe('the hand-off', () => {
  it('opens WhatsApp’s own address with the E.164 digits, never a web page', () => {
    const href = whatsAppSend('+351 912 345 678', 'Olá & até já?') ?? '';

    expect(href).toBe(
      'whatsapp://send?phone=351912345678&text=Ol%C3%A1%20%26%20at%C3%A9%20j%C3%A1%3F',
    );
    expect(href).not.toMatch(/wa\.me|api\.whatsapp|web\.whatsapp|https?:/u);
    expect(whatsAppSend(null, 'x')).toBeNull();
  });

  it('encodes a mailto address as RFC 6068 asks', () => {
    expect(mailtoHref('ana+wed@example.pt', 'Consultation with Casa Lume', 'Line one\nA&B')).toBe(
      'mailto:ana%2Bwed@example.pt?subject=Consultation%20with%20Casa%20Lume&body=Line%20one%0AA%26B',
    );
  });

  it('has no address for Copy message', () => {
    expect(tellHref('copy', { ...BOTH, best: null }, { body: 'b', subject: 's' })).toBeNull();
  });
});
