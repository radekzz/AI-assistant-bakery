/**
 * AI receptionist call page at `/zavolat`.
 * generateMetadata() - page title in the visitor's language.
 * CallPage() - renders CallPanel with a short intro in the visitor's language.
 */
import type { Metadata } from 'next';
import { getMessages } from '@/i18n/server';
import { CallPanel } from './call-panel';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.voice.call.metaTitle };
}

export default async function CallPage() {
  const { m } = await getMessages();
  const t = m.voice.call;
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">{t.title}</h1>
      <p className="mb-6 text-sm text-muted">
        {t.introBefore}
        <strong className="font-medium text-ink">{t.introStrong}</strong>
        {t.introAfter}
      </p>
      <CallPanel />
    </div>
  );
}
