/**
 * Client form for creating or editing a product.
 * ProductForm({ product? }) - edits name, description, price (CZK), image, ingredients, allergens, active flag, daily capacity, buffer and sort order; saves via saveProductAction (navigates to the new product after create), archives/restores via archiveProductAction.
 * Notes: the price is parsed with integers only, no floating point ("39.5" -> 3950 haléřů).
 */
'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Button, Card, Field, Input, Select, Textarea } from '@/components/ui';
import { allergenCodes, allergenLabels, type Product } from '@/modules/products/types';
import { archiveProductAction, saveProductAction } from '../../actions';
import { ImageUpload } from './image-upload';

export function ProductForm({ product }: { product?: Product }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [bufferType, setBufferType] = useState(product?.bufferType ?? 'fixed');
  const [pending, start] = useTransition();

  function onSubmit(form: FormData) {
    const value = (name: string) => String(form.get(name) ?? '');
    const price = value('price').replace(',', '.');
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(price);
    const priceMinor = match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : NaN;
    const payload = {
      name: value('name'),
      description: value('description'),
      priceMinor,
      imageUrl: value('imageUrl'),
      ingredients: value('ingredients'),
      allergens: form.getAll('allergens').map(String),
      isActive: form.get('isActive') === 'on',
      dailyCapacity: value('dailyCapacity'),
      bufferType: value('bufferType'),
      bufferValue: value('bufferValue'),
      bufferMinimum: value('bufferMinimum'),
      sortOrder: value('sortOrder'),
    };
    start(async () => {
      const result = await saveProductAction(product?.id ?? null, payload);
      if (!result.ok) {
        const conflicts = result.error.details?.conflicts as { date: string; reserved: number }[] | undefined;
        setError(conflicts ? `${result.error.message} Dny: ${conflicts.map((c) => `${c.date} (${c.reserved} ks)`).join(', ')}.` : result.error.message);
        setSaved(false);
        return;
      }
      setError(null);
      setSaved(true);
      if (!product) router.push(`/admin/produkty/${result.data.id}`);
      else router.refresh();
    });
  }

  return (
    <form action={onSubmit} className="space-y-6">
      <Card className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Název" htmlFor="name">
            <Input id="name" name="name" required maxLength={80} defaultValue={product?.name} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Popis" htmlFor="description">
            <Textarea id="description" name="description" maxLength={500} defaultValue={product?.description} />
          </Field>
        </div>
        <Field label="Cena (Kč)" htmlFor="price">
          <Input id="price" name="price" inputMode="decimal" required defaultValue={product ? String(product.priceMinor / 100) : ''} />
        </Field>
        <ImageUpload initialUrl={product?.imageUrl ?? null} />
        <div className="sm:col-span-2">
          <Field label="Složení" htmlFor="ingredients">
            <Textarea id="ingredients" name="ingredients" maxLength={1000} defaultValue={product?.ingredients} />
          </Field>
        </div>
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-sm font-medium">Alergeny</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {allergenCodes.map((code) => (
              <label key={code} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="allergens" value={code} defaultChecked={product?.allergens.includes(code)} className="size-4 accent-accent" />
                {allergenLabels[code]}
              </label>
            ))}
          </div>
        </fieldset>
      </Card>

      <Card className="grid gap-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Výroba</h2>
        <Field label="Denní kapacita (ks)" htmlFor="dailyCapacity">
          <Input id="dailyCapacity" name="dailyCapacity" inputMode="numeric" required defaultValue={product?.dailyCapacity ?? 50} />
        </Field>
        <Field label="Pořadí v katalogu" htmlFor="sortOrder">
          <Input id="sortOrder" name="sortOrder" inputMode="numeric" defaultValue={product?.sortOrder ?? 100} />
        </Field>
        <Field label="Rezerva pro volný prodej" htmlFor="bufferType">
          <Select id="bufferType" name="bufferType" value={bufferType} onChange={(e) => setBufferType(e.target.value as 'fixed' | 'percentage')}>
            <option value="fixed">Pevný počet kusů</option>
            <option value="percentage">Procento z rezervací</option>
          </Select>
        </Field>
        <Field label={bufferType === 'fixed' ? 'Rezerva (ks)' : 'Rezerva (%)'} htmlFor="bufferValue">
          <Input id="bufferValue" name="bufferValue" inputMode="numeric" required defaultValue={product?.bufferValue ?? 0} />
        </Field>
        <Field label="Minimální rezerva (ks)" htmlFor="bufferMinimum" hint="Upeče se vždy alespoň tolik kusů navíc.">
          <Input id="bufferMinimum" name="bufferMinimum" inputMode="numeric" required defaultValue={product?.bufferMinimum ?? 0} />
        </Field>
        <label className="flex min-h-10 items-center gap-2 self-start text-sm sm:mt-[1.625rem]">
          <input type="checkbox" name="isActive" defaultChecked={product?.isActive ?? true} className="size-4 accent-accent" />
          Lze rezervovat
        </label>
      </Card>

      {error && <Alert tone="danger">{error}</Alert>}
      {saved && !error && <Alert tone="success">Uloženo. Výrobní plán se přepočítá automaticky.</Alert>}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? 'Ukládám…' : 'Uložit'}
        </Button>
        {product && (
          <Button
            type="button"
            variant={product.archivedAt ? 'secondary' : 'danger'}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await archiveProductAction(product.id, !product.archivedAt);
                if (!result.ok) setError(result.error.message);
                router.refresh();
              })
            }
          >
            {product.archivedAt ? 'Obnovit z archivu' : 'Archivovat'}
          </Button>
        )}
      </div>
    </form>
  );
}
