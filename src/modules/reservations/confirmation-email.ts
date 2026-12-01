/**
 * Reservation confirmation e-mail.
 * - buildConfirmationEmail(reservation, manageUrl, bakeryName): pure; builds subject, text and HTML. Contains the code and the
 *   secret manage link, nothing else sensitive.
 * - sendReservationConfirmation(reservationId): sends it and returns a ConfirmationOutcome. Safe to call repeatedly (event
 *   replays): the sent timestamp is recorded after hand-over to the mail server, so delivery is at-least-once (a duplicate only
 *   if recording fails after sending). No address or code is logged.
 */
import 'server-only';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { log } from '@/lib/log';
import { isMailConfigured, sendMail, type MailMessage } from '@/lib/mailer';
import { formatCzk } from '@/lib/money';
import { formatLocalDate } from '@/lib/time';
import { getBakerySettings } from '@/modules/settings/repository';
import { accessTokenFor, getReservationById } from './service';
import type { Reservation } from './types';

export type ConfirmationOutcome = 'sent' | 'already_sent' | 'no_email' | 'not_configured' | 'not_found';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function buildConfirmationEmail(reservation: Reservation, manageUrl: string, bakeryName: string): Omit<MailMessage, 'to'> {
  const when = `${formatLocalDate(reservation.pickupDate)} v ${reservation.pickupTime}`;
  const lines = reservation.items.map((item) => `${item.quantity}× ${item.productName}`);
  const subject = `Rezervace ${reservation.code} – ${bakeryName}`;
  const text = [
    `Dobrý den ${reservation.customerName},`,
    '',
    `děkujeme za rezervaci v ${bakeryName}.`,
    '',
    `Rezervační kód: ${reservation.code}`,
    `Vyzvednutí: ${when}`,
    ...lines.map((line) => `- ${line}`),
    `Celkem: ${formatCzk(reservation.totalMinor)} (platí se při vyzvednutí)`,
    '',
    `Rezervaci můžete změnit nebo zrušit zde: ${manageUrl}`,
    'Odkaz nikomu nepřeposílejte. Rezervaci dohledáte také podle kódu a tohoto e-mailu v sekci Moje rezervace.',
    '',
    bakeryName,
  ].join('\n');
  const e = escapeHtml;
  const html = `<!doctype html><html lang="cs"><body style="font-family:system-ui,sans-serif;color:#2b2520;line-height:1.5">
<p>Dobrý den ${e(reservation.customerName)},</p>
<p>děkujeme za rezervaci v ${e(bakeryName)}.</p>
<p style="margin:16px 0">Rezervační kód<br><strong style="font-size:28px;letter-spacing:4px;font-family:monospace">${e(reservation.code)}</strong></p>
<p>Vyzvednutí: <strong>${e(when)}</strong></p>
<ul>${lines.map((line) => `<li>${e(line)}</li>`).join('')}</ul>
<p>Celkem: <strong>${e(formatCzk(reservation.totalMinor))}</strong> (platí se při vyzvednutí)</p>
<p><a href="${e(manageUrl)}" style="display:inline-block;background:#8a5a2b;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Změnit nebo zrušit rezervaci</a></p>
<p style="color:#6f655c;font-size:13px">Odkaz nikomu nepřeposílejte. Rezervaci dohledáte také podle kódu a tohoto e-mailu v sekci Moje rezervace.</p>
<p>${e(bakeryName)}</p>
</body></html>`;
  return { subject, text, html };
}

export async function sendReservationConfirmation(reservationId: string): Promise<ConfirmationOutcome> {
  const [row] = await db()<{ customer_email: string | null; confirmation_email_sent_at: Date | null }[]>`
    select customer_email, confirmation_email_sent_at from reservations where id = ${reservationId}`;
  if (!row) return 'not_found';
  if (!row.customer_email) return 'no_email';
  if (row.confirmation_email_sent_at) return 'already_sent';
  if (!(await isMailConfigured())) {
    log('warn', 'reservation_email_skipped', { reservationId, reason: 'smtp_not_configured' });
    return 'not_configured';
  }

  const [reservation, token, settings] = await Promise.all([getReservationById(reservationId), accessTokenFor(reservationId), getBakerySettings()]);
  if (!reservation || !token) return 'not_found';
  const manageUrl = new URL(`/rezervace/${token}`, env().NEXT_PUBLIC_APP_URL).toString();
  await sendMail({ to: row.customer_email, ...buildConfirmationEmail(reservation, manageUrl, settings.name) });
  await db()`update reservations set confirmation_email_sent_at = now() where id = ${reservationId}`;
  log('info', 'reservation_email_sent', { reservationId });
  return 'sent';
}
