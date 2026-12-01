/**
 * Admin server actions. Every action authorizes on the server first (requireAdmin, via `guarded`) and returns a Result.
 * loginAction(prevState, form) - signs in with form fields `email` and `password` (rate limited per IP); only accounts with app_metadata.role `admin`; redirects to /admin.
 * logoutAction() - signs out and redirects to /admin/login.
 * adminAvailabilityAction(date, excludeReservationId?) - day availability, optionally ignoring the reservation being edited.
 * adminQuoteAction(items, reservationId?) - validates items and returns priced lines and the total.
 * createManualReservationAction(input) - creates a `manual` reservation, returns its id and code.
 * updateReservationAdminAction(id, { pickupDate, pickupTime, items }) - changes a reservation.
 * cancelReservationAdminAction(id) - cancels a reservation as staff.
 * markReservationAction(id, status) - marks a reservation `collected` or `no_show`.
 * saveMailSettingsAction(raw) - validates and saves SMTP settings (rejected when configured from env).
 * sendTestEmailAction() - sends a test e-mail to the signed-in admin using the saved settings (rate limited).
 * uploadProductImageAction(form) - uploads form field `file` as a product photo and returns its URL.
 * saveProductAction(id | null, raw) - validates and creates/updates a product and claims its image.
 * archiveProductAction(id, archived) - archives or restores a product.
 * setManualAdjustmentAction(date, productId, adjustment) - sets the manual production correction.
 * recalculateAction(date) - requests production plan recalculation.
 * saveBakerySettingsAction(raw), saveVoiceSettingsAction(raw) - validate and save bakery / voice settings.
 * resetProviderAction(id) - clears a voice provider's temporary unavailability.
 * Error messages are returned in the admin's UI language (locale cookie).
 * Notes: MailError messages are our own (no credentials, recipient masked) and are shown to the admin in the UI language because the SMTP server response helps debugging.
 */
'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { clientIp, rateLimit } from '@/lib/api';
import { AppError, toErrorResult, type Result } from '@/lib/errors';
import { getLocale, getMessages } from '@/i18n/server';
import { localize } from '@/i18n/server-text';
import { supabaseServer } from '@/lib/supabase/server';
import { requireAdmin } from '@/modules/auth/admin';
import { MailError, sendMail } from '@/lib/mailer';
import { getMailSettingsView, mailSettingsInputSchema, updateMailSettings } from '@/modules/mail/settings';
import { claimProductImage, saveProductImage } from '@/modules/products/images';
import { requestRecalculation, setManualAdjustment } from '@/modules/production/planner';
import { createProduct, productNames, setProductArchived, updateProduct } from '@/modules/products/repository';
import { productInputSchema } from '@/modules/products/types';
import { getDayAvailability, type DayAvailability } from '@/modules/reservations/availability';
import { cancelReservation, createReservation, markReservationStatus, quoteReservation, updateReservation } from '@/modules/reservations/service';
import { itemsSchema, type CreateReservationInput } from '@/modules/reservations/types';
import { updateBakerySettings } from '@/modules/settings/repository';
import { bakerySettingsInputSchema } from '@/modules/settings/types';
import { resetProviderAvailability, updateVoiceSettings, voiceSettingsInputSchema } from '@/voice/server/settings';
import { voiceProviderIds } from '@/voice/types';

async function guarded<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    await requireAdmin();
    return { ok: true, data: await fn() };
  } catch (error) {
    return toErrorResult(error, await getLocale());
  }
}

export async function loginAction(_prev: { error?: string } | undefined, form: FormData): Promise<{ error?: string }> {
  const { m } = await getMessages();
  try {
    await rateLimit(`admin-login:${await clientIp()}`, 10, 900);
  } catch {
    return { error: m.admin.errors.loginRateLimited };
  }
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: m.admin.errors.loginInvalid };
  if (data.user.app_metadata?.role !== 'admin') {
    await supabase.auth.signOut();
    return { error: m.admin.errors.loginForbidden };
  }
  redirect('/admin');
}

export async function logoutAction(): Promise<void> {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect('/admin/login');
}

export async function adminAvailabilityAction(date: string, excludeReservationId?: string): Promise<Result<DayAvailability>> {
  return guarded(async () => getDayAvailability(date, new Date(), excludeReservationId ?? null, await getLocale()));
}

export async function adminQuoteAction(items: unknown, reservationId?: string) {
  return guarded(async () => {
    const parsed = itemsSchema.safeParse(items);
    if (!parsed.success) throw new AppError('VALIDATION_ERROR');
    const [quote, names] = await Promise.all([quoteReservation(parsed.data, reservationId ?? null), getLocale().then(productNames)]);
    return { lines: quote.lines.map((line) => ({ ...line, productName: names.get(line.productId) ?? line.productName })), totalMinor: quote.totalMinor };
  });
}

export async function createManualReservationAction(input: CreateReservationInput) {
  return guarded(async () => {
    const { reservation } = await createReservation('manual', input);
    revalidatePath('/admin/rezervace');
    return { id: reservation.id, code: reservation.code };
  });
}

export async function updateReservationAdminAction(id: string, input: { pickupDate: string; pickupTime: string; items: { productId: string; quantity: number }[] }) {
  return guarded(async () => {
    await updateReservation(id, input);
    revalidatePath('/admin/rezervace');
    return null;
  });
}

export async function cancelReservationAdminAction(id: string) {
  return guarded(async () => {
    await cancelReservation(id, { kind: 'staff' });
    revalidatePath('/admin/rezervace');
    return null;
  });
}

export async function markReservationAction(id: string, status: 'collected' | 'no_show') {
  return guarded(async () => {
    if (status !== 'collected' && status !== 'no_show') throw new AppError('VALIDATION_ERROR');
    await markReservationStatus(id, status);
    revalidatePath('/admin/rezervace');
    return null;
  });
}

export async function saveMailSettingsAction(raw: unknown) {
  return guarded(async () => {
    if ((await getMailSettingsView()).source === 'env') throw new AppError('VALIDATION_ERROR', (await getMessages()).m.admin.errors.mailFromEnv);
    const parsed = mailSettingsInputSchema.safeParse(raw);
    if (!parsed.success) throw new AppError('VALIDATION_ERROR', parsed.error.issues[0]?.message);
    await updateMailSettings(parsed.data);
    revalidatePath('/admin/nastaveni');
    return null;
  });
}

export async function sendTestEmailAction() {
  const { locale, m } = await getMessages();
  try {
    const admin = await requireAdmin();
    await rateLimit(`smtp-test:${admin.id}`, 5, 600);
    if (!admin.email) throw new AppError('VALIDATION_ERROR', m.admin.errors.adminWithoutEmail);
    await sendMail({
      to: admin.email,
      subject: m.admin.testEmail.subject,
      text: m.admin.testEmail.body,
      html: `<p>${m.admin.testEmail.body}</p>`,
    });
    return { ok: true as const, data: { to: admin.email } };
  } catch (error) {
    if (error instanceof MailError) {
      return { ok: false as const, error: { code: 'INTERNAL_ERROR' as const, message: localize(error.text, locale) } };
    }
    return toErrorResult(error, locale);
  }
}

export async function uploadProductImageAction(form: FormData) {
  return guarded(async () => {
    const file = form.get('file');
    if (!(file instanceof File)) throw new AppError('VALIDATION_ERROR', (await getMessages()).m.admin.errors.selectFile);
    return { url: await saveProductImage(file) };
  });
}

export async function saveProductAction(id: string | null, raw: unknown) {
  return guarded(async () => {
    const parsed = productInputSchema.safeParse(raw);
    if (!parsed.success) throw new AppError('VALIDATION_ERROR', parsed.error.issues[0]?.message);
    await claimProductImage(parsed.data.imageUrl);
    const productId = id ? (await updateProduct(id, parsed.data), id) : await createProduct(parsed.data);
    revalidatePath('/admin/produkty');
    return { id: productId };
  });
}

export async function archiveProductAction(id: string, archived: boolean) {
  return guarded(async () => {
    await setProductArchived(id, archived);
    revalidatePath('/admin/produkty');
    return null;
  });
}

export async function setManualAdjustmentAction(date: string, productId: string, adjustment: number) {
  return guarded(async () => {
    const parsed = z.object({ date: z.iso.date(), productId: z.uuid(), adjustment: z.number().int().min(-100_000).max(100_000) }).safeParse({ date, productId, adjustment });
    if (!parsed.success) throw new AppError('VALIDATION_ERROR');
    await setManualAdjustment(date, productId, adjustment);
    revalidatePath('/admin/vyroba');
    return null;
  });
}

export async function recalculateAction(date: string) {
  return guarded(async () => {
    if (!z.iso.date().safeParse(date).success) throw new AppError('VALIDATION_ERROR');
    await requestRecalculation([date], 'manual_request');
    return null;
  });
}

export async function saveBakerySettingsAction(raw: unknown) {
  return guarded(async () => {
    const parsed = bakerySettingsInputSchema.safeParse(raw);
    if (!parsed.success) throw new AppError('VALIDATION_ERROR', parsed.error.issues[0]?.message);
    await updateBakerySettings(parsed.data);
    revalidatePath('/admin/nastaveni');
    return null;
  });
}

export async function saveVoiceSettingsAction(raw: unknown) {
  return guarded(async () => {
    const parsed = voiceSettingsInputSchema.safeParse(raw);
    if (!parsed.success) throw new AppError('VALIDATION_ERROR', parsed.error.issues[0]?.message);
    await updateVoiceSettings(parsed.data);
    revalidatePath('/admin/nastaveni');
    return null;
  });
}

export async function resetProviderAction(id: string) {
  return guarded(async () => {
    const parsed = z.enum(voiceProviderIds).safeParse(id);
    if (!parsed.success) throw new AppError('VALIDATION_ERROR');
    await resetProviderAvailability(parsed.data);
    revalidatePath('/admin/nastaveni');
    return null;
  });
}
