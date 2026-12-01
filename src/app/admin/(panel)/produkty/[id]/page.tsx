/**
 * Admin product edit page at `/admin/produkty/[id]`.
 * EditProductPage({ params }) - authorizes the admin, loads the product by UUID `params.id` (404 otherwise) and renders ProductForm.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { getProduct } from '@/modules/products/repository';
import { ProductForm } from '../product-form';

export const metadata: Metadata = { title: 'Upravit produkt' };

export default async function EditProductPage({ params }: PageProps<'/admin/produkty/[id]'>) {
  await requireAdminPage();
  const { id } = await params;
  const product = /^[0-9a-f-]{36}$/i.test(id) ? await getProduct(id) : null;
  if (!product) notFound();
  return (
    <div className="max-w-2xl">
      <PageHeader title={product.name} />
      <ProductForm product={product} />
    </div>
  );
}
