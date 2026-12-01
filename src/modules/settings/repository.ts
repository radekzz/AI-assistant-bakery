/**
 * Bakery settings persistence (bakery_settings row id = 1).
 * - getBakerySettings(sql?): loads the settings. The timezone comes from BAKERY_TIMEZONE (deployment configuration), because
 *   the midnight cron is scheduled in the same zone.
 * - updateBakerySettings(input): saves the settings and requests recalculation of all plans (opening days and horizon decide
 *   which days get a production plan).
 */
import 'server-only';
import { db, type Sql } from '@/lib/db';
import { env } from '@/lib/env';
import { enqueueEvent } from '@/events/outbox';
import { publishAfterCommit } from '@/events/publisher';
import { openingHoursSchema, type BakerySettings, type BakerySettingsInput, type CutoffMode } from './types';

interface BakerySettingsRow {
  name: string;
  opening_hours: unknown;
  closed_dates: string[];
  cutoff_mode: CutoffMode;
  cutoff_days_before: number;
  cutoff_time: string;
  pickup_slot_minutes: number;
  max_days_ahead: number;
}

export async function getBakerySettings(sql: Sql = db()): Promise<BakerySettings> {
  const [row] = await sql<BakerySettingsRow[]>`
    select name, opening_hours, closed_dates::text[] as closed_dates, cutoff_mode, cutoff_days_before,
           to_char(cutoff_time, 'HH24:MI') as cutoff_time, pickup_slot_minutes, max_days_ahead
    from bakery_settings where id = 1`;
  if (!row) throw new Error('bakery_settings row is missing; run the seed');
  return {
    name: row.name,
    timezone: env().BAKERY_TIMEZONE,
    openingHours: openingHoursSchema.parse(row.opening_hours),
    closedDates: row.closed_dates,
    cutoffMode: row.cutoff_mode,
    cutoffDaysBefore: row.cutoff_days_before,
    cutoffTime: row.cutoff_time,
    pickupSlotMinutes: row.pickup_slot_minutes,
    maxDaysAhead: row.max_days_ahead,
  };
}

export async function updateBakerySettings(input: BakerySettingsInput): Promise<void> {
  const eventId = await db().begin(async (sql) => {
    await sql`
      update bakery_settings set
        name = ${input.name},
        opening_hours = ${sql.json(input.openingHours)},
        closed_dates = ${input.closedDates}::date[],
        cutoff_mode = ${input.cutoffMode},
        cutoff_days_before = ${input.cutoffDaysBefore},
        cutoff_time = ${input.cutoffTime},
        pickup_slot_minutes = ${input.pickupSlotMinutes},
        max_days_ahead = ${input.maxDaysAhead},
        updated_at = now()
      where id = 1`;
    return enqueueEvent(sql, 'production.recalculation.requested', { dates: null, reason: 'bakery_settings_updated' });
  });
  await publishAfterCommit([eventId]);
}
