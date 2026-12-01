/**
 * Integration tests of the reservation confirmation e-mail: sends the code and a working manage
 * link exactly once (an event replay under at-least-once delivery must not send a second e-mail),
 * skips reservations without an e-mail or when SMTP is not configured, rejects an invalid e-mail,
 * escapes customer input in the HTML body, keeps the Czech e-mail for Czech reservations and renders English
 * reservations in English (texts, date, price and current English product names).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { formatCzk } from '@/lib/money';
import { formatLocalDate } from '@/lib/time';
import { sendReservationConfirmation } from '@/modules/reservations/confirmation-email';
import { createReservation, getReservationByAccessToken } from '@/modules/reservations/service';
import { openDate, PRODUCT, reservationInput, resetDatabase } from './helpers';

type Mail = { to: string; subject: string; text: string; html: string };
const mails = () => (globalThis as unknown as { __sentMails: Mail[] }).__sentMails;

describe('reservation confirmation e-mail', () => {
  beforeEach(async () => {
    await resetDatabase();
    mails().length = 0;
  });
  afterEach(() => {
    (globalThis as { __mailConfigured?: boolean }).__mailConfigured = undefined;
  });

  it('sends the code and a working manage link exactly once', async () => {
    const date = await openDate(1);
    const { reservation, accessToken } = await createReservation(
      'online',
      reservationInput(date, [{ productId: PRODUCT.roll, quantity: 3 }], { customerEmail: ' Jana.Nova@Example.cz ' }),
    );
    expect(reservation.customerEmail).toBe('jana.nova@example.cz');

    expect(await sendReservationConfirmation(reservation.id)).toBe('sent');
    expect(await sendReservationConfirmation(reservation.id)).toBe('already_sent');

    expect(mails()).toHaveLength(1);
    const [mail] = mails();
    expect(mail.to).toBe('jana.nova@example.cz');
    expect(mail.subject).toContain(reservation.code);
    expect(mail.text).toContain(reservation.code);
    const link = mail.text.match(/https?:\/\/\S+\/rezervace\/(\S+)/);
    expect(link?.[1]).toBe(accessToken);
    expect((await getReservationByAccessToken(link![1]))?.id).toBe(reservation.id);
  });

  it('skips reservations without an e-mail and when SMTP is not configured', async () => {
    const date = await openDate(1);
    const withoutEmail = await createReservation('manual', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }], { customerEmail: '' }));
    expect(await sendReservationConfirmation(withoutEmail.reservation.id)).toBe('no_email');

    (globalThis as { __mailConfigured?: boolean }).__mailConfigured = false;
    const withEmail = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }], { customerEmail: 'a@b.cz', idempotencyKey: 'second-key-123' }));
    expect(await sendReservationConfirmation(withEmail.reservation.id)).toBe('not_configured');
    expect(mails()).toHaveLength(0);
    const [row] = await db()<{ sent: Date | null }[]>`select confirmation_email_sent_at as sent from reservations where id = ${withEmail.reservation.id}`;
    expect(row.sent).toBeNull();
  });

  it('rejects an invalid e-mail', async () => {
    const date = await openDate(1);
    const attempt = createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }], { customerEmail: 'not-an-email' }));
    await expect(attempt).rejects.toBeInstanceOf(AppError);
    await expect(attempt).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('renders a Czech reservation in Czech', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation('online', reservationInput(date, [{ productId: PRODUCT.roll, quantity: 2 }]));
    expect(reservation.locale).toBe('cs');
    await sendReservationConfirmation(reservation.id);
    const [mail] = mails();
    expect(mail.subject).toBe(`Rezervace ${reservation.code} – Pekárna U Kvásku`);
    expect(mail.text).toContain('Dobrý den Jana Testovací,');
    expect(mail.text).toContain('2× Rohlík');
    expect(mail.text).toContain(`Vyzvednutí: ${formatLocalDate(date)} v 08:00`);
    expect(mail.text).toContain(`Celkem: ${formatCzk(800)} (platí se při vyzvednutí)`);
    expect(mail.html).toContain('<html lang="cs">');
  });

  it('renders an English reservation in English', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation(
      'online',
      reservationInput(date, [{ productId: PRODUCT.roll, quantity: 2 }], { locale: 'en', customerName: 'Jane <Doe>' }),
    );
    expect(reservation.locale).toBe('en');
    await sendReservationConfirmation(reservation.id);
    const [mail] = mails();
    expect(mail.subject).toBe(`Reservation ${reservation.code} – Pekárna U Kvásku`);
    expect(mail.text).toContain('Hello Jane <Doe>,');
    expect(mail.text).toContain('2× Bread roll');
    expect(mail.text).toContain(`Pickup: ${formatLocalDate(date, 'en')} at 08:00`);
    expect(mail.text).toContain(`Total: ${formatCzk(800, 'en')} (paid on pickup)`);
    expect(mail.text).not.toMatch(/Dobrý den|Rohlík/);
    expect(mail.html).toContain('<html lang="en">');
    expect(mail.html).toContain('Hello Jane &lt;Doe&gt;,');
    expect(mail.html).toContain('Change or cancel the reservation');
  });

  it('escapes customer input in the HTML body', async () => {
    const date = await openDate(1);
    const { reservation } = await createReservation(
      'online',
      reservationInput(date, [{ productId: PRODUCT.roll, quantity: 1 }], { customerName: '<b>Jana</b>', customerEmail: 'jana@example.cz' }),
    );
    await sendReservationConfirmation(reservation.id);
    expect(mails()[0].html).toContain('&lt;b&gt;Jana&lt;/b&gt;');
    expect(mails()[0].html).not.toContain('<b>Jana</b>');
  });
});
