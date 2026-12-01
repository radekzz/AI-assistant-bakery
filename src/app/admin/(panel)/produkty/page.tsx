/**
 * Admin product list at `/admin/produkty`.
 * generateMetadata() - localized page title.
 * ProductsPage({ searchParams }) - authorizes the admin and lists products with price, capacity, buffer and status; `searchParams.archived=1` includes archived products. Product names and texts follow the UI language.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { Badge, buttonClass, Card, PageHeader } from '@/components/ui';
import { getMessages } from '@/i18n/server';
import { formatCzk } from '@/lib/money';
import { listProductsForAdmin } from '@/modules/products/repository';
import { localizeProduct } from '@/modules/products/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).m.admin.meta.products };
}

export default async function ProductsPage({ searchParams }: PageProps<'/admin/produkty'>) {
  await requireAdminPage();
  const { locale, m } = await getMessages();
  const t = m.admin.products;
  const showArchived = (await searchParams).archived === '1';
  const products = await listProductsForAdmin({ includeArchived: showArchived });
  return (
    <div>
      <PageHeader
        title={t.title}
        actions={
          <>
            <Link href={showArchived ? '/admin/produkty' : '/admin/produkty?archived=1'} className={buttonClass('ghost')}>
              {showArchived ? t.hideArchived : t.showArchived}
            </Link>
            <Link href="/admin/produkty/novy" className={buttonClass('primary')}>
              <Plus className="size-4" aria-hidden /> {t.new}
            </Link>
          </>
        }
      />
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-line text-left text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">{t.product}</th>
              <th className="px-4 py-3 text-right font-medium">{t.price}</th>
              <th className="px-4 py-3 text-right font-medium">{t.capacity}</th>
              <th className="px-4 py-3 font-medium">{t.buffer}</th>
              <th className="px-4 py-3 font-medium">{t.status}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {products.map((p) => (
              <tr key={p.id} className="hover:bg-canvas">
                <td className="px-4 py-3">
                  <Link href={`/admin/produkty/${p.id}`} className="font-medium hover:underline">
                    {localizeProduct(p, locale).name}
                  </Link>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{formatCzk(p.priceMinor, locale)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{p.dailyCapacity}</td>
                <td className="px-4 py-3 text-muted">
                  {p.bufferType === 'fixed' ? t.bufferPieces(p.bufferValue) : t.bufferPercent(p.bufferValue)}
                  {p.bufferMinimum > 0 && t.bufferMinimum(p.bufferMinimum)}
                </td>
                <td className="px-4 py-3">
                  {p.archivedAt ? <Badge>{t.archived}</Badge> : p.isActive ? <Badge tone="success">{t.active}</Badge> : <Badge tone="warning">{t.inactive}</Badge>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
