/**
 * Inngest functions (event consumers and crons) registered by the Inngest route.
 * - productionPlanner: recalculates production plans for every production event (handleProductionEvent).
 * - reservationConfirmationEmail: on 'reservation.created' sends the confirmation e-mail; a separate consumer so a mail outage never delays planning.
 * - dayStartedCron: every day at 00:00 bakery time enqueues and publishes 'day.started' (Inngest evaluates TZ, so DST is handled).
 * - outboxRecovery: every 5 minutes republishes outbox events whose immediate publish failed, expires stuck voice sessions,
 *   prunes rate limits and orphan product images, and freezes plans shortly after their reservation cutoff (closeDuePlans).
 * - voiceSessionWatchdog: on 'voice.call.started' sleeps until expiresAt + 5 s and expires the session if still active
 *   (server-side max call duration, independent of the browser).
 * - functions: list of all functions above. payloadOf(data) strips the publisher's _meta envelope.
 */
import 'server-only';
import { env } from '@/lib/env';
import { localDateOf } from '@/lib/time';
import { db } from '@/lib/db';
import { pruneRateLimits } from '@/lib/rate-limit';
import { pruneOrphanProductImages } from '@/modules/products/images';
import { closeDuePlans, handleProductionEvent } from '@/modules/production/planner';
import { sendReservationConfirmation } from '@/modules/reservations/confirmation-email';
import { expireOverdueSessions, expireSessionIfOverdue } from '@/voice/server/sessions';
import { productionEventTypes, type ProductionEventType } from './definitions';
import { inngest } from './inngest';
import { enqueueEvent } from './outbox';
import { publishOutbox } from './publisher';

function payloadOf<T>(data: Record<string, unknown>): T {
  const { _meta, ...payload } = data;
  void _meta;
  return payload as T;
}

export const productionPlanner = inngest.createFunction(
  {
    id: 'production-planner',
    retries: 5,
    triggers: productionEventTypes.map((event) => ({ event })),
  },
  async ({ event, step }) => {
    if (!event.id) throw new Error('Event without id');
    const eventId = event.id;
    return step.run('recalculate', () =>
      handleProductionEvent({ id: eventId, type: event.name as ProductionEventType, payload: payloadOf(event.data) as never }),
    );
  },
);

export const reservationConfirmationEmail = inngest.createFunction(
  { id: 'reservation-confirmation-email', retries: 5, triggers: [{ event: 'reservation.created' }] },
  async ({ event, step }) => {
    const { reservationId } = payloadOf<{ reservationId: string }>(event.data);
    return step.run('send', () => sendReservationConfirmation(reservationId));
  },
);

export const dayStartedCron = inngest.createFunction(
  { id: 'day-started', retries: 3, triggers: [{ cron: `TZ=${env().BAKERY_TIMEZONE} 0 0 * * *` }] },
  async ({ step }) => {
    const eventId = await step.run('enqueue-day-started', () =>
      enqueueEvent(db(), 'day.started', { date: localDateOf(new Date(), env().BAKERY_TIMEZONE) }),
    );
    await step.run('publish', () => publishOutbox({ ids: [eventId] }));
  },
);

export const outboxRecovery = inngest.createFunction(
  { id: 'outbox-recovery', retries: 1, triggers: [{ cron: '*/5 * * * *' }] },
  async ({ step }) => {
    const outbox = await step.run('publish-pending', () => publishOutbox({ limit: 200 }));
    const voice = await step.run('expire-voice-sessions', () => expireOverdueSessions());
    await step.run('prune-rate-limits', () => pruneRateLimits());
    await step.run('prune-orphan-product-images', () => pruneOrphanProductImages());
    const closedPlans = await step.run('close-due-plans', () => closeDuePlans());
    return { outbox, voice, closedPlans };
  },
);

export const voiceSessionWatchdog = inngest.createFunction(
  { id: 'voice-session-watchdog', retries: 3, triggers: [{ event: 'voice.call.started' }] },
  async ({ event, step }) => {
    const { sessionId, expiresAt } = payloadOf<{ sessionId: string; expiresAt: string }>(event.data);
    await step.sleepUntil('wait-for-max-duration', new Date(new Date(expiresAt).getTime() + 5_000));
    return step.run('expire-if-still-active', () => expireSessionIfOverdue(sessionId));
  },
);

export const functions = [productionPlanner, reservationConfirmationEmail, dayStartedCron, outboxRecovery, voiceSessionWatchdog];
