/**
 * Admin product edit page at `/admin/produkty/[id]`.
 * generateMetadata() - localized page title.
 * EditProductPage({ params }) - authorizes the admin, loads the product by UUID `params.id` (404 otherwise) and renders ProductForm under the product name in the UI language.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui';
import { getMessages } from '@/i18n/server';
import { getProduct } from '@/modules/products/repository';
import { localizeProduct } from '@/modules/products/types';
import { ProductForm } from '../product-form';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).m.admin.meta.editProduct };
}

export default async function EditProductPage({ params }: PageProps<'/admin/produkty/[id]'>) {
  await requireAdminPage();
  const { id } = await params;
  const product = /^[0-9a-f-]{36}$/i.test(id) ? await getProduct(id) : null;
  if (!product) notFound();
  const { locale } = await getMessages();
  return (
    <div className="max-w-2xl">
      <PageHeader title={localizeProduct(product, locale).name} />
      <ProductForm product={product} />
    </div>
  );
}
