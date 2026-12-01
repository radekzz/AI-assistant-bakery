/**
 * Client form for creating or editing a product.
 * ProductForm({ product? }) - edits name, description, price (CZK), image, ingredients, optional English name / description /
 *   ingredients (sent as translations.en), allergens, active flag, daily capacity, buffer and sort order; saves via saveProductAction (navigates to the new product after create), archives/restores via archiveProductAction.
 * Texts follow the UI language (useI18n).
 * Notes: the price is parsed with integers only, no floating point ("39.5" -> 3950 haléřů).
 */
'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Button, Card, Field, Input, Select, Textarea } from '@/components/ui';
import { useI18n } from '@/i18n/client';
import { allergenCodes, type Product } from '@/modules/products/types';
import { archiveProductAction, saveProductAction } from '../../actions';
import { ImageUpload } from './image-upload';

export function ProductForm({ product }: { product?: Product }) {
  const router = useRouter();
  const { m } = useI18n();
  const t = m.admin.productForm;
  const english = product?.translations.en;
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
      translations: { en: { name: value('nameEn'), description: value('descriptionEn'), ingredients: value('ingredientsEn') } },
    };
    start(async () => {
      const result = await saveProductAction(product?.id ?? null, payload);
      if (!result.ok) {
        const conflicts = result.error.details?.conflicts as { date: string; reserved: number }[] | undefined;
        setError(conflicts ? t.conflicts(result.error.message, conflicts.map((c) => t.conflictDay(c.date, c.reserved)).join(', ')) : result.error.message);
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
          <Field label={t.name} htmlFor="name">
            <Input id="name" name="name" required maxLength={80} defaultValue={product?.name} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label={t.nameEn} htmlFor="nameEn" hint={t.translationHint}>
            <Input id="nameEn" name="nameEn" lang="en" maxLength={80} defaultValue={english?.name ?? ''} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label={t.description} htmlFor="description">
            <Textarea id="description" name="description" maxLength={500} defaultValue={product?.description} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label={t.descriptionEn} htmlFor="descriptionEn">
            <Textarea id="descriptionEn" name="descriptionEn" lang="en" maxLength={500} defaultValue={english?.description ?? ''} />
          </Field>
        </div>
        <Field label={t.price} htmlFor="price">
          <Input id="price" name="price" inputMode="decimal" required defaultValue={product ? String(product.priceMinor / 100) : ''} />
        </Field>
        <ImageUpload initialUrl={product?.imageUrl ?? null} />
        <div className="sm:col-span-2">
          <Field label={t.ingredients} htmlFor="ingredients">
            <Textarea id="ingredients" name="ingredients" maxLength={1000} defaultValue={product?.ingredients} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label={t.ingredientsEn} htmlFor="ingredientsEn">
            <Textarea id="ingredientsEn" name="ingredientsEn" lang="en" maxLength={1000} defaultValue={english?.ingredients ?? ''} />
          </Field>
        </div>
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-sm font-medium">{t.allergens}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {allergenCodes.map((code) => (
              <label key={code} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="allergens" value={code} defaultChecked={product?.allergens.includes(code)} className="size-4 accent-accent" />
                {m.admin.labels.allergen[code]}
              </label>
            ))}
          </div>
        </fieldset>
      </Card>

      <Card className="grid gap-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">{t.production}</h2>
        <Field label={t.dailyCapacity} htmlFor="dailyCapacity">
          <Input id="dailyCapacity" name="dailyCapacity" inputMode="numeric" required defaultValue={product?.dailyCapacity ?? 50} />
        </Field>
        <Field label={t.sortOrder} htmlFor="sortOrder">
          <Input id="sortOrder" name="sortOrder" inputMode="numeric" defaultValue={product?.sortOrder ?? 100} />
        </Field>
        <Field label={t.bufferType} htmlFor="bufferType">
          <Select id="bufferType" name="bufferType" value={bufferType} onChange={(e) => setBufferType(e.target.value as 'fixed' | 'percentage')}>
            <option value="fixed">{t.bufferFixed}</option>
            <option value="percentage">{t.bufferPercentage}</option>
          </Select>
        </Field>
        <Field label={bufferType === 'fixed' ? t.bufferValuePieces : t.bufferValuePercent} htmlFor="bufferValue">
          <Input id="bufferValue" name="bufferValue" inputMode="numeric" required defaultValue={product?.bufferValue ?? 0} />
        </Field>
        <Field label={t.bufferMinimum} htmlFor="bufferMinimum" hint={t.bufferMinimumHint}>
          <Input id="bufferMinimum" name="bufferMinimum" inputMode="numeric" required defaultValue={product?.bufferMinimum ?? 0} />
        </Field>
        <label className="flex min-h-10 items-center gap-2 self-start text-sm sm:mt-[1.625rem]">
          <input type="checkbox" name="isActive" defaultChecked={product?.isActive ?? true} className="size-4 accent-accent" />
          {t.isActive}
        </label>
      </Card>

      {error && <Alert tone="danger">{error}</Alert>}
      {saved && !error && <Alert tone="success">{t.saved}</Alert>}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? t.saving : t.save}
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
            {product.archivedAt ? t.restore : t.archive}
          </Button>
        )}
      </div>
    </form>
  );
}
