/**
 * Reservation confirmation e-mail.
 * - buildConfirmationEmail(reservation, manageUrl, bakeryName, productNames?): pure; builds subject, text and HTML in the
 *   reservation's locale (dates, prices and texts); productNames maps product id to the current product name in that locale,
 *   items without an entry use their snapshot name. All interpolated values are HTML-escaped. Contains the code and the
 *   secret manage link, nothing else sensitive.
 * - sendReservationConfirmation(reservationId): sends it and returns a ConfirmationOutcome. Safe to call repeatedly (event
 *   replays): the sent timestamp is recorded after hand-over to the mail server, so delivery is at-least-once (a duplicate only
 *   if recording fails after sending). Product names come from the current products localized to the reservation's locale
 *   (snapshot names for Czech or deleted products). No address or code is logged.
 */
import 'server-only';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { log } from '@/lib/log';
import { isMailConfigured, sendMail, type MailMessage } from '@/lib/mailer';
import { formatCzk } from '@/lib/money';
import { formatLocalDate } from '@/lib/time';
import { defaultLocale } from '@/i18n/config';
import { textFor, type ServerTextKey } from '@/i18n/server-text';
import { localizeProduct, type ProductTranslations } from '@/modules/products/types';
import { getBakerySettings } from '@/modules/settings/repository';
import { accessTokenFor, getReservationById } from './service';
import type { Reservation } from './types';

export type ConfirmationOutcome = 'sent' | 'already_sent' | 'no_email' | 'not_configured' | 'not_found';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function buildConfirmationEmail(
  reservation: Reservation,
  manageUrl: string,
  bakeryName: string,
  productNames: ReadonlyMap<string, string> = new Map(),
): Omit<MailMessage, 'to'> {
  const locale = reservation.locale ?? defaultLocale;
  const t = (key: ServerTextKey, vars?: Record<string, string | number>) => textFor(key, locale, vars);
  const when = t('validation.emailWhen', { date: formatLocalDate(reservation.pickupDate, locale), time: reservation.pickupTime });
  const total = formatCzk(reservation.totalMinor, locale);
  const lines = reservation.items.map((item) => `${item.quantity}× ${productNames.get(item.productId) ?? item.productName}`);
  const subject = t('validation.emailSubject', { code: reservation.code, bakery: bakeryName });
  const text = [
    t('validation.emailGreeting', { name: reservation.customerName }),
    '',
    t('validation.emailThanks', { bakery: bakeryName }),
    '',
    `${t('validation.emailCode')}: ${reservation.code}`,
    `${t('validation.emailPickup')}: ${when}`,
    ...lines.map((line) => `- ${line}`),
    `${t('validation.emailTotal')}: ${total} ${t('validation.emailPayOnPickup')}`,
    '',
    t('validation.emailManageText', { url: manageUrl }),
    t('validation.emailKeepPrivate'),
    '',
    bakeryName,
  ].join('\n');
  const e = escapeHtml;
  const html = `<!doctype html><html lang="${locale}"><body style="font-family:system-ui,sans-serif;color:#2b2520;line-height:1.5">
<p>${e(t('validation.emailGreeting', { name: reservation.customerName }))}</p>
<p>${e(t('validation.emailThanks', { bakery: bakeryName }))}</p>
<p style="margin:16px 0">${e(t('validation.emailCode'))}<br><strong style="font-size:28px;letter-spacing:4px;font-family:monospace">${e(reservation.code)}</strong></p>
<p>${e(t('validation.emailPickup'))}: <strong>${e(when)}</strong></p>
<ul>${lines.map((line) => `<li>${e(line)}</li>`).join('')}</ul>
<p>${e(t('validation.emailTotal'))}: <strong>${e(total)}</strong> ${e(t('validation.emailPayOnPickup'))}</p>
<p><a href="${e(manageUrl)}" style="display:inline-block;background:#8a5a2b;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${e(t('validation.emailManageButton'))}</a></p>
<p style="color:#6f655c;font-size:13px">${e(t('validation.emailKeepPrivate'))}</p>
<p>${e(bakeryName)}</p>
</body></html>`;
  return { subject, text, html };
}

async function localizedProductNames(reservation: Reservation): Promise<Map<string, string>> {
  if (reservation.locale === defaultLocale || reservation.items.length === 0) return new Map();
  const ids = reservation.items.map((item) => item.productId);
  const rows = await db()<{ id: string; name: string; translations: ProductTranslations | null }[]>`
    select id, name, translations from products where id = any(${ids}::uuid[])`;
  return new Map(
    rows.map((row) => [row.id, localizeProduct({ name: row.name, description: '', ingredients: '', translations: row.translations ?? {} }, reservation.locale).name]),
  );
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
  const productNames = await localizedProductNames(reservation);
  await sendMail({ to: row.customer_email, ...buildConfirmationEmail(reservation, manageUrl, settings.name, productNames) });
  await db()`update reservations set confirmation_email_sent_at = now() where id = ${reservationId}`;
  log('info', 'reservation_email_sent', { reservationId });
  return 'sent';
}
