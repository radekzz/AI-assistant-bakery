/**
 * Product types and validation.
 * - allergenLabelsByLocale / allergenLabel(code, locale = 'cs'): the 14 EU allergens (Regulation 1169/2011) with labels per
 *   UI language; allergenLabels is the Czech map. Allergen / allergenCodes: the allergen codes.
 * - Product: product as used by the app; translations holds per-locale overrides of the Czech texts (column products.translations).
 * - ProductTexts, ProductTranslations, localizeProduct(product, locale): name/description/ingredients in the locale,
 *   falling back to the Czech text for missing fields.
 * - productInputSchema / ProductInput: admin form input. imageUrl only accepts uploaded photos or bundled illustrations
 *   (no external hosts, no protocol-relative "//host"); a percentage buffer is at most 500 %. Optional translations
 *   { en: { name?, description?, ingredients? } } are trimmed with the Czech field limits; empty texts are dropped;
 *   translations left out (undefined) keep the stored ones on update.
 *   Messages are translatable texts (tx keys).
 */
import { z } from 'zod';
import { defaultLocale, type Locale } from '@/i18n/config';
import { tx } from '@/i18n/server-text';
import type { BufferType } from '@/modules/production/calculate';

export const allergenLabels = {
  gluten: 'Lepek',
  crustaceans: 'Korýši',
  eggs: 'Vejce',
  fish: 'Ryby',
  peanuts: 'Arašídy',
  soy: 'Sója',
  milk: 'Mléko',
  nuts: 'Skořápkové plody',
  celery: 'Celer',
  mustard: 'Hořčice',
  sesame: 'Sezam',
  sulphites: 'Oxid siřičitý a siřičitany',
  lupin: 'Vlčí bob',
  molluscs: 'Měkkýši',
} as const;

export type Allergen = keyof typeof allergenLabels;

export const allergenLabelsByLocale: Record<Locale, Record<Allergen, string>> = {
  cs: allergenLabels,
  en: {
    gluten: 'Gluten',
    crustaceans: 'Crustaceans',
    eggs: 'Eggs',
    fish: 'Fish',
    peanuts: 'Peanuts',
    soy: 'Soybeans',
    milk: 'Milk',
    nuts: 'Nuts',
    celery: 'Celery',
    mustard: 'Mustard',
    sesame: 'Sesame',
    sulphites: 'Sulphur dioxide and sulphites',
    lupin: 'Lupin',
    molluscs: 'Molluscs',
  },
};

export const allergenLabel = (code: Allergen, locale: Locale = defaultLocale): string => allergenLabelsByLocale[locale][code];
export const allergenCodes = Object.keys(allergenLabels) as [Allergen, ...Allergen[]];

export interface Product {
  id: string;
  name: string;
  description: string;
  priceMinor: number;
  imageUrl: string | null;
  ingredients: string;
  allergens: Allergen[];
  isActive: boolean;
  archivedAt: Date | null;
  dailyCapacity: number;
  bufferType: BufferType;
  bufferValue: number;
  bufferMinimum: number;
  sortOrder: number;
  translations: ProductTranslations;
}

export interface ProductTexts {
  name: string;
  description: string;
  ingredients: string;
}

export type ProductTranslations = Partial<Record<Exclude<Locale, 'cs'>, Partial<ProductTexts>>>;

export function localizeProduct(product: Pick<Product, 'name' | 'description' | 'ingredients' | 'translations'>, locale: Locale): ProductTexts {
  const override = locale === 'cs' ? undefined : product.translations[locale];
  return {
    name: override?.name || product.name,
    description: override?.description || product.description,
    ingredients: override?.ingredients || product.ingredients,
  };
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || undefined);

const translationsSchema = z
  .object({
    en: z
      .object({ name: optionalText(80), description: optionalText(500), ingredients: optionalText(1000) })
      .optional()
      .transform((texts) => {
        const kept = Object.fromEntries(Object.entries(texts ?? {}).filter(([, value]) => value !== undefined)) as Partial<ProductTexts>;
        return Object.keys(kept).length > 0 ? kept : undefined;
      }),
  })
  .optional()
  .transform((value): ProductTranslations | undefined => (value === undefined ? undefined : value.en ? { en: value.en } : {}));

export const productInputSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500).default(''),
    priceMinor: z.coerce.number().int().min(0).max(10_000_000),
    imageUrl: z
      .string()
      .trim()
      .max(500)
      .refine((value) => value === '' || /^\/api\/product-images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) || /^\/products\/[\w-]+\.(svg|png|jpe?g|webp)$/.test(value), tx('validation.imageInvalid'))
      .transform((value) => (value === '' ? null : value)),
    ingredients: z.string().trim().max(1000).default(''),
    allergens: z.array(z.enum(allergenCodes)).default([]),
    isActive: z.boolean(),
    dailyCapacity: z.coerce.number().int().min(1).max(100_000),
    bufferType: z.enum(['fixed', 'percentage']),
    bufferValue: z.coerce.number().int().min(0).max(100_000),
    bufferMinimum: z.coerce.number().int().min(0).max(100_000),
    sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
    translations: translationsSchema,
  })
  .refine((value) => value.bufferType !== 'percentage' || value.bufferValue <= 500, {
    path: ['bufferValue'],
    message: tx('validation.bufferPercentMax'),
  });

export type ProductInput = z.infer<typeof productInputSchema>;
