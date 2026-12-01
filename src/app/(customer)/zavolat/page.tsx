/**
 * AI receptionist call page at `/zavolat`.
 * CallPage() - renders CallPanel with a short intro.
 */
import type { Metadata } from 'next';
import { CallPanel } from './call-panel';

export const metadata: Metadata = { title: 'Zavolat AI recepční' };

export default function CallPage() {
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Zavolat do pekárny</h1>
      <p className="mb-6 text-sm text-muted">
        Hovor přijme <strong className="font-medium text-ink">AI asistentka</strong>. Pomůže s rezervací, cenami i alergeny. Hovor se nenahrává.
      </p>
      <CallPanel />
    </div>
  );
}
