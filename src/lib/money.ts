/**
 * Money helpers. CZK prices are integers in haléře; AI costs are integers in micro-USD. No floats in accounting.
 * - formatCzk(minor): formats haléře as CZK.
 * - MICROS_PER_USD, formatUsdMicros(micros): micro-USD constant and formatter.
 * - parseUsdToMicros(value): parses a decimal USD string ("1.25") into integer micros without float arithmetic; null if invalid.
 * - microsToUsdString(micros): integer micros back to a plain decimal USD string.
 */
export function formatCzk(minor: number): string {
  const whole = minor / 100;
  return new Intl.NumberFormat('cs-CZ', {
    style: 'currency',
    currency: 'CZK',
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(whole);
}

export const MICROS_PER_USD = 1_000_000;

export function formatUsdMicros(micros: number): string {
  return new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(
    micros / MICROS_PER_USD,
  );
}

export function parseUsdToMicros(value: string): number | null {
  const match = /^\s*(\d{1,6})(?:[.,](\d{1,6}))?\s*$/.exec(value);
  if (!match) return null;
  const fraction = (match[2] ?? '').padEnd(6, '0');
  return Number(match[1]) * MICROS_PER_USD + Number(fraction);
}

export function microsToUsdString(micros: number): string {
  const whole = Math.floor(micros / MICROS_PER_USD);
  const fraction = String(micros % MICROS_PER_USD).padStart(6, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
}
