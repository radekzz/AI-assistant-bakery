/**
 * Reservation lookup page at `/rezervace/vyhledat`.
 * generateMetadata() - page title in the visitor's language.
 * LookupPage() - renders LookupForm with localized instructions.
 */
import type { Metadata } from 'next';
import { getMessages } from '@/i18n/server';
import { LookupForm } from './lookup-form';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.customer.lookup.title };
}

export default async function LookupPage() {
  const { m } = await getMessages();
  return (
    <div className="max-w-md">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">{m.customer.lookup.title}</h1>
      <p className="mb-6 text-sm text-muted">{m.customer.lookup.intro}</p>
      <LookupForm />
    </div>
  );
}
