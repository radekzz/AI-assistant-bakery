/**
 * Integration tests of the reservation confirmation e-mail: sends the code and a working manage
 * link exactly once (an event replay under at-least-once delivery must not send a second e-mail),
 * skips reservations without an e-mail or when SMTP is not configured, rejects an invalid e-mail,
 * and escapes customer input in the HTML body.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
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
