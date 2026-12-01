/**
 * Product types and validation.
 * - allergenLabels / Allergen / allergenCodes: the 14 EU allergens (Regulation 1169/2011) with Czech labels.
 * - Product: product as used by the app.
 * - productInputSchema / ProductInput: admin form input. imageUrl only accepts uploaded photos or bundled illustrations
 *   (no external hosts, no protocol-relative "//host"); a percentage buffer is at most 500 %.
 */
import { z } from 'zod';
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
}

export const productInputSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500).default(''),
    priceMinor: z.coerce.number().int().min(0).max(10_000_000),
    imageUrl: z
      .string()
      .trim()
      .max(500)
      .refine((value) => value === '' || /^\/api\/product-images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) || /^\/products\/[\w-]+\.(svg|png|jpe?g|webp)$/.test(value), 'Neplatný obrázek, nahrajte ho znovu.')
      .transform((value) => (value === '' ? null : value)),
    ingredients: z.string().trim().max(1000).default(''),
    allergens: z.array(z.enum(allergenCodes)).default([]),
    isActive: z.boolean(),
    dailyCapacity: z.coerce.number().int().min(1).max(100_000),
    bufferType: z.enum(['fixed', 'percentage']),
    bufferValue: z.coerce.number().int().min(0).max(100_000),
    bufferMinimum: z.coerce.number().int().min(0).max(100_000),
    sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .refine((value) => value.bufferType !== 'percentage' || value.bufferValue <= 500, {
    path: ['bufferValue'],
    message: 'Procentuální rezerva může být nejvýše 500 %.',
  });

export type ProductInput = z.infer<typeof productInputSchema>;
