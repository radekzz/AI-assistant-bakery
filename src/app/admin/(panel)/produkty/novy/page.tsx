/**
 * Admin new product page at `/admin/produkty/novy`.
 * generateMetadata() - localized page title.
 * NewProductPage() - authorizes the admin and renders an empty ProductForm.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { getMessages } from '@/i18n/server';
import { ProductForm } from '../product-form';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).m.admin.meta.newProduct };
}

export default async function NewProductPage() {
  await requireAdminPage();
  const { m } = await getMessages();
  return (
    <div className="max-w-2xl">
      <PageHeader title={m.admin.meta.newProduct} />
      <ProductForm />
    </div>
  );
}
