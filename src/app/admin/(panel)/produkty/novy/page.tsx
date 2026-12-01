/**
 * Admin new product page at `/admin/produkty/novy`.
 * NewProductPage() - authorizes the admin and renders an empty ProductForm.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout.
 */
import { requireAdminPage } from '@/modules/auth/admin';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { ProductForm } from '../product-form';

export const metadata: Metadata = { title: 'Nový produkt' };

export default async function NewProductPage() {
  await requireAdminPage();
  return (
    <div className="max-w-2xl">
      <PageHeader title="Nový produkt" />
      <ProductForm />
    </div>
  );
}
