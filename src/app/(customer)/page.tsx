/**
 * Customer home page at `/`.
 * HomePage() - shows the intro with links to online reservation and the AI receptionist, the reservation cutoff rule, opening hours and the catalog of available products, all in the visitor's language (product texts via localizeProduct).
 */
import Link from 'next/link';
import Image from 'next/image';
import { CalendarCheck, Phone } from 'lucide-react';
import { buttonClass, Card } from '@/components/ui';
import { getMessages } from '@/i18n/server';
import { formatCzk } from '@/lib/money';
import { listAvailableProducts } from '@/modules/products/repository';
import { allergenLabel, localizeProduct } from '@/modules/products/types';
import { getBakerySettings } from '@/modules/settings/repository';
import { weekdayLabel, weekdayLabels, type OpeningHours } from '@/modules/settings/types';

export default async function HomePage() {
  const [settings, products, { locale, m }] = await Promise.all([
    getBakerySettings(),
    listAvailableProducts(),
    getMessages(),
  ]);
  const t = m.customer.home;
  const cutoffText =
    settings.cutoffMode === 'previous_closing'
      ? t.cutoffPreviousClosing
      : settings.cutoffDaysBefore === 0 && settings.cutoffTime === '00:00'
        ? t.cutoffMidnight
        : t.cutoffFixed(settings.cutoffDaysBefore, settings.cutoffTime);

  return (
    <div className="space-y-12">
      <section className="grid gap-8 md:grid-cols-[1.4fr_1fr] md:items-start">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            {t.title}
          </h1>
          <p className="mt-3 max-w-xl text-muted">
            {t.intro}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/rezervace" className={buttonClass('primary')}>
              <CalendarCheck className="size-4" aria-hidden /> {t.reserveOnline}
            </Link>
            <Link href="/zavolat" className={buttonClass('secondary')}>
              <Phone className="size-4" aria-hidden /> {t.callReceptionist}
            </Link>
          </div>
          <p className="mt-4 text-sm text-muted">
            {t.acceptance(cutoffText, settings.maxDaysAhead)}
          </p>
        </div>
        <Card>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
            {t.openingHours}
          </h2>
          <dl className="space-y-1.5 text-sm">
            {(Object.keys(weekdayLabels) as (keyof OpeningHours)[]).map(
              (day) => {
                const hours = settings.openingHours[day];
                return (
                  <div key={day} className="flex justify-between gap-4">
                    <dt className="text-muted">{weekdayLabel(day, locale)}</dt>
                    <dd>
                      {hours ? `${hours.open}–${hours.close}` : t.closed}
                    </dd>
                  </div>
                );
              },
            )}
          </dl>
        </Card>
      </section>

      <section aria-labelledby="catalog">
        <h2 id="catalog" className="mb-4 text-xl font-semibold">
          {t.catalog}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {products.map((product) => {
            const texts = localizeProduct(product, locale);
            return (
              <li key={product.id}>
                <Card className="flex h-full flex-col p-0">
                  {product.imageUrl && (
                    <Image
                      src={product.imageUrl}
                      alt=""
                      width={400}
                      height={260}
                      className="h-36 w-full rounded-t-xl bg-accent-soft object-cover"
                      unoptimized
                    />
                  )}
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-medium">{texts.name}</h3>
                      <span className="shrink-0 text-sm font-semibold">
                        {formatCzk(product.priceMinor, locale)}
                      </span>
                    </div>
                    <p className="mt-1 flex-1 text-sm text-muted">
                      {texts.description}
                    </p>
                    {product.allergens.length > 0 && (
                      <p className="mt-3 text-xs text-muted">
                        {t.allergens(
                          product.allergens
                            .map((a) => allergenLabel(a, locale))
                            .join(', '),
                        )}
                      </p>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
