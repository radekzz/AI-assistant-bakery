/**
 * Admin product list at `/admin/produkty`.
 * ProductsPage({ searchParams }) - authorizes the admin and lists products with price, capacity, buffer and status; `searchParams.archived=1` includes archived products.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { Badge, buttonClass, Card, PageHeader } from '@/components/ui';
import { formatCzk } from '@/lib/money';
import { listProductsForAdmin } from '@/modules/products/repository';

export const metadata: Metadata = { title: 'Produkty' };

export default async function ProductsPage({ searchParams }: PageProps<'/admin/produkty'>) {
  await requireAdminPage();
  const showArchived = (await searchParams).archived === '1';
  const products = await listProductsForAdmin({ includeArchived: showArchived });
  return (
    <div>
      <PageHeader
        title="Produkty"
        actions={
          <>
            <Link href={showArchived ? '/admin/produkty' : '/admin/produkty?archived=1'} className={buttonClass('ghost')}>
              {showArchived ? 'Skrýt archivované' : 'Zobrazit archivované'}
            </Link>
            <Link href="/admin/produkty/novy" className={buttonClass('primary')}>
              <Plus className="size-4" aria-hidden /> Nový produkt
            </Link>
          </>
        }
      />
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-line text-left text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Produkt</th>
              <th className="px-4 py-3 text-right font-medium">Cena</th>
              <th className="px-4 py-3 text-right font-medium">Kapacita / den</th>
              <th className="px-4 py-3 font-medium">Rezerva</th>
              <th className="px-4 py-3 font-medium">Stav</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {products.map((p) => (
              <tr key={p.id} className="hover:bg-canvas">
                <td className="px-4 py-3">
                  <Link href={`/admin/produkty/${p.id}`} className="font-medium hover:underline">
                    {p.name}
                  </Link>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{formatCzk(p.priceMinor)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{p.dailyCapacity}</td>
                <td className="px-4 py-3 text-muted">
                  {p.bufferType === 'fixed' ? `${p.bufferValue} ks` : `${p.bufferValue} %`}
                  {p.bufferMinimum > 0 && `, min. ${p.bufferMinimum} ks`}
                </td>
                <td className="px-4 py-3">
                  {p.archivedAt ? <Badge>Archivováno</Badge> : p.isActive ? <Badge tone="success">Aktivní</Badge> : <Badge tone="warning">Neaktivní</Badge>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
