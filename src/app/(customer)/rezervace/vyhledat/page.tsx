/**
 * Reservation lookup page at `/rezervace/vyhledat`.
 * LookupPage() - renders LookupForm with instructions.
 */
import type { Metadata } from 'next';
import { LookupForm } from './lookup-form';

export const metadata: Metadata = { title: 'Najít rezervaci' };

export default function LookupPage() {
  return (
    <div className="max-w-md">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Najít rezervaci</h1>
      <p className="mb-6 text-sm text-muted">Zadejte rezervační kód z potvrzovacího e-mailu a e-mail nebo telefon, který jste uvedli při rezervaci. Rezervaci otevřete také přímo odkazem z e-mailu.</p>
      <LookupForm />
    </div>
  );
}
