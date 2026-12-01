/**
 * Unit tests of the spoken form for the voice receptionist: phone numbers read digit by digit in
 * groups of three, reservation codes spelled character by character (also without digits when
 * returned by tools), ordinary words, short numbers, amounts, dates, times, prices and long IDs left
 * alone, 420 without plus read as a whole, and the usual Czech phone formats recognized. In English
 * ('en'), digits and letters use English names with the same grouping and pauses.
 */
import { describe, expect, it } from 'vitest';
import { spellCode, spellPhone, toSpokenText } from '@/voice/speech-text';

describe('spoken form for the voice receptionist', () => {
  it('reads phone numbers digit by digit in groups of three', () => {
    expect(spellPhone('732123456')).toBe('sedm, tři, dva. jedna, dva, tři. čtyři, pět, šest');
    expect(spellPhone('732 123 456')).toBe('sedm, tři, dva. jedna, dva, tři. čtyři, pět, šest');
    expect(spellPhone('+420 732 123 456')).toBe('plus čtyři, dva, nula. sedm, tři, dva. jedna, dva, tři. čtyři, pět, šest');
    expect(spellPhone('+420732123456')).toBe('plus čtyři, dva, nula. sedm, tři, dva. jedna, dva, tři. čtyři, pět, šest');
  });

  it('spells reservation codes character by character', () => {
    expect(spellCode('K7M2QX')).toBe('ká, sedm, em, dva, kvé, iks');
  });

  it('rewrites phone numbers and codes inside a reply, leaving the rest untouched', () => {
    const reply = 'Rezervace je hotová, kód je K7M2QX. Ověřím telefon 732 123 456, je to tak? Cena je 1 250 Kč, vyzvednutí 2026-12-02 v 08:00.';
    expect(toSpokenText(reply)).toBe(
      'Rezervace je hotová, kód je ká, sedm, em, dva, kvé, iks. Ověřím telefon sedm, tři, dva. jedna, dva, tři. čtyři, pět, šest, je to tak? Cena je 1 250 Kč, vyzvednutí 2026-12-02 v 08:00.',
    );
  });

  it('does not touch ordinary words, short numbers or all-digit amounts', () => {
    const reply = 'Máme KVÁSEK, BAGETA a CHLEBA a AI asistentku, 120000 je moc, 12 rohlíků.';
    expect(toSpokenText(reply)).toBe(reply);
  });

  it('leaves dates, times, prices and long IDs alone', () => {
    for (const reply of [
      'Vyzvednutí 2026-12-02 10:00.',
      'Objednávka 2026120201.',
      'Cena je 12 500 000 Kč.',
      'Dne 2. 12. 2026 v 08:00.',
      'Číslo 12345678901 není telefon.',
    ]) {
      expect(toSpokenText(reply)).toBe(reply);
    }
  });

  it('spells codes returned by tools even when they have no digit', () => {
    expect(toSpokenText('Váš kód je KXMPQR.', ['KXMPQR'])).toBe('Váš kód je ká, iks, em, pé, kvé, er.');
    expect(toSpokenText('Váš kód je KXMPQR.')).toBe('Váš kód je KXMPQR.');
  });

  it('reads a number with the 420 prefix but without plus as a whole', () => {
    expect(toSpokenText('Číslo 420 732 123 456.')).toBe('Číslo čtyři, dva, nula. sedm, tři, dva. jedna, dva, tři. čtyři, pět, šest.');
    expect(toSpokenText('Řada 111 222 333 444 555.')).toBe('Řada 111 222 333 444 555.');
  });

  it('recognizes the usual Czech phone formats', () => {
    const spoken = 'sedm, tři, dva. jedna, dva, tři. čtyři, pět, šest';
    expect(toSpokenText('Číslo 732-123-456?')).toBe(`Číslo ${spoken}?`);
    expect(toSpokenText('Číslo 00420 732 123 456.')).toBe(`Číslo plus čtyři, dva, nula. ${spoken}.`);
    expect(toSpokenText('Číslo 732 12 34 56.')).toBe(`Číslo ${spoken}.`);
    expect(toSpokenText('(732123456)')).toBe(`(${spoken})`);
  });
});

describe('spoken form in English', () => {
  it('reads phone numbers digit by digit in groups of three', () => {
    expect(spellPhone('732 123 456', 'en')).toBe('seven, three, two. one, two, three. four, five, six');
    expect(spellPhone('+420 732 123 456', 'en')).toBe('plus four, two, zero. seven, three, two. one, two, three. four, five, six');
  });

  it('spells reservation codes with English letter names', () => {
    expect(spellCode('K7M2QX', 'en')).toBe('kay, seven, em, two, cue, ex');
    expect(spellCode('ABHWYZ', 'en')).toBe('ay, bee, aitch, double you, why, zee');
  });

  it('rewrites phone numbers and codes inside an English reply, leaving the rest untouched', () => {
    const reply = 'Your code is K7M2QX. I will check the phone 732 123 456, is that right? The price is CZK 1,250, pickup 2026-12-02 at 08:00.';
    expect(toSpokenText(reply, [], 'en')).toBe(
      'Your code is kay, seven, em, two, cue, ex. I will check the phone seven, three, two. one, two, three. four, five, six, is that right? The price is CZK 1,250, pickup 2026-12-02 at 08:00.',
    );
    expect(toSpokenText('Your code is KXMPQR.', ['KXMPQR'], 'en')).toBe('Your code is kay, ex, em, pee, cue, ar.');
    expect(toSpokenText('We have BAGELS and THANKS.', [], 'en')).toBe('We have BAGELS and THANKS.');
  });
});
