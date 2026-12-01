/**
 * Domain event definitions. Payloads are minimal and contain no customer personal data:
 * consumers always reload current state from the database.
 * - EventPayloads: payload shape per event type ('production.recalculation.requested' with dates = null means all open dates in the reservation horizon).
 * - EventType, DomainEvent<T>: event type union and the full event envelope (id, type, version, occurredAt, correlationId, payload).
 * - productionEventTypes / ProductionEventType: events that change what has to be baked (consumed by the production planner).
 */
import type { VoiceProviderId } from '@/voice/types';

export interface EventPayloads {
  'reservation.created': { reservationId: string; pickupDate: string };
  'reservation.updated': { reservationId: string; pickupDate: string; previousPickupDate: string | null };
  'reservation.cancelled': { reservationId: string; pickupDate: string };

  'product.updated': { productId: string };
  'production.buffer.updated': { productId: string };
  'production.capacity.updated': { productId: string };

  'production.recalculation.requested': { dates: string[] | null; reason: string };
  'production.plan.updated': { planDate: string; version: number };

  'day.started': { date: string };

  'voice.call.started': { sessionId: string; providerId: VoiceProviderId; expiresAt: string };
  'voice.call.completed': { sessionId: string; providerId: VoiceProviderId; costMicros: number; usageSource: string; outcome: string };
  'voice.call.failed': { sessionId: string; providerId: VoiceProviderId; stage: 'init' | 'call'; reason: string };
  'voice.budget.threshold.reached': { scope: 'global' | VoiceProviderId; period: 'day' | 'month'; percent: number };
  'voice.budget.exhausted': { scope: 'global' | VoiceProviderId; period: 'day' | 'month' };
  'voice.provider.unavailable': { providerId: VoiceProviderId; reason: string; until: string };
  'voice.provider.switched': { fromProviderId: VoiceProviderId; toProviderId: VoiceProviderId | null; reason: string };
}

export type EventType = keyof EventPayloads;

export interface DomainEvent<T extends EventType = EventType> {
  id: string;
  type: T;
  version: number;
  occurredAt: string;
  correlationId: string;
  payload: EventPayloads[T];
}

export const productionEventTypes = [
  'reservation.created',
  'reservation.updated',
  'reservation.cancelled',
  'product.updated',
  'production.buffer.updated',
  'production.capacity.updated',
  'production.recalculation.requested',
  'day.started',
] as const satisfies readonly EventType[];

export type ProductionEventType = (typeof productionEventTypes)[number];
